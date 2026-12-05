import { IsString, IsOptional, IsEnum, IsDateString, IsInt, Min, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { MeetingTypeDto } from './create-meeting.dto';
import { AgendaItemDto, InviteeDto } from './meeting-lists.dto';

export enum MeetingStatusDto {
  SCHEDULED = 'SCHEDULED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export class UpdateMeetingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ enum: MeetingTypeDto })
  @IsOptional()
  @IsEnum(MeetingTypeDto)
  type?: MeetingTypeDto;

  @ApiPropertyOptional({ enum: MeetingStatusDto })
  @IsOptional()
  @IsEnum(MeetingStatusDto)
  status?: MeetingStatusDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  videoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  agenda?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  quorumRequired?: number;

  @ApiPropertyOptional({ type: () => [AgendaItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgendaItemDto)
  agendaItems?: AgendaItemDto[];

  @ApiPropertyOptional({ type: () => [InviteeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InviteeDto)
  invitees?: InviteeDto[];
}
