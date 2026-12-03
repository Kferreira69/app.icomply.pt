import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PURPOSES, Purpose } from '../privacy-notice';

export class ScreenSanctionsDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsIn([...PURPOSES])
  purpose?: Purpose;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  purposeReference?: string;
}
