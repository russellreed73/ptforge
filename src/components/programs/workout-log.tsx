"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { VideoPlayer } from "@/components/exercises/video-player";
import { useUnit } from "@/components/unit";
import {
  formatRpe,
  type ProgramContent,
  type ProgramExercise,
  type ProgramSet,
} from "@/lib/programs";
import { backdownWeight, repsNumber } from "@/lib/rpe";
import { formatWeight, fromKg, parseWeight, type Unit } from "@/lib/units";
import { logSet, saveCheckin, type LogResult } from "@/app/[tenant]/(app)/programs/log-actions";
import type { ViewExerciseInfo } from "./program-view";

type SetLog = { weightKg: number | null; rpe: number | null; e1rmKg: number | null };
type Checkin = {
  sleep: number | null;
  nutrition: number | null;
  stress: number | null;
  energy: number | null;
};
type Pending = {
  programId: string;
  week: number;
  setId: string;
  weightKg: number | null;
  rpe: number | null;
};

const key = (setId: string, week: number) => `${setId}|${week}`;
const queueKey = (programId: string) => `ptforge:pending-logs:${programId}`;

function readQueue(programId: string): Record<string, Pending> {
  try {
    return JSON.parse(localStorage.getItem(queueKey(programId)) ?? "{}");
  } catch {
    return {};
  }
}
function writeQueue(programId: string, q: Record<string, Pending>) {
  try {
    if (Object.keys(q).length) localStorage.setItem(queueKey(programId), JSON.stringify(q));
    else localStorage.removeItem(queueKey(programId));
  } catch {
    // storage unavailable (private mode): saving still works while online
  }
}

const shown = (kg: number | null | undefined, unit: Unit) =>
  kg == null ? "" : String(Math.round(fromKg(kg, unit) * 10) / 10);

/**
 * Jacob's Program tab with logging. The athlete picks a day and week, sees
 * each set's reps and RPE target, and saves the weight they chose and their
 * actual RPE. Backdown sets fill in from the set before. Coaches see the same
 * screen with each set's E1RM and can log on a client's behalf.
 */
