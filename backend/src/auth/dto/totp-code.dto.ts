import { IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** The code of the authenticator app. A plain `{ token: string }` type is not checked by the global pipe. */
export class TotpCodeDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @MaxLength(10)
  token: string;
}

/** A code of the authenticator app or a recovery code. */
export class SecondFactorDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @MaxLength(20)
  token: string;
}
