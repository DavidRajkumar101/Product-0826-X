import { Controller, Get, Module } from "@nestjs/common";
import { Public } from "../../common/auth";
import { Db } from "../../db/db.service";

@Controller()
export class HealthController {
  constructor(private readonly db: Db) {}

  @Public()
  @Get("health")
  async health() {
    const started = Date.now();
    let database = "up";
    try {
      await this.db.query("SELECT 1");
    } catch {
      database = "down";
    }
    return {
      ok: database === "up",
      service: "nego-api",
      version: "0.1.0",
      database,
      latencyMs: Date.now() - started,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
