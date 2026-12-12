import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export type FeedbackTargetRole = "SHOP" | "CUSTOMER" | "RIDER";
export type FeedbackStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ModerationDecision = "APPROVED" | "REJECTED";

export class UpsertFeedbackDto {
  @IsIn(["SHOP", "CUSTOMER", "RIDER"])
  targetRole!: FeedbackTargetRole;

  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  comment?: string | null;
}

export class AdminFeedbackQueryDto {
  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "REJECTED"])
  status?: FeedbackStatus;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsIn(["SHOP", "CUSTOMER", "RIDER"])
  targetRole?: FeedbackTargetRole;

  /** Matches either target_user_id or target_shop_id, as appropriate. */
  @IsOptional()
  @IsUUID()
  targetId?: string;
}

export class ModerateFeedbackDto {
  @IsIn(["APPROVED", "REJECTED"])
  status!: ModerationDecision;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  note?: string | null;
}
