import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { NoNul } from './agent-input';

/**
 * Private IPv4 network from /22 to /32: what one probe report holds, and nobody else's network.
 * The value goes into the command people paste, so nothing else may pass. The screen has the same rule.
 */
export const SCANNABLE_SUBNET =
  /^(10(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}|172\.(1[6-9]|2\d|3[01])(\.(25[0-5]|2[0-4]\d|1?\d?\d)){2}|192\.168(\.(25[0-5]|2[0-4]\d|1?\d?\d)){2})\/(2[2-9]|3[0-2])$/;

/** A network probe: a name and the subnet it scans. */
export class CreateProbeDto {
  @ApiProperty({ example: 'Escritório Lisboa', maxLength: 120 })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @NoNul()
  name: string;

  @ApiProperty({ example: '192.168.1.0/24', description: 'Private IPv4 network, /22 to /32' })
  @Matches(SCANNABLE_SUBNET, { message: 'subnetCIDR must be a private IPv4 network from /22 to /32' })
  subnetCIDR: string;
}
