import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, Equals, IsArray, IsDateString, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID,
  MaxLength, ValidateNested,
} from 'class-validator';
import { KINDS, MAX_RECIPIENTS } from '../signatures.rules';
import type { Kind } from '../signatures.rules';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ExternalPersonDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @Transform(trim) @IsEmail() @MaxLength(200) email!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) jobTitle?: string;
}

export class PeopleDto {
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_RECIPIENTS) @IsUUID('all', { each: true }) userIds?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(MAX_RECIPIENTS) @ValidateNested({ each: true }) @Type(() => ExternalPersonDto)
  external?: ExternalPersonDto[];
}

export class CreateSignatureRequestDto extends PeopleDto {
  @IsUUID() policyId!: string;
  @IsIn(KINDS) kind!: Kind;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) statement?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) controlCodes?: string[];
  @IsOptional() @IsDateString() dueDate?: string;
}

export class SignDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) jobTitle!: string;
  @Equals(true) confirm!: boolean;
}

// The token of a personal link travels in the body (never in the address), and is redacted in the request log.
export class LinkDto {
  @IsString() @IsNotEmpty() @MaxLength(100) token!: string;
}

export class LinkSignDto extends LinkDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) jobTitle!: string;
  @Equals(true) confirm!: boolean;
}

export class LinkAttachmentDto extends LinkDto {
  @IsUUID() attachmentId!: string;
}
