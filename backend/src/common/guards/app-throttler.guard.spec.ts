import { AppThrottlerGuard } from './app-throttler.guard';
import { ThrottlerStorageRedisService } from '../redis/throttler-storage-redis.service';

describe('rate limit counters', () => {
  it('are noted on the request under their name', () => {
    const guard = new AppThrottlerGuard({ throttlers: [] }, {} as any, {} as any);
    const req: any = {};
    const context: any = {
      switchToHttp: () => ({ getRequest: () => req }),
      getClass: () => class AuthController {},
      getHandler: () => function login() {},
    };
    const short = (guard as any).generateKey(context, '1.2.3.4', 'short');
    const long = (guard as any).generateKey(context, '1.2.3.4', 'long');
    expect(short).not.toEqual(long);
    expect(req.rateLimitKeys).toEqual({ short, long });
  });

  it('give one hit back only to a counter that still exists', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(0) };
    await new ThrottlerStorageRedisService(redis as any).giveBack('abc', 'short');
    const [script, keys, key] = redis.eval.mock.calls[0];
    expect(script).toContain("redis.call('exists', KEYS[1]) == 1");
    expect([keys, key]).toEqual([1, 'throttler:short:abc']);
  });
});
