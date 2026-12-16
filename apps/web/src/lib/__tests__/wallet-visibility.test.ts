import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const files = ["pages/Auth.tsx", "pages/Cart.tsx", "components/CartSheetContent.tsx"] as const;

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), "src", path), "utf8");
}

describe("wallet is hidden without deleting backend data", () => {
  it.each(files)("%s has no wallet UI, state, API calls or checkout wallet field", (path) => {
    const text = source(path);
    expect(text).not.toMatch(/WalletPanel|\/wallet|useWallet|walletPaise/);
  });

  it("does not render the account wallet panel", () => {
    expect(source("pages/Auth.tsx")).not.toContain("WalletPanel");
  });
});
