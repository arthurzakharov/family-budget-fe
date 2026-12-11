import { describe, expect, test } from "bun:test";
import { cumulativeByMonth, monthKeys } from "./charts";

describe("monthKeys", () => {
  test("lists every month across a new year, both ends in", () => {
    expect(monthKeys("2025-11-15", "2026-02-01")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
  test("one month when both are in it", () => {
    expect(monthKeys("2026-03", "2026-03-31")).toEqual(["2026-03"]);
  });
  test("nothing when the end is before the start", () => {
    expect(monthKeys("2026-03", "2026-02")).toEqual([]);
  });
});

describe("cumulativeByMonth", () => {
  const months = ["2026-01", "2026-02", "2026-03"];
  test("adds up to the end of each month, carrying over months without entries", () => {
    const entries = [
      { date: "2026-01-05", amount: 100 },
      { date: "2026-01-20", amount: 50 },
      { date: "2026-03-02", amount: -30 },
    ];
    expect(cumulativeByMonth(entries, months)).toEqual([150, 150, 120]);
  });
  test("counts earlier entries in the first month and leaves out later ones", () => {
    const entries = [
      { date: "2025-12-31", amount: 10 },
      { date: "2026-04-01", amount: 99 },
    ];
    expect(cumulativeByMonth(entries, months)).toEqual([10, 10, 10]);
  });
});
