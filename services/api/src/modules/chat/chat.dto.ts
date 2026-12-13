import { Transform, Type, type TransformFnParams } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from "class-validator";
import { MAX_VOICE_DURATION_MS } from "./audio";

function strictNumber({ value }: TransformFnParams): unknown {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) {
    return Number(value);
  }
  return value;
}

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

export class SendLocationMessageDto {
  @Transform(strictNumber) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-90) @Max(90) lat!: number;
  @Transform(strictNumber) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsString() @Length(0, 200) label?: string;
  @IsIn(["GPS", "GOOGLE_MAPS", "MANUAL"]) source!: "GPS" | "GOOGLE_MAPS" | "MANUAL";
  @IsOptional() @Transform(strictNumber) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(10000) accuracyM?: number;
}

export class SendVoiceMessageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_VOICE_DURATION_MS)
  durationMs!: number;
}
