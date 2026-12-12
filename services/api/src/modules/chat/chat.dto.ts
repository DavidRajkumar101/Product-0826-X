import { Transform, Type } from "class-transformer";
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from "class-validator";
import { MAX_VOICE_DURATION_MS } from "./audio";

export class ListOrderMessagesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  /** Return the page immediately older than this message id. */
  @IsOptional()
  @IsUUID()
  before?: string;
}

export class SendTextMessageDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(1, 1000)
  body!: string;
}

export class SendVoiceMessageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_VOICE_DURATION_MS)
  durationMs!: number;
}
