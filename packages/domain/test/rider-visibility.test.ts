import { describe, expect, it } from "vitest";
import {
  BUSY_DELIVERY_STATUSES,
  LIVE_TRACKING_JOB_STATUSES,
  canSeeRiderLiveLocation,
  isRiderBusyStatus,
} from "../src/state-machines";

describe("rider live-tracking visibility", () => {
  it("exposes live location for every post-acceptance job status", () => {
    for (const status of LIVE_TRACKING_JOB_STATUSES) {
      expect(canSeeRiderLiveLocation(status)).toBe(true);
    }
    expect(LIVE_TRACKING_JOB_STATUSES).toEqual([
      "HEADING_TO_SHOP",
      "ARRIVED_AT_SHOP",
      "PICKED_UP",
      "HEADING_TO_CUSTOMER",
      "ARRIVED_AT_CUSTOMER",
    ]);
  });

  it("hides live location before acceptance and after the job ends", () => {
    for (const status of ["CREATED", "DISPATCHING", "OFFERED", "ACCEPTED", "DELIVERED", "FAILED", "CANCELLED", "REALLOCATION_PENDING", "", "bogus"]) {
      expect(canSeeRiderLiveLocation(status)).toBe(false);
    }
  });
});

describe("rider busy status", () => {
  it("treats accepted and in-progress jobs as busy", () => {
    for (const status of BUSY_DELIVERY_STATUSES) {
      expect(isRiderBusyStatus(status)).toBe(true);
    }
    expect(BUSY_DELIVERY_STATUSES).toContain("ACCEPTED");
  });

  it("treats offered and finished jobs as free", () => {
    for (const status of ["CREATED", "DISPATCHING", "OFFERED", "DELIVERED", "FAILED", "CANCELLED", "REALLOCATION_PENDING", "bogus"]) {
      expect(isRiderBusyStatus(status)).toBe(false);
    }
  });
});
