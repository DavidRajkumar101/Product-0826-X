import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AppConfig } from "../config/app-config";
import { AppError } from "./errors";

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly config: AppConfig) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppError) {
      response.status(exception.status).json({
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details ? { details: exception.details } : {}),
        },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message =
        typeof payload === "string"
          ? payload
          : ((payload as { message?: string | string[] }).message ?? exception.message);
      response.status(status).json({
        error: {
          code: status === HttpStatus.NOT_FOUND ? "not_found" : "request_invalid",
          message: Array.isArray(message) ? message.join("; ") : message,
        },
      });
      return;
    }

    const error = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(error.message, error.stack);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: { code: "internal_error", message: "Unexpected server error" },
    });
    // Optional alerting: ALERT_WEBHOOK_URL receives a JSON ping per 5xx.
    if (this.config.alertWebhookUrl) {
      const request = host.switchToHttp().getRequest<Request>();
      void fetch(this.config.alertWebhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          service: "nego-api",
          severity: "error",
          message: error.message,
          method: request.method,
          path: request.path,
          time: new Date().toISOString(),
        }),
      }).catch(() => undefined);
    }
  }
}
