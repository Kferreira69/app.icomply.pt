import { Controller, Get, Post, Headers, Inject, Optional } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '../generated/prisma/client';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../common/redis/redis.module';
import { APP_VERSION } from '../version';
import { DEFAULT_LANG, requestedLanguage } from '../common/i18n/language';
import { releasesIn } from '../release-notes';

/** The mail server is asked at most once a minute: this route is public, and each question is an SMTP handshake. */
export const MAIL_CHECK_TTL_MS = 60_000;
type MailCheck = { ok: boolean; mode: string; error?: string };

@ApiTags('Health')
@Controller('health')
export class HealthController {
  private mailCheck: { at: number; value: Promise<MailCheck> } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis: Redis | null,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check — database, Redis and SMTP/SendGrid status' })
  async check() {
    const [dbResult, redisResult, mailResult] = await Promise.allSettled([
      this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      this.redis
        ? this.redis.ping().then(r => r === 'PONG').catch(() => false)
        : Promise.resolve(false),
      this.cachedMailCheck(),
    ]);

    const db    = dbResult.status    === 'fulfilled' && dbResult.value    === true;
    const cache = redisResult.status === 'fulfilled' && redisResult.value === true;
    const mailStatus = mailResult.status === 'fulfilled' ? mailResult.value : { ok: false, mode: 'error' };

    return {
      status: db ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version: APP_VERSION,
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: db    ? 'up' : 'down',
        redis:    cache ? 'up' : 'down',
        mail: {
          status: mailStatus.ok ? 'up' : (mailStatus.mode === 'stub' ? 'not_configured' : 'down'),
          mode: mailStatus.mode,
        },
      },
    };
  }

  private cachedMailCheck(): Promise<MailCheck> {
    const now = Date.now();
    if (!this.mailCheck || now - this.mailCheck.at > MAIL_CHECK_TTL_MS) {
      this.mailCheck = { at: now, value: this.mail.testConnection().catch(() => ({ ok: false, mode: 'error' })) };
    }
    return this.mailCheck.value;
  }

  @Public()
  @Get('releases')
  @ApiOperation({ summary: 'What each version brought, newest first, in the language of Accept-Language (pt, en, es, fr)' })
  getReleases(@Headers('accept-language') acceptLanguage?: string) {
    return releasesIn(requestedLanguage(acceptLanguage) ?? DEFAULT_LANG);
  }

  @Public()
  @Get('version')
  @ApiOperation({ summary: 'Application version info' })
  getVersion() {
    return {
      version: APP_VERSION,
      name: 'iComply OS',
      buildDate: process.env.BUILD_DATE || new Date().toISOString().split('T')[0],
      environment: process.env.NODE_ENV || 'development',
    };
  }

  @Post('test-email')
  @ApiBearerAuth('JWT')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Send a test email to the current admin user' })
  async sendTestEmail(@CurrentUser('email') recipient: string) {
    const result = await this.mail.sendTestEmail(recipient);
    return {
      ...result,
      recipient,
      message: result.ok
        ? `Email de teste enviado para ${recipient} via ${result.mode.toUpperCase()}`
        : `Falha ao enviar: ${result.error}`,
    };
  }
}
