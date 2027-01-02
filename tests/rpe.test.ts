import { describe, expect, it } from "vitest";
import {
  backdownWeight,
  chartPct,
  e1rmFrom,
  liftOf,
  loadFromE1rm,
  repsNumber,
  rpeNumber,
} from "@/lib/rpe";

describe("Jacob's RPE chart", () => {
  it("reads the table", () => {
    expect(chartPct(10, 1)).toBe(100);
    expect(chartPct(7, 5)).toBe(78.6);
    expect(chartPct(8, 9)).toBe(70.7);
    expect(chartPct(4, 1)).toBe(81.1);
  });

  it("interpolates between half-RPE rows", () => {
    // 7.25 is halfway between RPE 7 (78.6) and 7.5 (79.9) at 5 reps
    expect(chartPct(7.25, 5)).toBe(79.3);
  });

  it("extrapolates past 9 reps and below RPE 4", () => {
    // RPE 8: 9 reps 70.7, 8 reps 73.9 → each extra rep drops 3.2
    expect(chartPct(8, 10)).toBe(67.5);
    expect(chartPct(3, 1)).toBe(78.4);
    expect(chartPct(1, 30)).toBe(25); // never below 25%
  });

  it("rejects impossible inputs", () => {
    expect(chartPct(11, 5)).toBeNull();
    expect(chartPct(8, 0)).toBeNull();
    expect(chartPct(Number.NaN, 5)).toBeNull();
  });

  it("works out E1RM and prescribed loads, to the nearest 0.5 kg", () => {
    expect(e1rmFrom(127, 5, 7)).toBe(161.5); // 127 ÷ 78.6%
    expect(loadFromE1rm(180, 5, 8)).toBe(146); // 180 × 81.1% = 145.98
    expect(e1rmFrom(0, 5, 7)).toBeNull();
  });

  it("chains backdown sets", () => {
    expect(backdownWeight(127, 8)).toBe(117); // 116.84 → 117
    expect(backdownWeight(100, 19.5)).toBe(80.5);
  });

  it("reads reps and RPE targets", () => {
    expect(repsNumber("5")).toBe(5);
    expect(repsNumber("10e")).toBe(10);
    expect(repsNumber("AMRAP")).toBeNull();
    expect(rpeNumber("7.5")).toBe(7.5);
    expect(rpeNumber("7-8")).toBe(7.5);
    expect(rpeNumber("")).toBeNull();
  });

  it("knows which competition lift an exercise is", () => {
    expect(liftOf("Competition Squat")).toBe("squat");
    expect(liftOf("Pause Bench Press")).toBe("bench");
    expect(liftOf("Romanian Deadlift")).toBe("deadlift");
    expect(liftOf("Lat Pulldown")).toBeNull();
  });
});
