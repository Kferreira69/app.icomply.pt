import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AgendaItemDto {
  @ApiProperty()
  @IsString()
  text: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  discussed?: boolean;
}

export class InviteeDto {
  @ApiPropertyOptional({ description: 'Existing invitation, so that its attendance is kept' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({ description: 'Management body member' })
  @IsOptional()
  @IsString()
  memberId?: string;

  @ApiProperty()
  @IsString()
  name: string;
}
