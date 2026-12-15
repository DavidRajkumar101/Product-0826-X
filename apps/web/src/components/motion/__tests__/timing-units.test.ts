import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), "src", path), "utf8");
}

function delays(path: string): string[] {
  return Array.from(source(path).matchAll(/delay:\s*([^,}\n]+)/g), (match) => match[1].trim());
}

describe("Framer timing units", () => {
  it("reveals delivery-code digits 50 ms apart, not 50 seconds apart", () => {
    expect(delays("components/OrderMap.tsx")).toContain("i * 0.05");
    expect(delays("components/OrderMap.tsx")).not.toContain("i * 50");
  });

  it("staggers offer cards by 40 ms in the bid detail", () => {
    expect(delays("pages/Bids.tsx")).toContain("index * 0.04");
    expect(delays("pages/Bids.tsx")).not.toContain("index * 40");
  });

  it("staggers feedback forms and approved reviews by 40 ms", () => {
    const values = delays("components/OrderFeedback.tsx");
    expect(values.filter((value) => value === "index * 0.04")).toHaveLength(2);
    expect(values).not.toContain("index * 40");
  });
});
