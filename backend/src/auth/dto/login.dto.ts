import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'admin@icomply.pt' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Str0ng!Pass' })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiPropertyOptional({ description: 'Code of the authenticator app (or a recovery code), for accounts with 2FA' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  totpCode?: string;

  @ApiPropertyOptional({ description: '"Remember me": the session lasts 30 days' })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
