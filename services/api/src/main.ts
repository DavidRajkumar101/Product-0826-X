import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { MetricsService } from "./common/metrics.service";
import { AppConfig } from "./config/app-config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: false, rawBody: true });
  const config = app.get(AppConfig);

  // API responses are all live data. Express' default ETag made browsers send
  // If-None-Match and receive 304s with no body, which is useless for fetch()
  // clients and left the web app with empty lists.
  const express = app.getHttpAdapter().getInstance() as {
    set: (setting: string, value: unknown) => void;
  };
  express.set("etag", false);
  app.use((_req: unknown, res: { setHeader: (key: string, value: string) => void }, next: () => void) => {
    res.setHeader("cache-control", "no-store");
    next();
  });

  // Request counters for /metrics. Route is the raw path; the global prefix is
  // stripped here so labels stay stable across deployments.
  app.use((req: { method: string; path: string }, res: { on: (event: string, cb: () => void) => void }, next: () => void) => {
    res.on("finish", () => {
      try {
        const metrics = app.get(MetricsService);
        const route = req.path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id");
        metrics.record(req.method, route, (res as unknown as { statusCode: number }).statusCode);
      } catch {
        // metrics must never break a request
      }
    });
    next();
  });

  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: true, credentials: true });
  app.enableShutdownHooks();

  await app.listen(config.port, "0.0.0.0");
  new Logger("Bootstrap").log(
    `nego API listening on http://localhost:${config.port}/api/v1 (${config.nodeEnv})`,
  );
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Failed to start nego API", error);
  process.exit(1);
});
