export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest(code: string, message: string, details?: Record<string, unknown>) {
    return new AppError(code, message, 400, details);
  }
  static unauthorized(code: string, message: string) {
    return new AppError(code, message, 401);
  }
  static forbidden(code: string, message: string) {
    return new AppError(code, message, 403);
  }
  static notFound(code: string, message: string) {
    return new AppError(code, message, 404);
  }
  static conflict(code: string, message: string, details?: Record<string, unknown>) {
    return new AppError(code, message, 409, details);
  }
  static tooManyRequests(code: string, message: string) {
    return new AppError(code, message, 429);
  }
  static unprocessable(code: string, message: string, details?: Record<string, unknown>) {
    return new AppError(code, message, 422, details);
  }
  static internal(code: string, message: string) {
    return new AppError(code, message, 500);
  }
}
