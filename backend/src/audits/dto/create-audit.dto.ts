import { IsString, IsOptional, IsEnum, IsDateString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditType } from '../../generated/prisma/client';

const emptyToUndefined = ({ value }: { value: any }) =>
  value === '' || value === null ? undefined : value;

export class CreateAuditDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  // Not IsUUID: the demonstration project has a readable id. The service checks it belongs to the organisation.
  @IsString()
  @MaxLength(100)
  projectId?: string;

  @ApiProperty()
  @IsString()
  title: string;

  @ApiPropertyOptional({ enum: AuditType })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(AuditType)
  type?: AuditType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  objectives?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  leadAuditor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  endDate?: string;
}
