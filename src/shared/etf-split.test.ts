import { describe, expect, test } from "bun:test";
import { parsePositive, percentOf, splitCents } from "./etf-split";

describe("parsePositive", () => {
  test("takes a comma or a dot; empty, zero, negative and text are null", () => {
    expect(parsePositive("12,5")).toBe(12.5);
    expect(parsePositive(" 12.5 ")).toBe(12.5);
    for (const text of ["", " ", "0", "-1", "abc"]) expect(parsePositive(text)).toBeNull();
  });
});

describe("splitCents", () => {
  test("amounts count as typed; shares are of the total", () => {
    expect(
      splitCents(
        [
          { mode: "amount", value: "25,50" },
          { mode: "percent", value: "50" },
          { mode: "percent", value: "" },
        ],
        10_000,
      ),
    ).toEqual([2550, 5000, 0]);
  });

  test("shares together round to exactly their summed share", () => {
    const half = { mode: "percent", value: "50" } as const;
    expect(splitCents([half, half], 101)).toEqual([51, 50]);
    const third = { mode: "percent", value: "33.3333333333" } as const;
    expect(splitCents([third, third, third], 10_000).reduce((a, b) => a + b)).toBe(10_000);
  });
});

describe("percentOf", () => {
  test("is the share in percent, 0 of nothing", () => {
    expect(percentOf(2500, 10_000)).toBe(25);
    expect(percentOf(5, 0)).toBe(0);
  });
});
