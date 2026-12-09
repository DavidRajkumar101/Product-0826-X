import { describe, expect, it } from "vitest";
import {
  assertPaise,
  formatINR,
  paiseToRupees,
  percentOf,
  rupeesToPaise,
  splitPaise,
  sumPaise,
} from "../src/index";

describe("money", () => {
  it("formats paise as Indian rupees with grouping", () => {
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(5)).toBe("₹0.05");
    expect(formatINR(1234567)).toBe("₹12,345.67");
    expect(formatINR(1000000000)).toBe("₹1,00,00,000.00");
    expect(formatINR(-2550)).toBe("-₹25.50");
  });

  it("converts rupees without float drift", () => {
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise("4.5")).toBe(450);
    expect(paiseToRupees(450)).toBe(4.5);
  });

  it("rejects non-integer paise", () => {
    expect(() => assertPaise(10.5)).toThrow(/integer/);
    expect(() => formatINR(Number.NaN)).toThrow();
  });

  it("computes basis-point percentages with half-up rounding", () => {
    expect(percentOf(10000, 500)).toBe(500);
    expect(percentOf(199, 500)).toBe(10); // 9.95 -> 10
    expect(percentOf(1, 500)).toBe(0); // 0.05 paise rounds to 0
    expect(percentOf(1, 5000)).toBe(1); // exactly 0.5 paise rounds half-up
    expect(percentOf(0, 1800)).toBe(0);
    expect(() => percentOf(100, 5.5)).toThrow();
  });

  it("sums and splits without losing a paisa", () => {
    expect(sumPaise([1, 2, 3])).toBe(6);
    expect(splitPaise(100, 3)).toEqual([34, 33, 33]);
    expect(splitPaise(100, 3).reduce((a, b) => a + b, 0)).toBe(100);
    expect(splitPaise(2, 5)).toEqual([1, 1, 0, 0, 0]);
  });
});