export function WorkoutLog({
  slug,
  programId,
  name,
  goals,
  weeks,
  initialWeek,
  content,
  info,
  initialLogs,
  initialCheckins,
  estimates,
  mode,
  readOnly = false,
}: {
  slug: string;
  programId: string;
  name: string;
  goals: string | null;
  weeks: number;
  initialWeek: number;
  content: ProgramContent;
  info: Record<string, ViewExerciseInfo>;
  initialLogs: Record<string, SetLog>;
  initialCheckins: Record<number, Checkin>;
  /** Athlete only: estimated loads (kg) keyed "setId|week" for lifts where the coach turned them on. */
  estimates: Record<string, number>;
  mode: "athlete" | "coach";
  readOnly?: boolean;
}) {
  const sbdUnit = useUnit("sbd");
  const generalUnit = useUnit("general");
  const [dayIdx, setDayIdx] = useState(0);
  const [week, setWeek] = useState(initialWeek);
  const [logs, setLogs] = useState(initialLogs);
  const [openVideo, setOpenVideo] = useState<string | null>(null);
  const [queuedKeys, setQueuedKeys] = useState<string[]>([]);
  const queued = queuedKeys.length;
  const setQueued = () => setQueuedKeys(Object.keys(readQueue(programId)));
  const day = content.days[Math.min(dayIdx, content.days.length - 1)];
  const coach = mode === "coach";

  // Sets saved while offline wait on this phone and go out when it reconnects.
  const flush = useCallback(async () => {
    const q = readQueue(programId);
    for (const [k, p] of Object.entries(q)) {
      try {
        const r = await logSet(slug, p);
        // Saved, or refused (a refusal won't succeed on a retry either).
        delete q[k];
        if (r.ok)
          setLogs((l) => ({
            ...l,
            [k]: { weightKg: p.weightKg, rpe: p.rpe, e1rmKg: r.e1rmKg ?? null },
          }));
      } catch {
        break; // still offline
      }
    }
    writeQueue(programId, q);
    setQueuedKeys(Object.keys(q));
  }, [programId, slug]);
  useEffect(() => {
    const t = setTimeout(flush, 0);
    window.addEventListener("online", flush);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", flush);
    };
  }, [flush, programId]);

  const loggedCount = useMemo(() => {
    const out: number[] = [];
    for (const d of content.days) {
      let n = 0;
      for (const e of d.exercises)
        for (const s of e.sets) if (logs[key(s.id, week)]?.weightKg != null) n++;
      out.push(n);
    }
    return out;
  }, [content, logs, week]);

  if (!day) return <p className="text-subtle">This block has no days yet.</p>;

  const unitFor = (ex: ProgramExercise): Unit =>
    ex.exerciseId && info[ex.exerciseId]?.competition ? sbdUnit : generalUnit;

  const videoToggle = (k: string, exerciseId: string | null) => {
    const v = exerciseId ? info[exerciseId]?.video : null;
    if (!v) return null;
    const open = openVideo === k;
    return (
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpenVideo(open ? null : k)}
        className={`font-heading shrink-0 border px-2.5 py-1 text-[0.7rem] font-semibold tracking-[0.12em] uppercase pointer-coarse:px-3 pointer-coarse:py-2.5 ${
          open ? "border-primary bg-primary text-primary-foreground" : "border-primary text-primary"
        }`}
      >
        {open ? "Close video" : "▶ Video"}
      </button>
    );
  };
  const videoPanel = (k: string, exerciseId: string | null, title: string) => {
    const v = exerciseId ? info[exerciseId]?.video : null;
    return openVideo === k && v ? (
      <div className="mt-3">
        <VideoPlayer slug={slug} title={title} video={v} />
      </div>
    ) : null;
  };

  const onSaved = (setId: string, w: number, value: SetLog) =>
    setLogs((l) => ({ ...l, [key(setId, w)]: value }));
  const onQueued = () => setQueued();

  return (
    <div className="flex flex-col gap-5">
      <div>
        {!coach && <p className="eyebrow mb-2">{name}</p>}
        {goals && <p className="text-subtle text-sm">Goals: {goals}</p>}
      </div>

      {queued > 0 && (
        <p role="status" className="border-primary text-subtle border px-3 py-2 text-sm">
          {queued} set{queued === 1 ? "" : "s"} saved on this device. They&apos;ll be sent when
          you&apos;re back online.
        </p>
      )}

      {content.days.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Day">
          {content.days.map((d, i) => {
            const total = d.exercises.reduce((n, e) => n + e.sets.length, 0);
            const done = total > 0 && loggedCount[i] === total;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={i === dayIdx}
                onClick={() => {
                  setDayIdx(i);
                  setOpenVideo(null);
                }}
                className={`font-heading shrink-0 border px-3 py-2 text-xs font-semibold tracking-[0.12em] whitespace-nowrap uppercase pointer-coarse:py-3 ${
                  i === dayIdx
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-subtle"
                }`}
              >
                {d.title.split("—")[0].trim() || `Day ${i + 1}`}
                {done && " ✓"}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-3xl">{day.title}</h2>
        <div className="flex gap-1.5" role="group" aria-label="Week">
          {Array.from({ length: weeks }, (_, w) => (
            <button
              key={w}
              type="button"
              aria-pressed={week === w + 1}
              onClick={() => setWeek(w + 1)}
              className={`font-heading border px-2.5 py-1 text-xs font-semibold tracking-[0.12em] pointer-coarse:px-3.5 pointer-coarse:py-2.5 ${
                week === w + 1 ? "border-primary text-primary" : "border-border text-subtle"
              }`}
            >
              W{w + 1}
            </button>
          ))}
        </div>
      </div>

      <p className="border-border bg-surface text-subtle border px-3 py-2 text-xs">
        {coach
          ? "Coach view: each logged set shows its E1RM (only coaches see these). You can log on your client's behalf."
          : "Pick your own weight for each set: you see the reps and RPE target, then enter the weight you chose and your actual RPE."}
      </p>

      {day.notes && <p className="text-subtle text-sm whitespace-pre-line">{day.notes}</p>}

      {day.warmups.length > 0 && (
        <section className="border-border bg-surface border p-4" aria-label="Warm-up">
          <h3 className="font-heading text-muted text-xs font-semibold tracking-[0.15em] uppercase">
            Pre — warm-up
          </h3>
          <ul className="divide-border mt-2 divide-y">
            {day.warmups.map((w) => (
              <li key={w.id} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{w.name}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-subtle tabular-nums">{w.dose}</span>
                    {videoToggle(w.id, w.exerciseId)}
                  </span>
                </div>
                {videoPanel(w.id, w.exerciseId, w.name)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {day.exercises.map((ex) => {
        const unit = unitFor(ex);
        const sbd = ex.exerciseId ? info[ex.exerciseId]?.competition : false;
        // Backdown autofill chains from each set's logged (or autofilled) weight.
        let prevKg: number | null = null;
        const auto: (number | null)[] = ex.sets.map((s) => {
          const own = logs[key(s.id, week)]?.weightKg ?? null;
          const calc =
            s.backdownPct !== null && prevKg !== null
              ? backdownWeight(prevKg, s.backdownPct)
              : null;
          prevKg = own ?? calc;
          return calc;
        });
        return (
          <section key={ex.id} className="border-border bg-surface border p-4" aria-label={ex.name}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-heading text-lg font-semibold tracking-[0.06em] uppercase">
                {ex.name}
                {sbd && <span className="text-primary ml-2 text-xs">SBD</span>}
              </h3>
              {videoToggle(ex.id, ex.exerciseId)}
            </div>
            {ex.notes && <p className="text-subtle mt-1 text-sm">{ex.notes}</p>}
            {videoPanel(ex.id, ex.exerciseId, ex.name)}
            <div className="mt-3 flex flex-col gap-3">
              {ex.sets.map((s, si) => (
                <SetRow
                  key={`${s.id}|${week}`}
                  slug={slug}
                  programId={programId}
                  week={week}
                  exName={ex.name}
                  set={s}
                  index={si}
                  unit={unit}
                  log={logs[key(s.id, week)] ?? null}
                  autoKg={auto[si]}
                  estimateKg={coach ? null : (estimates[key(s.id, week)] ?? null)}
                  coach={coach}
                  readOnly={readOnly}
                  pending={queuedKeys.includes(key(s.id, week))}
                  onSaved={(v) => onSaved(s.id, week, v)}
                  onQueued={onQueued}
                />
              ))}
            </div>
          </section>
        );
      })}
      {day.exercises.length === 0 && <p className="text-subtle">No exercises on this day.</p>}

      <Externals
        slug={slug}
        programId={programId}
        week={week}
        initial={initialCheckins[week] ?? null}
        readOnly={readOnly}
      />
    </div>
  );
}

function SetRow({
  slug,
  programId,
  week,
  exName,
  set: s,
  index,
  unit,
  log,
  autoKg,
  estimateKg,
  coach,
  readOnly,
  pending,
  onSaved,
  onQueued,
}: {
  slug: string;
  programId: string;
  week: number;
  exName: string;
  set: ProgramSet;
  index: number;
  unit: Unit;
  log: SetLog | null;
  autoKg: number | null;
  estimateKg: number | null;
  coach: boolean;
  readOnly: boolean;
  /** Saved on this device, waiting to be sent. */
  pending: boolean;
  onSaved: (v: SetLog) => void;
  onQueued: () => void;
}) {
  const isBackdown = s.backdownPct !== null;
  const target = isBackdown
    ? `${s.backdownPct}% lighter`
    : formatRpe(s.rpe[week - 1]) || "No RPE target";
  // What's typed in the weight box; null = show the saved (or autofilled) weight.
  const [draft, setDraft] = useState<{ value: string; unit: Unit } | null>(null);
  const edited = draft !== null && draft.unit === unit;
  const weight = edited ? draft.value : shown(log?.weightKg ?? (isBackdown ? autoKg : null), unit);
  const setWeight = (value: string) => setDraft({ value, unit });
  const [rpe, setRpe] = useState(log?.rpe != null ? String(log.rpe) : "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "queued" | "error">(
    log?.weightKg != null || log?.rpe != null ? "saved" : "idle",
  );
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const weightKg = weight.trim() ? parseWeight(weight, unit) : null;
    if (weight.trim() && weightKg === null) return setError(`Enter the weight in ${unit}.`);
    const r = rpe.trim() ? Number(rpe.replace(",", ".")) : null;
    if (r !== null && (!Number.isFinite(r) || r < 1 || r > 10 || !Number.isInteger(r * 2)))
      return setError("RPE is 1 to 10, in steps of 0.5.");
    const payload = { programId, week, setId: s.id, weightKg, rpe: r };
    setStatus("saving");
    let res: LogResult;
    try {
      res = await logSet(slug, payload);
    } catch {
      // Offline: keep it on this phone and send it later.
      const q = readQueue(programId);
      q[key(s.id, week)] = payload;
      writeQueue(programId, q);
      onQueued();
      onSaved({ weightKg, rpe: r, e1rmKg: null });
      setDraft(null);
      return setStatus("queued");
    }
    if (!res.ok) {
      setStatus("error");
      return setError(res.error);
    }
    onSaved({ weightKg, rpe: r, e1rmKg: res.e1rmKg ?? null });
    setDraft(null);
    setStatus("saved");
  };

  const reps = repsNumber(s.reps);
  const statusText = {
    idle: "",
    saving: "Saving…",
    saved: "✓ Saved",
    queued: pending ? "Saved on this device" : "✓ Saved",
    error: "",
  }[status];

  return (
    <div className="border-border bg-background border p-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-heading text-muted text-xs font-semibold tracking-[0.12em] uppercase">
          Set {index + 1}
        </span>
        <span className="font-heading text-2xl font-semibold tabular-nums">
          {s.reps || "—"}
          <span className="ml-1 text-sm">{reps ? "reps" : ""}</span>
        </span>
        <span className="bg-primary text-primary-foreground font-heading px-2 py-0.5 text-sm font-semibold tracking-[0.06em]">
          {target}
        </span>
        {coach && log?.e1rmKg != null && (
          <span className="text-primary ml-auto text-xs font-semibold tabular-nums">
            E1RM {formatWeight(log.e1rmKg, unit)}
          </span>
        )}
      </div>

      {estimateKg !== null && (
        <p className="border-border bg-surface mt-2 border px-2 py-1.5 text-xs tabular-nums">
          Estimated range:{" "}
          <strong>
            {formatWeight(Math.max(0, estimateKg - 5), unit)} – {formatWeight(estimateKg + 5, unit)}
          </strong>{" "}
          <span className="text-muted">(a guide only; enter the weight you chose)</span>
        </p>
      )}

      <div className="mt-3 flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-xs">
          <span className="font-heading text-subtle font-semibold tracking-[0.12em] uppercase">
            Actual RPE
          </span>
          <input
            inputMode="decimal"
            aria-label={`${exName} set ${index + 1} actual RPE`}
            value={rpe}
            disabled={readOnly}
            placeholder="—"
            onChange={(e) => {
              setRpe(e.target.value);
              setStatus("idle");
            }}
            className="border-border bg-surface text-foreground focus:border-primary w-full border px-3 py-2.5 text-lg tabular-nums focus:outline-none"
          />
        </label>
        <label className="flex flex-[1.4] flex-col gap-1 text-xs">
          <span className="font-heading text-subtle font-semibold tracking-[0.12em] uppercase">
            Weight ({unit})
          </span>
          <input
            inputMode="decimal"
            aria-label={`${exName} set ${index + 1} weight`}
            value={weight}
            disabled={readOnly}
            placeholder={isBackdown && autoKg === null ? "Log the set before" : "Your weight"}
            onChange={(e) => {
              setWeight(e.target.value);
              setStatus("idle");
            }}
            className="border-border bg-surface text-foreground focus:border-primary w-full border px-3 py-2.5 text-lg tabular-nums focus:outline-none"
          />
        </label>
        {!readOnly && (
          <button
            type="button"
            onClick={save}
            disabled={status === "saving"}
            className="btn-shape bg-primary text-primary-foreground hover:bg-primary-hover font-heading px-4 py-3 text-sm font-semibold tracking-[0.15em] uppercase disabled:opacity-50"
          >
            Save
          </button>
        )}
      </div>
      {isBackdown && autoKg !== null && log?.weightKg == null && !edited && (
        <p className="text-muted mt-1.5 text-xs">
          Filled in from the set before ({s.backdownPct}% lighter). Change it if you lifted
          something different.
        </p>
      )}
      {(statusText || error) && (
        <p
          className={`mt-1.5 text-xs ${error ? "text-danger" : status === "queued" && pending ? "text-primary" : "text-success"}`}
          role="status"
        >
          {error ?? statusText}
        </p>
      )}
    </div>
  );
}

const EXTERNALS = [
  ["sleep", "Sleep"],
  ["nutrition", "Nutrition"],
  ["stress", "Stress"],
  ["energy", "Energy"],
] as const;

/** "Rate your externals" for the week, 1 = poor to 5 = excellent. */
function Externals({
  slug,
  programId,
  week,
  initial,
  readOnly,
}: {
  slug: string;
  programId: string;
  week: number;
  initial: Checkin | null;
  readOnly: boolean;
}) {
  const empty: Checkin = { sleep: null, nutrition: null, stress: null, energy: null };
  const [vals, setVals] = useState<Checkin>(initial ?? empty);
  const [shownWeek, setShownWeek] = useState(week);
  const [msg, setMsg] = useState<string | null>(null);
  if (shownWeek !== week) {
    setShownWeek(week);
    setVals(initial ?? empty);
    setMsg(null);
  }
  const nums = Object.values(vals).filter((v): v is number => v !== null);
  const avg = nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1) : "—";
  return (
    <section className="border-border bg-surface border p-4" aria-label="Rate your externals">
      <div className="flex items-center justify-between">
        <h3 className="font-heading text-sm font-semibold tracking-[0.15em] uppercase">
          Rate your externals
        </h3>
        <span className="text-muted text-xs tabular-nums">
          Week {week} average: {avg} / 5
        </span>
      </div>
      <p className="text-muted mt-1 text-xs">1 = poor, 5 = excellent</p>
      {EXTERNALS.map(([k, label]) => (
        <div key={k} className="mt-3 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold">{label}</span>
          <div className="flex gap-1.5" role="group" aria-label={label}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                disabled={readOnly}
                aria-pressed={vals[k] === n}
                aria-label={`${label} ${n} of 5`}
                onClick={() => {
                  setVals({ ...vals, [k]: n });
                  setMsg(null);
                }}
                className={`size-9 border text-sm font-semibold tabular-nums pointer-coarse:size-11 ${
                  vals[k] === n
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-subtle"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!readOnly && (
        <button
          type="button"
          onClick={async () => {
            try {
              const r = await saveCheckin(slug, { programId, week, ...vals });
              setMsg(r.ok ? "✓ Saved" : r.error);
            } catch {
              setMsg("You're offline. Try again when you're connected.");
            }
          }}
          className="btn-shape bg-primary text-primary-foreground hover:bg-primary-hover font-heading mt-4 w-full px-4 py-2.5 text-sm font-semibold tracking-[0.15em] uppercase"
        >
          Save externals — week {week}
        </button>
      )}
      {msg && (
        <p className="text-subtle mt-2 text-xs" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
