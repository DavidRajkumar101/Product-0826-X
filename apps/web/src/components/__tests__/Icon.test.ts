import { describe, expect, it } from "vitest";
import { iconSvg } from "../Icon";

describe("iconSvg", () => {
  it("serializes fragment-based marker icons without Symbol tags", () => {
    const shop = iconSvg("store", 20, "#fff");
    expect(shop.startsWith("<svg")).toBe(true);
    expect(shop.match(/<path /g)).toHaveLength(3);
    expect(shop).not.toContain("Symbol");
    expect(shop).not.toContain("[object Object]");

    const rider = iconSvg("scooter");
    expect(rider.match(/<circle /g)).toHaveLength(2);
    expect(rider).toContain("<path ");
    expect(rider).not.toContain("Symbol");
  });
});
