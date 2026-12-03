import { collectionOf, licenceAccess, requestAllowed } from './collection';
import { stripeStatus } from './stripe/stripe.config';

const NOW = new Date('2026-12-31T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe('how a licence is charged', () => {
  it('keeps what was chosen, and infers it for licences from before the field', () => {
    expect(collectionOf({ collectionMethod: 'BANK_TRANSFER', stripeSubscriptionId: 'sub_1' })).toBe('BANK_TRANSFER');
    expect(collectionOf({ collectionMethod: null, stripeSubscriptionId: 'sub_1' })).toBe('STRIPE');
    expect(collectionOf({ collectionMethod: null, stripeSubscriptionId: '' })).toBe('BANK_TRANSFER');
  });
});

describe('access when a payment is missing', () => {
  const late = (days: number, status = 'PAST_DUE') => licenceAccess({ status, pastDueSince: daysAgo(days) }, NOW);

  it('is full for 14 days, then read-only, and blocked from day 30', () => {
    expect(late(13)).toMatchObject({ level: 'FULL', reason: 'PAYMENT' });
    expect(late(14)).toMatchObject({ level: 'READ_ONLY', reason: 'PAYMENT' });
    expect(late(29)).toMatchObject({ level: 'READ_ONLY' });
    expect(late(30)).toMatchObject({ level: 'BLOCKED' });
    expect(late(31, 'SUSPENDED')).toMatchObject({ level: 'BLOCKED', reason: 'PAYMENT' });
  });

  it('only warns when someone marked the licence late without a date', () => {
    expect(licenceAccess({ status: 'PAST_DUE', pastDueSince: null }, NOW)).toEqual({ level: 'FULL', reason: 'PAYMENT' });
  });

  it('blocks suspended, cancelled and expired licences, and leaves the others alone', () => {
    for (const status of ['SUSPENDED', 'CANCELLED', 'EXPIRED']) {
      expect(licenceAccess({ status }, NOW)).toMatchObject({ level: 'BLOCKED', reason: 'STATUS' });
    }
    expect(licenceAccess({ status: 'ACTIVE' }, NOW)).toEqual({ level: 'FULL', reason: null });
    expect(licenceAccess({ status: 'TRIAL' }, NOW).level).toBe('FULL');
    expect(licenceAccess(null, NOW).level).toBe('FULL');
  });

  it('always leaves the way to sign in, pay and ask for help', () => {
    for (const url of ['/api/v1/auth/login', '/api/v1/licensing/stripe/portal', '/api/v1/legal/me', '/api/v1/support-tickets']) {
      expect(requestAllowed('BLOCKED', 'POST', url)).toBe(true);
    }
    expect(requestAllowed('BLOCKED', 'GET', '/api/v1/risks')).toBe(false);
    expect(requestAllowed('READ_ONLY', 'GET', '/api/v1/risks')).toBe(true);
    expect(requestAllowed('READ_ONLY', 'POST', '/api/v1/risks')).toBe(false);
    expect(requestAllowed('BLOCKED', 'GET', '/api/v1/authority-reports')).toBe(false);
  });
});

describe('which Stripe keys may charge', () => {
  const status = (env: Record<string, string>) => stripeStatus((k) => env[k]);
  const hook = { STRIPE_WEBHOOK_SECRET: 'whsec_x' };

  it('accepts test keys and needs the webhook secret', () => {
    expect(status({ STRIPE_SECRET_KEY: 'sk_test_x', ...hook })).toMatchObject({ ok: true, mode: 'test' });
    expect(status({ STRIPE_SECRET_KEY: 'sk_test_x' }).ok).toBe(false);
    expect(status({}).ok).toBe(false);
    expect(status({ STRIPE_SECRET_KEY: 'abc', ...hook }).ok).toBe(false);
  });

  it('ignores a live key until real charges are explicitly allowed', () => {
    expect(status({ STRIPE_SECRET_KEY: 'sk_live_x', ...hook }).ok).toBe(false);
    expect(status({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_ALLOW_LIVE: '1', ...hook })).toMatchObject({ ok: true, mode: 'live' });
  });
});
