import { NotFoundException } from '@nestjs/common';
import { mayReadMetrics, onServer } from './docs-and-metrics';
import { MetricsController } from '../../metrics/metrics.controller';

describe('metrics and API documentation', () => {
  it.each(['production', 'staging'])('count %s as a server', (env) => expect(onServer(env)).toBe(true));
  it.each(['development', 'test', undefined])('leave %s open', (env) => expect(onServer(env)).toBe(false));

  it('does not serve metrics on a server without a token', () => {
    expect(mayReadMetrics(undefined, { NODE_ENV: 'production' })).toBe(false);
    expect(mayReadMetrics('Bearer ', { NODE_ENV: 'production', METRICS_TOKEN: '' })).toBe(false);
  });

  it('serves them only to the exact token', () => {
    const env = { NODE_ENV: 'staging', METRICS_TOKEN: 'abc' };
    expect(mayReadMetrics('Bearer abc', env)).toBe(true);
    for (const wrong of [undefined, 'abc', 'Bearer abd', 'Bearer abcd']) expect(mayReadMetrics(wrong, env)).toBe(false);
  });

  it('answers as an address that does not exist', async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(new MetricsController().getMetrics({ headers: {} } as any, {} as any)).rejects.toThrow(NotFoundException);
    } finally {
      process.env.NODE_ENV = before;
    }
  });
});
