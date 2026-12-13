import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyRazorpaySignature } from "../src/modules/payments/razorpay-signature";

const SECRET = "test-secret";

function sign(orderId: string, paymentId: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(`${orderId}|${paymentId}`, "utf8").digest("hex");
}

describe("verifyRazorpaySignature", () => {
  it("accepts a valid signature", () => {
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", sign("order_1", "pay_1"))).toBe(true);
  });

  it("rejects a signature for a different payment id", () => {
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", sign("order_1", "pay_2"))).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", sign("order_1", "pay_1", "wrong"))).toBe(false);
  });

  it("rejects malformed signatures without throwing", () => {
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", "not-hex")).toBe(false);
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", "")).toBe(false);
    expect(verifyRazorpaySignature(SECRET, "order_1", "pay_1", "abcd")).toBe(false);
  });
});
