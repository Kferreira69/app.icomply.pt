import { IsUUID, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StartTimerDto {
  @ApiProperty({ description: 'ID of the task to track time for' })
  @IsUUID()
  taskId: string;

  @ApiPropertyOptional({ description: 'Optional description of work being done' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
