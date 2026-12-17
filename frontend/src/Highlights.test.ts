import { describe, it, expect } from "vitest";
import { dailyAverage } from "./Highlights";
describe("average daily operating cost in minor units", () => {
  it("rounds a half unit up without losing precision", () => {
    expect(dailyAverage(1, 2)).toBe(1);
    expect(dailyAverage(100, 3)).toBe(33);
    expect(dailyAverage(0, 31)).toBe(0);
    expect(dailyAverage(Number.MAX_SAFE_INTEGER, 2)).toBe(4503599627370496);
  });
  it("rejects invalid intervals and unsafe totals", () => {
    expect(dailyAverage(20, 0)).toBeNull();
    expect(dailyAverage(0.1, 10)).toBeNull();
    expect(dailyAverage(Number.MAX_SAFE_INTEGER + 1, 1)).toBeNull();
  });
});
