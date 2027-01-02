"use client";

import { useState } from "react";
import { useUnit } from "@/components/unit";
import { chartPct, loadFromE1rm, RPE_KEYS } from "@/lib/rpe";
import { formatWeight, fromKg, parseWeight } from "@/lib/units";

/** Coach only: prescribed load from an E1RM (load = E1RM × chart %), like Jacob's prototype. */
export function LoadCalculator({ defaultE1rmKg }: { defaultE1rmKg: number | null }) {
  const unit = useUnit("sbd");
  const [e1rm, setE1rm] = useState(
    defaultE1rmKg ? String(Math.round(fromKg(defaultE1rmKg, unit) * 10) / 10) : "",
  );
  const [reps, setReps] = useState("5");
  const [rpe, setRpe] = useState("8");
  const e1rmKg = parseWeight(e1rm, unit);
  const pct = chartPct(Number(rpe), Number(reps));
  const load = e1rmKg ? loadFromE1rm(e1rmKg, Number(reps), Number(rpe)) : null;
  const input =
    "border-border bg-background text-foreground focus:border-primary w-full border px-2 py-1.5 text-sm tabular-nums focus:outline-none";
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">E1RM ({unit})</span>
          <input
            className={input}
            inputMode="decimal"
            value={e1rm}
            onChange={(e) => setE1rm(e.target.value)}
            aria-label="Calculator E1RM"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">Reps</span>
          <input
            className={input}
            inputMode="numeric"
            value={reps}
            onChange={(e) => setReps(e.target.value)}
            aria-label="Calculator reps"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">Target RPE</span>
          <input
            className={input}
            inputMode="decimal"
            value={rpe}
            onChange={(e) => setRpe(e.target.value)}
            aria-label="Calculator target RPE"
          />
        </label>
      </div>
      <p className="text-sm tabular-nums">
        Chart: <strong>{pct === null ? "—" : `${pct}%`}</strong> → Load:{" "}
        <strong className="text-primary font-heading text-lg">
          {load !== null ? formatWeight(load, unit) : "—"}
        </strong>
      </p>
      {load !== null && (
        <p className="text-muted text-xs tabular-nums">
          Range {formatWeight(load - 5, unit)} – {formatWeight(load + 5, unit)}
        </p>
      )}
    </div>
  );
}

/** Coach only: Jacob's RPE % chart (reps across, RPE down). */
export function RpeChart() {
  const rows = [...RPE_KEYS, 3.5, 3, 2.5];
  const reps = Array.from({ length: 12 }, (_, i) => i + 1);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs tabular-nums">
        <thead>
          <tr className="text-muted">
            <th className="px-1.5 py-1 text-left">RPE</th>
            {reps.map((r) => (
              <th key={r} className="px-1.5 py-1 text-right font-normal">
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k} className={k < 4 ? "text-muted" : ""}>
              <td className="px-1.5 py-0.5 font-semibold">
                {k.toFixed(1)}
                {k < 4 && "*"}
              </td>
              {reps.map((r) => (
                <td key={r} className={`px-1.5 py-0.5 text-right ${r > 9 ? "text-muted" : ""}`}>
                  {chartPct(k, r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted mt-2 text-xs">
        % of one-rep max. Grey values (over 9 reps, below RPE 4) are extrapolated along the same
        diagonal.
      </p>
    </div>
  );
}
