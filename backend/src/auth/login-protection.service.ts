import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../common/redis/redis.module';

/** `max` attempts without success inside `window` seconds, then a pause of `pause` seconds. Never permanent. */
export const ATTEMPT_LIMITS = {
  password: { max: 10, window: 600, pause: 300 },
  factor: { max: 5, window: 600, pause: 300 },
  confirm: { max: 5, window: 600, pause: 300 },
} as const;

export type AttemptKind = keyof typeof ATTEMPT_LIMITS;

const digest = (value: string) => createHash('sha256').update(value).digest('base64url').slice(0, 24);

/**
 * Counts attempts per account in Redis. When Redis does not answer, nobody is locked out: the request limits per
 * address still apply.
 */
@Injectable()
export class LoginProtectionService {
  private readonly logger = new Logger(LoginProtectionService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** The password attempts of one address on one account, so that nobody can lock somebody else out. */
  async passwordKey(email: string, ip?: string): Promise<string> {
    const account = digest(email.trim().toLowerCase());
    const generation = await this.safely(() => this.redis.get(`attempt:generation:${account}`), null);
    return `${account}:${generation ?? 0}:${ip ?? ''}`;
  }

  /** After a new password is chosen, the pauses of the old one are forgotten. */
  async forgetPasswordAttempts(email: string): Promise<void> {
    const key = `attempt:generation:${digest(email.trim().toLowerCase())}`;
    await this.safely(async () => {
      await this.redis.incr(key);
      await this.redis.expire(key, 24 * 3600);
    }, undefined);
  }

  /** Counted before the check (parallel requests cannot all slip through); `succeeded` clears the count. */
  async attempt(kind: AttemptKind, key: string): Promise<void> {
    const { max, window, pause } = ATTEMPT_LIMITS[kind];
    const redisKey = `attempt:${kind}:${key}`;
    const secondsLeft = await this.safely(async () => {
      const count = await this.redis.incr(redisKey);
      if (count === 1) await this.redis.expire(redisKey, window);
      // The pause starts at the last allowed attempt; trying again during it does not make it longer.
      if (count === max) await this.redis.expire(redisKey, pause);
      if (count <= max) return 0;
      const ttl = await this.redis.ttl(redisKey);
      if (ttl < 0) await this.redis.expire(redisKey, pause);
      return ttl > 0 ? ttl : pause;
    }, 0);
    if (secondsLeft > 0) {
      const minutes = Math.ceil(secondsLeft / 60);
      throw new HttpException(`Demasiadas tentativas. Aguarde ${minutes} min e tente de novo.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async succeeded(kind: AttemptKind, key: string): Promise<void> {
    await this.safely(() => this.redis.del(`attempt:${kind}:${key}`), 0);
  }

  private async safely<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
    try {
      return await work();
    } catch (error: any) {
      this.logger.warn(`Attempt control unavailable: ${error?.message}`);
      return otherwise;
    }
  }
}
