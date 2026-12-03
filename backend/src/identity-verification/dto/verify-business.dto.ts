import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PURPOSES, Purpose } from '../privacy-notice';

export class VerifyBusinessDto {
  @IsString()
  legalName: string;

  @IsString()
  country: string;

  @IsOptional()
  @IsString()
  vatNumber?: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsIn([...PURPOSES])
  purpose?: Purpose;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  purposeReference?: string;
}
