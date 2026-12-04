import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateBy,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AsSent, NoNul } from './agent-input';

const MAX_OPEN_PORTS = 4096;
const MAX_RAW_DATA_CHARS = 16_384;
const MAX_INT = 2_147_483_647; // the columns are 32-bit integers

/** Kept as JSON: bounded in size, and PostgreSQL refuses the NUL character in it too. */
const StorableJson = () =>
  ValidateBy({
    name: 'storableJson',
    validator: {
      validate: (value: unknown) => {
        try {
          let nul = false;
          const json = JSON.stringify(value, (key, item) => {
            nul ||= key.includes('\u0000') || (typeof item === 'string' && item.includes('\u0000'));
            return item;
          });
          return !nul && json.length <= MAX_RAW_DATA_CHARS;
        } catch {
          return false; // nested too deep to be written
        }
      },
      defaultMessage: () => '$property is too large or contains a NUL character',
    },
  });

/**
 * The agent writes these names in snake_case: AgentReportInterceptor renames them before this validation.
 */
export class DeviceReportDto {
  @ApiPropertyOptional({ example: '1.0.0', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  agentVersion?: string | null;

  @ApiPropertyOptional({ example: '14.4.1', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  osVersion?: string | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  diskEncryption?: boolean | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  screenLock?: boolean | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  antivirusEnabled?: boolean | null;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  osUpToDate?: boolean | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  passwordManager?: boolean | null;

  @ApiPropertyOptional({ example: 5, description: 'Screen lock timeout in minutes, 0 if unknown' })
  @IsOptional()
  @AsSent()
  @IsInt()
  @Min(0)
  @Max(MAX_INT)
  screenLockTimeout?: number | null;

  // Server-specific fields
  @ApiPropertyOptional({ example: true, description: 'SSH root login is disabled' })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  sshRootLoginDisabled?: boolean | null;

  @ApiPropertyOptional({ example: true, description: 'Firewall (UFW/iptables/Windows Firewall) is active' })
  @IsOptional()
  @AsSent()
  @IsBoolean()
  firewallActive?: boolean | null;

  @ApiPropertyOptional({ example: 3, description: 'Number of pending security patches, -1 if they could not be counted' })
  @IsOptional()
  @AsSent()
  @IsInt()
  @Min(-1)
  @Max(MAX_INT)
  pendingPatches?: number | null;

  @ApiPropertyOptional({ example: ['22/tcp', '443/tcp'], type: [String], description: 'Open listening ports' })
  @IsOptional()
  @AsSent()
  @IsArray()
  @ArrayMaxSize(MAX_OPEN_PORTS)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  @NoNul({ each: true })
  openPorts?: string[] | null;

  @ApiPropertyOptional({ description: 'Raw agent data, up to 16 KB of JSON' })
  @IsOptional()
  @AsSent()
  @IsObject()
  @StorableJson()
  rawData?: Record<string, any> | null;
}
