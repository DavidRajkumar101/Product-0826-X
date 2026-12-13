import { describe, expect, it } from "vitest";
import { stableStringify } from "../src/common/crypto";

describe("stableStringify (idempotency request hashing)", () => {
  it("is order-independent for object keys", () => {
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
  });

  it("distinguishes different bodies", () => {
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }));
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 1, b: null }));
  });

  it("handles null and primitives", () => {
    expect(stableStringify(null)).toBe("null");
    expect(stableStringify(5)).toBe("5");
  });
});
