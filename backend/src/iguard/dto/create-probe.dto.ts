import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { NoNul } from './agent-input';

/** A network probe: a name and the subnet it scans (IPv4 CIDR, e.g. 192.168.1.0/24). */
export class CreateProbeDto {
  @ApiProperty({ example: 'Escritório Lisboa', maxLength: 120 })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @NoNul()
  name: string;

  @ApiProperty({ example: '192.168.1.0/24' })
  @IsString()
  @MaxLength(43)
  @Matches(/^(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}$|^[0-9a-fA-F:]+\/\d{1,3}$/)
  subnetCIDR: string;
}
