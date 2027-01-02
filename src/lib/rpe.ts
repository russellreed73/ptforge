/*
 * Jacob's RPE % chart, from his client app prototype. Coach-only maths:
 *   chart %   = how heavy a set is, as a % of one-rep max, for its reps and RPE
 *   E1RM      = load ÷ chart %           (estimated one-rep max from a logged set)
 *   load      = E1RM × chart %           (prescribed load for target reps and RPE)
 * Rows are RPE 10 down to 4, columns 1 to 9 reps. Half-RPEs between rows are
 * interpolated; more than 9 reps and RPE below 4 extrapolate along the same
 * diagonal. Results round to 0.5 kg, like the prototype.
 */
export const RPE_ROWS: Record<string, readonly number[]> = {
  "10": [100, 95.5, 92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2],
  "9.5": [97.8, 93.9, 90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1],
  "9": [95.5, 92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9],
  "8.5": [93.9, 90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3],
  "8": [92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7],
  "7.5": [90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4],
  "7": [89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0],
  "6.5": [87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7],
  "6": [86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3],
  "5.5": [85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0],
  "5": [83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6],
  "4.5": [82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0, 61.3],
  "4": [81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6, 59.9],
};
export const RPE_KEYS = Object.keys(RPE_ROWS)
  .map(Number)
  .sort((a, b) => b - a);

/** % of one-rep max for a set of `reps` at `rpe`, or null if it can't be worked out. */
export function chartPct(rpe: number, reps: number): number | null {
  if (!Number.isFinite(rpe) || !Number.isFinite(reps) || reps < 1 || rpe <= 0 || rpe > 10)
    return null;
  const clamped = Math.min(10, Math.max(4, rpe));
  const lower = Math.floor(clamped * 2) / 2;
  const upper = Math.min(10, lower + 0.5);
  const rowFor = (r: number) => {
    const row = RPE_ROWS[String(r)] ?? RPE_ROWS["8"];
    if (reps <= 9) return row[Math.round(reps) - 1];
    const last = row[8];
    const prev = row[7];
    return last - (prev - last) * (reps - 9);
  };
  let pct =
    lower === upper
      ? rowFor(lower)
      : rowFor(lower) + (rowFor(upper) - rowFor(lower)) * ((clamped - lower) / 0.5);
  if (rpe < 4) pct -= (4 - rpe) * 2 * 1.35;
  return Math.max(25, Math.round(pct * 10) / 10);
}

const half = (kg: number) => Math.round(kg * 2) / 2;

/** Estimated one-rep max (kg) from a logged set. */
export function e1rmFrom(loadKg: number, reps: number, rpe: number): number | null {
  const p = chartPct(rpe, reps);
  return p && loadKg > 0 ? half(loadKg / (p / 100)) : null;
}

/** Prescribed load (kg) for target reps and RPE, from an E1RM. */
export function loadFromE1rm(e1rmKg: number, reps: number, rpe: number): number | null {
  const p = chartPct(rpe, reps);
  return p && e1rmKg > 0 ? half(e1rmKg * (p / 100)) : null;
}

/** "5" → 5, "8e" → 8, "8-10" → 8, "AMRAP" → null */
export function repsNumber(reps: string): number | null {
  const n = parseInt(reps, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** "7" → 7, "7.5" → 7.5, "7-8" → 7.5 (middle), "" → null */
export function rpeNumber(target: string | undefined | null): number | null {
  if (!target) return null;
  const parts = target.split("-").map((x) => Number(x.trim()));
  if (parts.some((x) => !Number.isFinite(x))) return null;
  return parts.length === 2 ? (parts[0] + parts[1]) / 2 : parts[0];
}

/** Backdown weight (kg): the set before × (1 − %), to the nearest 0.5 kg. */
export function backdownWeight(previousKg: number, pct: number): number {
  return half(previousKg * (1 - pct / 100));
}

/** Which competition lift an exercise is, from its name. */
export type Lift = "squat" | "bench" | "deadlift";
export function liftOf(name: string): Lift | null {
  const n = name.toLowerCase();
  if (n.includes("squat")) return "squat";
  if (n.includes("bench")) return "bench";
  if (n.includes("deadlift")) return "deadlift";
  return null;
}
