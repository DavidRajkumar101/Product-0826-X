import { describe, expect, it } from "vitest";
import { boundingBox, haversineMeters, isWithinRadius } from "../src/index";

// Chennai reference points
const T_NAGAR = { lat: 13.0418, lng: 80.2341 };
const ANNA_NAGAR = { lat: 13.085, lng: 80.2101 };
const ADYAR = { lat: 13.0067, lng: 80.2571 };

describe("geo", () => {
  it("measures known distances within a small tolerance", () => {
    // T. Nagar -> Anna Nagar is roughly 5.2 km
    const distance = haversineMeters(T_NAGAR, ANNA_NAGAR);
    expect(distance).toBeGreaterThan(4800);
    expect(distance).toBeLessThan(5600);
  });

  it("is zero for the same point and symmetric", () => {
    expect(haversineMeters(T_NAGAR, T_NAGAR)).toBeCloseTo(0, 6);
    expect(haversineMeters(T_NAGAR, ADYAR)).toBeCloseTo(haversineMeters(ADYAR, T_NAGAR), 6);
  });

  it("enforces the 1 km discovery radius", () => {
    const near = { lat: T_NAGAR.lat + 0.004, lng: T_NAGAR.lng }; // ~445 m
    expect(isWithinRadius(T_NAGAR, near, 1000)).toBe(true);
    expect(isWithinRadius(T_NAGAR, ANNA_NAGAR, 1000)).toBe(false);
  });

  it("produces a bounding box that contains the radius", () => {
    const box = boundingBox(T_NAGAR, 1000);
    expect(box.minLat).toBeLessThan(T_NAGAR.lat);
    expect(box.maxLat).toBeGreaterThan(T_NAGAR.lat);
    expect(box.minLng).toBeLessThan(T_NAGAR.lng);
    expect(box.maxLng).toBeGreaterThan(T_NAGAR.lng);
  });

  it("rejects invalid coordinates and radii", () => {
    expect(() => haversineMeters({ lat: 91, lng: 0 }, T_NAGAR)).toThrow(/latitude/);
    expect(() => haversineMeters(T_NAGAR, { lat: 0, lng: 181 })).toThrow(/longitude/);
    expect(() => boundingBox(T_NAGAR, 0)).toThrow(/radius/);
  });
});
