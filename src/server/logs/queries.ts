import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { ProgramContent } from "@/lib/programs";
import { liftOf, loadFromE1rm, repsNumber, rpeNumber, backdownWeight, type Lift } from "@/lib/rpe";
import { athleteIntakes, exercises, weeklyCheckins, workoutLogs } from "../db/schema";
import { withTenant, type TenantContext } from "../db/tenant";

export type SetLog = { weightKg: number | null; rpe: number | null; e1rmKg: number | null };
export type Checkin = {
  sleep: number | null;
  nutrition: number | null;
  stress: number | null;
  energy: number | null;
};

/** Logged sets of a block, keyed "setId|week", and weekly check-ins keyed by week. */
export async function getProgramLogs(ctx: TenantContext, programId: string) {
  return withTenant(ctx, async (tx) => {
    const logs = await tx
      .select({
        setId: workoutLogs.setId,
        week: workoutLogs.week,
        weightKg: workoutLogs.weightKg,
        rpe: workoutLogs.rpe,
        e1rmKg: workoutLogs.e1rmKg,
      })
      .from(workoutLogs)
      .where(eq(workoutLogs.programId, programId));
    const checkins = await tx
      .select()
      .from(weeklyCheckins)
      .where(eq(weeklyCheckins.programId, programId));
    const logMap: Record<string, SetLog> = {};
    for (const l of logs)
      logMap[`${l.setId}|${l.week}`] = { weightKg: l.weightKg, rpe: l.rpe, e1rmKg: l.e1rmKg };
    const checkinMap: Record<number, Checkin> = {};
    for (const c of checkins)
      checkinMap[c.week] = {
        sleep: c.sleep,
        nutrition: c.nutrition,
        stress: c.stress,
        energy: c.energy,
      };
    return { logs: logMap, checkins: checkinMap };
  });
}

export type LiftE1rm = { kg: number; source: "logs" | "intake"; date: string | null };

/**
 * Each competition lift's current E1RM for a client: the best E1RM from
 * their most recent two weeks of logged competition-lift sets, or else the
 * maxes in their intake. Coach-only information.
 */
export async function currentE1rms(
  ctx: TenantContext,
  athleteProfileId: string,
): Promise<Partial<Record<Lift, LiftE1rm>>> {
  return withTenant(ctx, async (tx) => {
    const rows = await tx
      .select({
        name: workoutLogs.exerciseName,
        e1rmKg: workoutLogs.e1rmKg,
        at: workoutLogs.updatedAt,
      })
      .from(workoutLogs)
      .innerJoin(exercises, eq(exercises.id, workoutLogs.exerciseId))
      .where(
        and(
          eq(workoutLogs.athleteProfileId, athleteProfileId),
          eq(exercises.isCompetitionLift, true),
          isNotNull(workoutLogs.e1rmKg),
        ),
      )
      .orderBy(desc(workoutLogs.updatedAt))
      .limit(500);
    const out: Partial<Record<Lift, LiftE1rm>> = {};
    for (const lift of ["squat", "bench", "deadlift"] as const) {
      const mine = rows.filter((r) => liftOf(r.name) === lift);
      if (!mine.length) continue;
      const newest = mine[0].at.getTime();
      const recent = mine.filter((r) => newest - r.at.getTime() <= 14 * 86_400_000);
      const best = recent.reduce((m, r) => Math.max(m, r.e1rmKg ?? 0), 0);
      if (best > 0)
        out[lift] = { kg: best, source: "logs", date: mine[0].at.toISOString().slice(0, 10) };
    }
    const missing = (["squat", "bench", "deadlift"] as const).filter((l) => !out[l]);
    if (missing.length) {
      const intake = await tx.query.athleteIntakes.findFirst({
        where: eq(athleteIntakes.athleteProfileId, athleteProfileId),
      });
      if (intake) {
        const pick = (a: number | null, b: number | null) => Math.max(a ?? 0, b ?? 0) || null;
        const fromIntake: Record<Lift, number | null> = {
          squat: pick(intake.compSquatKg, intake.gymSquatKg),
          bench: pick(intake.compBenchKg, intake.gymBenchKg),
          deadlift: pick(intake.compDeadliftKg, intake.gymDeadliftKg),
        };
        for (const l of missing)
          if (fromIntake[l]) out[l] = { kg: fromIntake[l]!, source: "intake", date: null };
      }
    }
    return out;
  });
}

/**
 * Estimated loads for exercises where the coach turned on "show estimated
 * load", keyed "setId|week". Only the estimate goes to the athlete's phone,
 * never the E1RM it came from (Jacob's rule). Working sets: E1RM × chart %
 * for the set's reps and RPE target; backdowns: the estimate of the set
 * before, less the backdown %.
 */
export async function estimatedLoads(
  ctx: TenantContext,
  athleteProfileId: string,
  content: ProgramContent,
  weeks: number,
): Promise<Record<string, number>> {
  const wanted = content.days.flatMap((d) =>
    d.exercises.filter((e) => e.showEstimatedLoad && e.exerciseId),
  );
  if (!wanted.length) return {};
  const ids = [...new Set(wanted.map((e) => e.exerciseId!))];
  const comp = await withTenant(ctx, (tx) =>
    tx
      .select({ id: exercises.id, name: exercises.name, competition: exercises.isCompetitionLift })
      .from(exercises)
      .where(inArray(exercises.id, ids)),
  );
  const e1 = await currentE1rms(ctx, athleteProfileId);
  const out: Record<string, number> = {};
  for (const ex of wanted) {
    const lib = comp.find((c) => c.id === ex.exerciseId);
    const lift = lib?.competition ? liftOf(lib.name) : null;
    const max = lift ? e1[lift]?.kg : undefined;
    if (!max) continue;
    for (let w = 1; w <= weeks; w++) {
      let prev: number | null = null;
      for (const s of ex.sets) {
        let est: number | null = null;
        if (s.backdownPct !== null)
          est = prev !== null ? backdownWeight(prev, s.backdownPct) : null;
        else {
          const reps = repsNumber(s.reps);
          const rpe = rpeNumber(s.rpe[w - 1]);
          est = reps && rpe ? loadFromE1rm(max, reps, rpe) : null;
        }
        if (est !== null) out[`${s.id}|${w}`] = est;
        prev = est;
      }
    }
  }
  return out;
}
