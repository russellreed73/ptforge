"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readProgramContent } from "@/lib/programs";
import { e1rmFrom, repsNumber } from "@/lib/rpe";
import { requireTenant } from "@/server/auth/session";
import { programs, weeklyCheckins, workoutLogs } from "@/server/db/schema";
import { withTenant } from "@/server/db/tenant";

export type LogResult = { ok: true; e1rmKg?: number | null } | { ok: false; error: string };

const setSchema = z.object({
  programId: z.uuid(),
  week: z.number().int().min(1).max(12),
  setId: z.string().min(1).max(40),
  /** null clears the field */
  weightKg: z.number().min(0).max(700).nullable(),
  rpe: z
    .number()
    .min(1)
    .max(10)
    .refine((v) => Number.isInteger(v * 2), "RPE goes in steps of 0.5.")
    .nullable(),
});

/**
 * Save one set: the weight lifted and the actual RPE. The athlete saves their
 * own; coaches can save on a client's behalf. Row-Level Security decides
 * whether this person may log for this block.
 */
export async function logSet(slug: string, raw: z.input<typeof setSchema>): Promise<LogResult> {
  const ctx = await requireTenant(slug);
  const parsed = setSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { programId, week, setId, weightKg, rpe } = parsed.data;
  try {
    return await withTenant(ctx, async (tx) => {
      const p = await tx.query.programs.findFirst({ where: eq(programs.id, programId) });
      if (!p?.athleteProfileId) return { ok: false as const, error: "This block isn't available." };
      if (week > p.weeks) return { ok: false as const, error: "That week isn't in this block." };
      // Find the set in the block so the log records what was prescribed.
      const content = readProgramContent(p.content);
      for (const day of content.days)
        for (const item of day.exercises)
          for (const s of item.sets) {
            if (s.id !== setId) continue;
            const reps = repsNumber(s.reps);
            const e1rmKg = weightKg && rpe && reps ? e1rmFrom(weightKg, reps, rpe) : null;
            const row = {
              weightKg,
              rpe,
              e1rmKg,
              reps: s.reps,
              exerciseId: item.exerciseId,
              exerciseName: item.name,
              loggedBy: ctx.userId,
            };
            await tx
              .insert(workoutLogs)
              .values({
                tenantId: ctx.tenantId,
                programId,
                athleteProfileId: p.athleteProfileId,
                week,
                dayId: day.id,
                itemId: item.id,
                setId,
                ...row,
              })
              .onConflictDoUpdate({
                target: [workoutLogs.programId, workoutLogs.setId, workoutLogs.week],
                set: { ...row, updatedAt: new Date() },
              });
            return { ok: true as const, e1rmKg };
          }
      return { ok: false as const, error: "That set is no longer in the block. Refresh the page." };
    });
  } catch (err) {
    const code = (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "42501") return { ok: false, error: "This block can't be logged any more." };
    console.error(err);
    return { ok: false, error: "Couldn't save. Please try again." };
  } finally {
    revalidatePath(`/${slug}`, "layout");
  }
}

const score = z.number().int().min(1).max(5).nullable();
const checkinSchema = z.object({
  programId: z.uuid(),
  week: z.number().int().min(1).max(12),
  sleep: score,
  nutrition: score,
  stress: score,
  energy: score,
});

/** "Rate your externals" for a week: sleep, nutrition, stress, energy (1-5). */
export async function saveCheckin(
  slug: string,
  raw: z.input<typeof checkinSchema>,
): Promise<LogResult> {
  const ctx = await requireTenant(slug);
  const parsed = checkinSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Pick a number from 1 to 5." };
  const { programId, week, ...values } = parsed.data;
  try {
    await withTenant(ctx, async (tx) => {
      const p = await tx.query.programs.findFirst({ where: eq(programs.id, programId) });
      if (!p?.athleteProfileId) throw new Error("not found");
      await tx
        .insert(weeklyCheckins)
        .values({
          tenantId: ctx.tenantId,
          programId,
          athleteProfileId: p.athleteProfileId,
          week,
          ...values,
          loggedBy: ctx.userId,
        })
        .onConflictDoUpdate({
          target: [weeklyCheckins.programId, weeklyCheckins.week],
          set: { ...values, loggedBy: ctx.userId, updatedAt: new Date() },
        });
    });
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Couldn't save. Please try again." };
  }
  revalidatePath(`/${slug}`, "layout");
  return { ok: true };
}
