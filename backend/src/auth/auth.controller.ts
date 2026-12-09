import {
  Controller, Post, Get, Body, Patch, UseGuards,
  HttpCode, HttpStatus, Request, Response, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InjectThrottlerStorage, Throttle } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '../common/redis/throttler-storage-redis.service';
import { Response as Res, Request as Req } from 'express';
import { AuthService } from './auth.service';
import { COOKIE_OPTIONS, setSessionCookies } from './session-cookies';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { SecondFactorDto, TotpCodeDto } from './dto/totp-code.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    @InjectThrottlerStorage() private limits: ThrottlerStorageRedisService,
  ) {}

  @Public()
  @Throttle({ short: { limit: 5, ttl: 60000 } })   // 5 attempts / 60s per IP
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login — sets HttpOnly cookie and returns tokens' })
  async login(
    @Body() dto: LoginDto,
    @Request() req: Req,
    @Response({ passthrough: true }) res: Res,
  ) {
    // behind the proxy ('trust proxy'): the raw X-Forwarded-For can be typed by the caller
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const result = await this.authService.login(dto, ip, ua);
    if ('mfaRequired' in result) {
      // The right password with the code still to come is half of one sign-in: it does not use up an attempt.
      // A wrong password or a wrong code never gets here, so guessing is limited as before.
      const key: string | undefined = (req as any).rateLimitKeys?.short;
      if (key) await this.limits.giveBack(key, 'short').catch(() => undefined);
      return result;
    }

    // Set tokens in HttpOnly cookies (SPA can also use the returned tokens)
    setSessionCookies(res, result, dto.rememberMe);

    return result;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout — revokes token and clears cookies' })
  async logout(
    @Request() req: Req,
    @Response({ passthrough: true }) res: Res,
    // The refresh cookie is only sent to /auth/refresh, so the app sends the token here.
    @Body('refreshToken') refreshToken?: string,
  ) {
    // Revoke the token (from cookie or Authorization header)
    const token =
      req.cookies?.access_token ||
      req.headers.authorization?.replace('Bearer ', '');

    if (token || refreshToken) await this.authService.logout(token ?? '', refreshToken);

    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/api/v1/auth/refresh' });

    return { message: 'Logged out successfully' };
  }

  @Public()
  @Throttle({ short: { limit: 10, ttl: 60000 } })  // 10 refreshes / 60s per IP
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(
    @Request() req: Req,
    @Body('refreshToken') bodyToken: string,
    @Response({ passthrough: true }) res: Res,
  ) {
    const token = req.cookies?.refresh_token || bodyToken;
    const result = await this.authService.refreshToken(token);

    res.cookie('access_token', result.accessToken, COOKIE_OPTIONS);

    return result;
  }

  @Public()
  @Throttle({ short: { limit: 3, ttl: 3600000 } }) // 3 attempts / hour per IP
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset email' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password with token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Post('accept-invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept email invitation and set password' })
  async acceptInvite(
    @Body() dto: AcceptInviteDto,
    @Request() req: Req,
    @Response({ passthrough: true }) res: Res,
  ) {
    // behind the proxy ('trust proxy'): the raw X-Forwarded-For can be typed by the caller
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const result = await this.authService.acceptInvite(
      dto.token, dto.password, dto.firstName, dto.lastName, ip, ua,
    );
    if ('mfaRequired' in result) return result;
    setSessionCookies(res, result);
    return result;
  }

  @ApiBearerAuth('JWT')
  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  getProfile(@CurrentUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }

  @ApiBearerAuth('JWT')
  @Throttle({ medium: { limit: 10, ttl: 60_000 } }) // the current password is checked here: not for guessing
  @Patch('change-password')
  @ApiOperation({ summary: 'Change password (authenticated); ends every other session' })
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
    @CurrentUser('rememberMe') rememberMe: boolean,
    @Response({ passthrough: true }) res: Res,
  ) {
    const result = await this.authService.changePassword(userId, dto, rememberMe);
    setSessionCookies(res, result, rememberMe);
    return result;
  }

  // ── 2FA / TOTP ────────────────────────────────────────────────

  @ApiBearerAuth('JWT')
  @Get('2fa/status')
  @ApiOperation({ summary: 'Get 2FA status for current user' })
  get2FAStatus(@CurrentUser('id') userId: string) {
    return this.authService.get2FAStatus(userId);
  }

  @ApiBearerAuth('JWT')
  @Post('2fa/setup')
  @ApiOperation({ summary: 'Generate TOTP secret and QR code (step 1 of setup)' })
  setup2FA(@CurrentUser('id') userId: string) {
    return this.authService.setup2FA(userId);
  }

  @ApiBearerAuth('JWT')
  @Post('2fa/verify')
  @ApiOperation({ summary: 'Verify TOTP token and activate 2FA (step 2 of setup)' })
  verify2FA(
    @CurrentUser('id') userId: string,
    @Body() body: TotpCodeDto,
  ) {
    return this.authService.verify2FA(userId, body.token);
  }

  @ApiBearerAuth('JWT')
  // Per address; the account itself also pauses after repeated wrong codes (login-protection.service).
  @Throttle({ short: { limit: 10, ttl: 300000 } })
  @Post('2fa/disable')
  @ApiOperation({ summary: 'Disable 2FA (code of the authenticator app or a recovery code)' })
  disable2FA(
    @CurrentUser('id') userId: string,
    @Body() body: SecondFactorDto,
  ) {
    return this.authService.disable2FA(userId, body.token);
  }

  @ApiBearerAuth('JWT')
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @Post('2fa/recovery-codes')
  @ApiOperation({ summary: 'Generate new recovery codes (requires valid TOTP token); shown only once' })
  regenerateRecoveryCodes(
    @CurrentUser('id') userId: string,
    @Body() body: TotpCodeDto,
  ) {
    return this.authService.regenerateRecoveryCodes(userId, body.token);
  }

  @ApiBearerAuth('JWT')
  @Throttle({ short: { limit: 5, ttl: 300000 } })  // 5 attempts / 5 min
  @Post('2fa/validate')
  @ApiOperation({ summary: 'Validate TOTP during login (called separately after password auth)' })
  @HttpCode(HttpStatus.OK)
  async validate2FA(
    @CurrentUser('id') userId: string,
    @Body() body: TotpCodeDto,
  ) {
    const valid = await this.authService.validate2FA(userId, body.token);
    // an Error here would answer 500 for a wrong code
    if (!valid) throw new UnauthorizedException('Código 2FA inválido');
    return { valid: true };
  }
}
