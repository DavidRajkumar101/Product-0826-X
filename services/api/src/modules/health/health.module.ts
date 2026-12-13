import { Controller, Get, Module, Res } from "@nestjs/common";
import type { Response } from "express";
import { Public, Roles } from "../../common/auth";
import { MetricsService } from "../../common/metrics.service";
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

@Controller()
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Roles("ADMIN")
  @Get("metrics")
  async render(@Res() response: Response) {
    response.status(200);
    response.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    response.end(await this.metrics.render());
  }
}

@Module({ controllers: [HealthController, MetricsController] })
export class HealthModule {}
