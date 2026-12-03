import { IsEmail, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PURPOSES, Purpose } from '../privacy-notice';

export class VerifyIndividualDto {
  @IsString()
  fullName: string;

  @IsString()
  country: string;

  @IsOptional()
  @IsString()
  documentNumber?: string;

  @IsOptional()
  @IsString()
  documentType?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsIn([...PURPOSES])
  purpose?: Purpose;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  purposeReference?: string;
}
