import { IsString, IsOptional, IsIn, MaxLength } from 'class-validator';
import { NoNul } from './agent-input';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterDeviceDto {
  @ApiProperty({ example: 'MacBook Pro de João' })
  @IsString()
  @MaxLength(255)
  @NoNul()
  deviceName: string;

  @ApiPropertyOptional({ example: 'joao-mbp.local' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @NoNul()
  hostname?: string;

  @ApiProperty({ enum: ['macos', 'windows', 'linux'], example: 'macos' })
  @IsString()
  @IsIn(['macos', 'windows', 'linux'])
  os: string;

  @ApiPropertyOptional({ example: '14.4.1' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @NoNul()
  osVersion?: string;

  @ApiPropertyOptional({ enum: ['arm64', 'amd64'], example: 'arm64' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @NoNul()
  arch?: string;

  @ApiPropertyOptional({ example: '1.0.0' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @NoNul()
  agentVersion?: string;

  @ApiPropertyOptional({ enum: ['ENDPOINT', 'SERVER'], example: 'ENDPOINT' })
  @IsOptional()
  @IsString()
  @IsIn(['ENDPOINT', 'SERVER'])
  deviceType?: string;
}
