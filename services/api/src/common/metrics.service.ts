import { Injectable } from "@nestjs/common";
import { Db } from "../db/db.service";

/** In-memory HTTP counters + DB gauges, rendered in Prometheus text format. */
@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, number>();
  private readonly errors = new Map<string, number>();
  public totalRequests = 0;
  public totalErrors = 0;

  constructor(private readonly db: Db) {}

  record(method: string, route: string, status: number) {
    this.totalRequests += 1;
    const key = `${method} ${route}`;
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
    if (status >= 500) {
      this.totalErrors += 1;
      const errorKey = `${method} ${route} ${status}`;
      this.errors.set(errorKey, (this.errors.get(errorKey) ?? 0) + 1);
    }
  }

  async render(): Promise<string> {
    const lines: string[] = [
      "# HELP nego_http_requests_total HTTP requests handled by this process",
      "# TYPE nego_http_requests_total counter",
    ];
    for (const [key, count] of [...this.requests.entries()].sort()) {
      lines.push(`nego_http_requests_total{route="${key.replaceAll('"', "'")}"} ${count}`);
    }
    lines.push("# HELP nego_http_errors_total HTTP 5xx responses", "# TYPE nego_http_errors_total counter");
    for (const [key, count] of [...this.errors.entries()].sort()) {
      lines.push(`nego_http_errors_total{route="${key.replaceAll('"', "'")}"} ${count}`);
    }
    const gauges = await this.db.query<{ status: string; count: string }>(
      "SELECT status, count(*)::text AS count FROM orders GROUP BY status ORDER BY status",
    );
    lines.push("# HELP nego_orders_by_status Current orders per status", "# TYPE nego_orders_by_status gauge");
    for (const row of gauges) {
      lines.push(`nego_orders_by_status{status="${row.status}"} ${row.count}`);
    }
    const riders = await this.db.one<{ online: string }>(
      "SELECT count(*)::text AS online FROM rider_profiles WHERE is_online",
    );
    lines.push("# HELP nego_riders_online Riders currently online", "# TYPE nego_riders_online gauge");
    lines.push(`nego_riders_online ${riders?.online ?? 0}`);
    lines.push(`nego_process_uptime_seconds ${Math.floor(process.uptime())}`);
    return `${lines.join("\n")}\n`;
  }
}
