import { describe, expect, it } from "vitest";
import { MediaService } from "../src/modules/media/media.service";
import { AppConfig } from "../src/config/app-config";
import { Db } from "../src/db/db.service";

function configWith(env: Record<string, string>): AppConfig {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  const config = new AppConfig();
  for (const key of Object.keys(env)) delete process.env[key];
  for (const [key, value] of Object.entries(saved)) process.env[key] = value;
  return config;
}

const fakeDb = {} as Db;

describe("MediaService driver selection", () => {
  it("defaults to the db fallback when MEDIA_DRIVER is unset", () => {
    const service = new MediaService(fakeDb, configWith({}));
    expect(service.driver).toBe("db");
    expect(service.publicUrl("pod/x")).toBeNull();
  });

  it("falls back to db when r2 is requested but credentials are incomplete", () => {
    const service = new MediaService(
      fakeDb,
      configWith({ MEDIA_DRIVER: "r2", R2_ACCOUNT_ID: "acct", R2_BUCKET: "b" }),
    );
    expect(service.driver).toBe("db");
  });

  it("uses r2 and builds CDN urls when fully configured", () => {
    const service = new MediaService(
      fakeDb,
      configWith({
        MEDIA_DRIVER: "r2",
        R2_ACCOUNT_ID: "acct",
        R2_ACCESS_KEY_ID: "key",
        R2_SECRET_ACCESS_KEY: "secret",
        R2_BUCKET: "nego-media",
        R2_PUBLIC_BASE_URL: "https://media.example.com/",
      }),
    );
    expect(service.driver).toBe("r2");
    expect(service.publicUrl("pod/abc")).toBe("https://media.example.com/pod/abc");
  });
});
