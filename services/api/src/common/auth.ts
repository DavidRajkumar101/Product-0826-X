import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import { AppError } from "./errors";

export type Role = "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN";

export interface AuthUser {
  id: string;
  phone: string;
  role: Role;
}

export const IS_PUBLIC_KEY = "nego:isPublic";
export const ROLES_KEY = "nego:roles";

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!request.user) throw AppError.unauthorized("unauthenticated", "Authentication required");
    return request.user;
  },
);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw AppError.unauthorized("missing_token", "Missing bearer token");
    }
    const token = header.slice("Bearer ".length).trim();
    try {
      const payload = await this.jwt.verifyAsync<{
        sub: string;
        phone: string;
        role: Role;
        typ: string;
      }>(token);
      if (payload.typ !== "access") {
        throw AppError.unauthorized("invalid_token", "Not an access token");
      }
      request.user = { id: payload.sub, phone: payload.phone, role: payload.role };
      return true;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw AppError.unauthorized("invalid_token", "Access token is invalid or expired");
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!request.user) throw AppError.unauthorized("unauthenticated", "Authentication required");
    if (!required.includes(request.user.role)) {
      throw AppError.forbidden(
        "role_not_allowed",
        `This action requires role ${required.join(" or ")}`,
      );
    }
    return true;
  }
}
