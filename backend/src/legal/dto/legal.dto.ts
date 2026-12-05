import { Transform } from 'class-transformer';
import {
  Equals, IsBoolean, IsDateString, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength,
} from 'class-validator';

export const NOTICE_KINDS = ['SUBPROCESSOR', 'DPA', 'PRIVACY', 'OTHER'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const VERSION = /^\d{1,2}\.\d{1,3}$/;

export class AcceptDpaDto {
  @Matches(VERSION) version!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) signerName!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) signerRole!: string;
  @Equals(true) confirm!: boolean;
}

export class PublishDpaDto {
  @Matches(VERSION) version!: string;
  // multipart: arrives as text. Read it from the request body: the implicit conversion has already turned "false" into true
  @IsOptional() @Transform(({ obj, key }) => (obj[key] === undefined ? undefined : obj[key] === true || obj[key] === 'true')) @IsBoolean() requiresAcceptance?: boolean;
}

export class RecordSignedDpaDto {
  @IsUUID() organizationId!: string;
  @Matches(VERSION) version!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) signerName!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) signerRole!: string;
  @IsDateString() signedAt!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(300) reference!: string;
}

export class PublishNoticeDto {
  @IsIn(NOTICE_KINDS) kind!: NoticeKind;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(160) titlePt!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(5000) bodyPt!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) titleEn?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000) bodyEn?: string;
  @IsDateString() effectiveAt!: string;
}

export class ObjectNoticeDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(2000) reason!: string;
}
