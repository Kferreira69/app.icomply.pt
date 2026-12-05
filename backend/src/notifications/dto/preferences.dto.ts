import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNotEmpty,
  IsString, Matches, MaxLength, ValidateNested,
} from 'class-validator';

export const FREQUENCIES = ['immediately', 'daily', 'weekly'] as const;
export const DIGEST_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;

export class NotificationPreferenceItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  type: string;

  @IsBoolean()
  inApp: boolean;

  @IsBoolean()
  email: boolean;
}

export class UpdatePreferencesDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences: NotificationPreferenceItemDto[];
}

/** Email channel, frequency and digest schedule of the notifications screen. */
export class NotificationSettingsDto {
  @IsBoolean()
  emailEnabled: boolean;

  @IsIn(FREQUENCIES)
  frequency: (typeof FREQUENCIES)[number];

  @IsArray()
  @IsIn(DIGEST_DAYS, { each: true })
  days: (typeof DIGEST_DAYS)[number][];

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  time: string;
}
