import { IsString, IsOptional, IsObject, IsBoolean, MaxLength, MinLength } from 'class-validator';
import { NoNul } from '../../iguard/dto/agent-input';

export class UpsertIntegrationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @NoNul()
  key: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @NoNul()
  displayName: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  @NoNul()
  category?: string;

  @IsBoolean()
  @IsOptional()
  isConnected?: boolean;

  @IsObject()
  @IsOptional()
  credentials?: Record<string, unknown>;

  @IsObject()
  @IsOptional()
  settings?: Record<string, unknown>;
}

/** The organisation's Truto key. A plain `{ apiKey: string }` type would not be checked by the global pipe. */
export class TrutoKeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  @NoNul()
  apiKey: string;
}
