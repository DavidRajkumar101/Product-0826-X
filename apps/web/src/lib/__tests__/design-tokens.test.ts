import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

function block(theme: "dark" | "light"): string {
  const match = css.match(new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]+)\\}`));
  if (!match) throw new Error(`Missing ${theme} token block`);
  return match[1];
}

function hex(theme: "dark" | "light", token: string): string {
  const match = block(theme).match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`Missing ${token} in ${theme} theme`);
  return match[1];
}

function luminance(color: string): number {
  const channels = color.slice(1).match(/.{2}/g)!.map((part) => parseInt(part, 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a: string, b: string): number {
  const high = Math.max(luminance(a), luminance(b));
  const low = Math.min(luminance(a), luminance(b));
  return (high + 0.05) / (low + 0.05);
}

describe("theme token contrast", () => {
  it.each([
    ["dark", "--muted", "--surface-rare"],
    ["dark", "--brand-text", "--surface"],
    ["light", "--brand-text", "--bg"],
    ["light", "--muted", "--surface-rare"],
  ] as const)("%s text %s on %s meets 4.5:1", (theme, foreground, background) => {
    expect(contrast(hex(theme, foreground), hex(theme, background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["dark", "light"] as const)("%s solid brand controls meet 4.5:1 against white", (theme) => {
    expect(contrast(hex(theme, "--brand"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});
