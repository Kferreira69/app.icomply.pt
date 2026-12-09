import { ThrottlerStorageRedisService } from './throttler-storage-redis.service';

function fakeRedis() {
  const store = new Map<string, { value: number | string; pttl: number }>();
  return {
    store,
    pttl: jest.fn(async (k: string) => (store.has(k) ? store.get(k)!.pttl : -2)),
    get: jest.fn(async (k: string) => store.get(k)?.value ?? null),
    incr: jest.fn(async (k: string) => {
      const row = store.get(k) ?? { value: 0, pttl: -1 };
      row.value = Number(row.value) + 1;
      store.set(k, row);
      return row.value;
    }),
    pexpire: jest.fn(async (k: string, ms: number) => { store.get(k)!.pttl = ms; return 1; }),
    set: jest.fn(async (k: string, v: string, _px: string, ms: number) => { store.set(k, { value: v, pttl: ms }); return 'OK'; }),
  };
}

describe('ThrottlerStorageRedisService', () => {
  it('gives the first hit its window', async () => {
    const redis = fakeRedis();
    const storage = new ThrottlerStorageRedisService(redis as any);
    const record = await storage.increment('ip', 60_000, 5, 0, 'short');
    expect(record).toMatchObject({ totalHits: 1, isBlocked: false, timeToExpire: 60 });
    expect(redis.pexpire).toHaveBeenCalledWith('throttler:short:ip', 60_000);
  });

  it('gives a window to a counter that was left without one, so that the address is not blocked for ever', async () => {
    const redis = fakeRedis();
    redis.store.set('throttler:short:ip', { value: 40, pttl: -1 });
    const storage = new ThrottlerStorageRedisService(redis as any);
    await storage.increment('ip', 60_000, 5, 0, 'short');
    expect(redis.store.get('throttler:short:ip')!.pttl).toBe(60_000);
  });

  it('blocks above the limit', async () => {
    const redis = fakeRedis();
    const storage = new ThrottlerStorageRedisService(redis as any);
    let record;
    for (let i = 0; i < 4; i++) record = await storage.increment('ip', 60_000, 3, 0, 'short');
    expect(record).toMatchObject({ totalHits: 4, isBlocked: true });
  });
});
