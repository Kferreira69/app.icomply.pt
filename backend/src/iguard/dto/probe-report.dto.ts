import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIP,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  NotContains,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Devices in one report. A /22 network fits; a larger one is sent in several reports. */
export const MAX_DEVICES_PER_REPORT = 1024;
const MAX_PORTS_PER_DEVICE = 1024;
// The global pipe converts implicitly (an object would arrive as "[object Object]"): validate what was sent
const AsSent = () => Transform(({ obj, key }) => obj[key]);
// PostgreSQL refuses the NUL character in text
const NoNul = () => NotContains('\u0000', { message: '$property must not contain a NUL character' });

export class DiscoveredDeviceDto {
  @ApiProperty({ example: '192.168.1.10' })
  @IsIP()
  ipAddress: string;

  @ApiPropertyOptional({ example: 'sw-01', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  hostname?: string | null;

  @ApiPropertyOptional({ example: 'AA:BB:CC:DD:EE:FF', maxLength: 64 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(64)
  @NoNul()
  macAddress?: string | null;

  @ApiPropertyOptional({ example: 'Cisco', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  vendor?: string | null;

  @ApiPropertyOptional({ example: 'switch', description: 'firewall, switch, router, server, printer, unknown', maxLength: 64 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(64)
  @NoNul()
  deviceCategory?: string | null;

  @ApiPropertyOptional({ example: 'IOS', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  os?: string | null;

  @ApiPropertyOptional({ example: '15.2', maxLength: 255 })
  @IsOptional()
  @AsSent()
  @IsString()
  @MaxLength(255)
  @NoNul()
  firmwareVersion?: string | null;

  @ApiPropertyOptional({ example: [22, 443], type: [Number] })
  @IsOptional()
  @AsSent()
  @IsArray()
  @ArrayMaxSize(MAX_PORTS_PER_DEVICE)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(65535, { each: true })
  openPorts?: number[] | null;
}

export class ProbeReportDto {
  @ApiProperty({ type: [DiscoveredDeviceDto], maxItems: MAX_DEVICES_PER_REPORT })
  @IsArray()
  @ArrayMaxSize(MAX_DEVICES_PER_REPORT)
  @IsObject({ each: true }) // ValidateNested alone lets null and nested lists through
  @ValidateNested({ each: true })
  @Type(() => DiscoveredDeviceDto)
  devices: DiscoveredDeviceDto[];
}
