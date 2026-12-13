import { describe, expect, it } from "vitest";
import {
  ISSUE_TYPES,
  canOpenIssue,
  canTransitionIssue,
  canUploadPod,
} from "../src/state-machines";

describe("issue lifecycle", () => {
  it("allows OPEN -> ACKNOWLEDGED -> RESOLVED and direct resolution", () => {
    expect(canTransitionIssue("OPEN", "ACKNOWLEDGED")).toBe(true);
    expect(canTransitionIssue("ACKNOWLEDGED", "RESOLVED")).toBe(true);
    expect(canTransitionIssue("OPEN", "RESOLVED")).toBe(true);
    expect(canTransitionIssue("OPEN", "REJECTED")).toBe(true);
  });

  it("rejects illegal or terminal transitions", () => {
    for (const [from, to] of [
      ["OPEN", "OPEN"],
      ["RESOLVED", "OPEN"],
      ["REJECTED", "RESOLVED"],
      ["ACKNOWLEDGED", "OPEN"],
      ["bogus", "RESOLVED"],
    ] as const) {
      expect(canTransitionIssue(from, to)).toBe(false);
    }
  });

  it("exposes the allowed issue types", () => {
    expect(ISSUE_TYPES).toContain("DAMAGED");
    expect(ISSUE_TYPES).toContain("OTHER");
  });
});

describe("issue eligibility and POD", () => {
  it("issues only after delivery or cancellation", () => {
    for (const status of ["DELIVERED", "COMPLETED", "CANCELLED"]) {
      expect(canOpenIssue(status)).toBe(true);
    }
    for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "bogus"]) {
      expect(canOpenIssue(status)).toBe(false);
    }
  });

  it("POD only on the customer-bound leg", () => {
    expect(canUploadPod("ARRIVED_AT_CUSTOMER")).toBe(true);
    expect(canUploadPod("HEADING_TO_CUSTOMER")).toBe(true);
    for (const status of ["HEADING_TO_SHOP", "ARRIVED_AT_SHOP", "PICKED_UP", "DELIVERED", "ACCEPTED"]) {
      expect(canUploadPod(status)).toBe(false);
    }
  });
});
