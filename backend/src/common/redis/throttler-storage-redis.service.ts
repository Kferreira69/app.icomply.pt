import { Inject, Injectable } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.module';

// Redis-backed ThrottlerStorage so rate limits (and block state) are shared
// across backend instances/containers, instead of each instance tracking
// hits in its own process memory (the default @nestjs/throttler behavior).
//
// @nestjs/throttler v6 added block-duration support: once a key exceeds its
// limit, it's marked blocked for `blockDuration` regardless of further hits,
// instead of just rolling off after `ttl`. We track that as a separate Redis
// key with its own TTL rather than an in-process timer, which is actually
// more correct than the library's own in-memory reference implementation
// once you have more than one backend instance.
@Injectable()
export class ThrottlerStorageRedisService implements ThrottlerStorage {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** Takes one hit back from a counter that is still running; never creates or revives one. */
  async giveBack(key: string, throttlerName: string): Promise<void> {
    await this.redis.eval(
      "if redis.call('exists', KEYS[1]) == 1 then return redis.call('decr', KEYS[1]) end return 0",
      1,
      `throttler:${throttlerName}:${key}`,
    );
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitKey = `throttler:${throttlerName}:${key}`;
    const blockKey = `${hitKey}:blocked`;

    const blockPttl = await this.redis.pttl(blockKey);
    if (blockPttl > 0) {
      const totalHits = Number(await this.redis.get(hitKey)) || 0;
      const hitPttl = await this.redis.pttl(hitKey);
      return {
        totalHits,
        timeToExpire: Math.ceil((hitPttl > 0 ? hitPttl : ttl) / 1000),
        isBlocked: true,
        timeToBlockExpire: Math.ceil(blockPttl / 1000),
      };
    }

    const totalHits = await this.redis.incr(hitKey);
    let hitPttl = await this.redis.pttl(hitKey);
    // A counter without an expiry (the process stopped between the two commands) would count for ever,
    // and the address would stay blocked: whoever finds it without one gives it its window.
    if (hitPttl < 0) {
      await this.redis.pexpire(hitKey, ttl);
      hitPttl = ttl;
    }
    const timeToExpire = Math.ceil(hitPttl / 1000);

    let isBlocked = false;
    let timeToBlockExpire = 0;
    if (totalHits > limit) {
      isBlocked = true;
      const effectiveBlockDuration = blockDuration > 0 ? blockDuration : ttl;
      await this.redis.set(blockKey, '1', 'PX', effectiveBlockDuration);
      timeToBlockExpire = Math.ceil(effectiveBlockDuration / 1000);
    }

    return { totalHits, timeToExpire, isBlocked, timeToBlockExpire };
  }
}
