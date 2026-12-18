import { AiWalletService, EXHAUSTED_MESSAGE } from '../ai-wallet.service';
import { DEFAULT_CONFIG } from '../ai-pricing';

type Credit = { id: string; organizationId: string; remaining: number; amount: number; expiresAt: Date; createdAt: Date; kind: string; stripeSessionId: string | null };

const day = 86_400_000;
const later = () => new Date(Date.now() + 30 * day);
const reply = (inputTokens: number, outputTokens: number) => ({ text: 'ok', usage: { model: 'gpt-4o', inputTokens, outputTokens } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function setup(opts: { enabled?: boolean; demo?: boolean; credits?: Partial<Credit>[]; baseline?: number } = {}) {
  let n = 0;
  const credits: Credit[] = (opts.credits ?? []).map((c) => ({
    id: `c${++n}`, organizationId: 'org1', remaining: 10, amount: 10, expiresAt: later(), createdAt: new Date(n), kind: 'PACK', stripeSessionId: null, ...c,
  }));
  const wallet = { organizationId: 'org1', held: 0, heldAt: null as Date | null, baseline: opts.baseline ?? credits.reduce((s, c) => s + c.remaining, 0), warnedLevel: 0 };
  const live = (where: any) => credits.filter((c) => c.expiresAt > where.expiresAt.gt);
  const db: any = {
    aiBillingSettings: {
      findUnique: async () => ({ ...DEFAULT_CONFIG, enabled: opts.enabled ?? true, multiplier: 1.5, eurPerUsd: 1 }),
    },
    organization: { findUnique: async () => ({ isDemoMode: opts.demo ?? false }) },
    aiWallet: {
      findUnique: async () => ({ ...wallet }),
      update: async ({ data }: any) => Object.assign(wallet, data),
      updateMany: async ({ where, data }: any) => {
        if (!(wallet.warnedLevel < where.warnedLevel.lt)) return { count: 0 };
        Object.assign(wallet, data);
        return { count: 1 };
      },
    },
    aiCredit: {
      aggregate: async ({ where }: any) => ({ _sum: { remaining: live(where).reduce((s, c) => s + c.remaining, 0) } }),
      findFirst: async () => null,
      findMany: async ({ where }: any) => live(where).filter((c) => c.remaining > 0)
        .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime()),
      findUnique: async ({ where }: any) => credits.find((c) => (where.id ? c.id === where.id : c.stripeSessionId === where.stripeSessionId)) ?? null,
      create: async ({ data }: any) => {
        const row = { id: `c${++n}`, createdAt: new Date(n), ...data };
        credits.push(row);
        return row;
      },
      update: async ({ where, data }: any) => Object.assign(credits.find((c) => c.id === where.id)!, data),
    },
    user: { findMany: async () => [{ id: 'u1', email: 'admin@example.test' }] },
    notification: { createMany: jest.fn(async () => ({ count: 1 })) },
    $executeRaw: async () => 1,
    $queryRaw: async () => [{ held: wallet.held, heldAt: wallet.heldAt }],
    $transaction: async (work: any) => work(db),
  };
  const mail = { sendNotification: jest.fn(async () => undefined) };
  const service = new AiWalletService(db, mail as any, { get: () => 'https://app.example.test' } as any);
  return { service, db, mail, credits, wallet };
}

describe('charging switched off', () => {
  it('answers without any balance and only calculates the cost', async () => {
    const t = setup({ enabled: false });
    const result = await t.service.metered('org1', { models: ['gpt-4o'], inputChars: 3000 }, async () => reply(1000, 1000));
    expect(result.chargedEur).toBeNull();
    expect(result.costUsd).toBe(0.0125);
    expect(t.db.notification.createMany).not.toHaveBeenCalled();
  });

  it('a demonstration organisation is not charged even with the charging on', async () => {
    const t = setup({ demo: true });
    const result = await t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, async () => reply(1000, 1000));
    expect(result.chargedEur).toBeNull();
  });
});

describe('charging switched on', () => {
  it('takes the real cost times the multiplier from the balance and gives the reservation back', async () => {
    const t = setup({ credits: [{ remaining: 10 }] });
    const result = await t.service.metered('org1', { models: ['gpt-4o'], inputChars: 3000 }, async () => reply(100_000, 100_000));
    expect(result.costUsd).toBe(1.25);
    expect(result.chargedEur).toBe(1.875);
    expect(t.credits[0].remaining).toBe(8.125);
    expect(t.wallet.held).toBe(0);
  });

  it('without balance the provider is never called, and the answer is 402', async () => {
    const t = setup();
    const call = jest.fn();
    await expect(t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, call)).rejects.toMatchObject({ status: 402, message: EXHAUSTED_MESSAGE });
    expect(call).not.toHaveBeenCalled();
  });

  it('expired credit does not count', async () => {
    const t = setup({ credits: [{ remaining: 10, expiresAt: new Date(Date.now() - day) }] });
    await expect(t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, jest.fn())).rejects.toMatchObject({ status: 402 });
  });

  it('spends first the credit that expires first', async () => {
    const t = setup({ credits: [{ remaining: 10, expiresAt: new Date(Date.now() + 90 * day) }, { remaining: 1, expiresAt: later() }] });
    await t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, async () => reply(100_000, 100_000));
    expect(t.credits[1].remaining).toBe(0);
    expect(t.credits[0].remaining).toBe(9.125);
  });

  it('a request that costs more than what is left takes what there is and never leaves a debt', async () => {
    const t = setup({ credits: [{ remaining: 0.5 }] });
    const result = await t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, async () => reply(100_000, 100_000));
    expect(result.chargedEur).toBe(0.5);
    expect(t.credits[0].remaining).toBe(0);
  });

  it('requests in flight hold their share: a second one does not start on money already promised', async () => {
    const t = setup({ credits: [{ remaining: 0.02 }] });
    let finish!: () => void;
    const first = t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, () => new Promise<ReturnType<typeof reply>>((resolve) => { finish = () => resolve(reply(10, 10)); }));
    await settle();
    expect(t.wallet.held).toBeGreaterThan(0);
    await expect(t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, jest.fn())).rejects.toMatchObject({ status: 402 });
    finish();
    await first;
    expect(t.wallet.held).toBe(0);
  });

  it('a request the provider did not answer costs nothing and holds nothing', async () => {
    const t = setup({ credits: [{ remaining: 10 }] });
    await expect(t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, async () => { throw new Error('fornecedor em baixo'); })).rejects.toThrow('fornecedor em baixo');
    expect(t.credits[0].remaining).toBe(10);
    expect(t.wallet.held).toBe(0);
  });

  it('a reservation left behind by a restart stops counting after ten minutes', async () => {
    const t = setup({ credits: [{ remaining: 1 }] });
    t.wallet.held = 5;
    t.wallet.heldAt = new Date(Date.now() - 11 * 60_000);
    await expect(t.service.metered('org1', { models: ['gpt-4o'], inputChars: 30 }, async () => reply(10, 10))).resolves.toMatchObject({ reply: { text: 'ok' } });
  });
});

describe('credits', () => {
  it('a new credit resets the baseline and the warnings', async () => {
    const t = setup({ credits: [{ remaining: 2 }], baseline: 25 });
    t.wallet.warnedLevel = 95;
    await t.service.credit('org1', { kind: 'PACK', amount: 50 });
    expect(t.wallet.baseline).toBe(52);
    expect(t.wallet.warnedLevel).toBe(0);
  });

  it('the same Stripe payment is added once', async () => {
    const t = setup();
    const first = await t.service.credit('org1', { kind: 'PACK', amount: 50, stripeSessionId: 'cs_1' });
    const again = await t.service.credit('org1', { kind: 'PACK', amount: 50, stripeSessionId: 'cs_1' });
    expect(again).toEqual({ id: first.id, created: false });
    expect(t.credits).toHaveLength(1);
  });
});

describe('warnings to the administrators', () => {
  it('says nothing while there is plenty', async () => {
    const t = setup({ credits: [{ remaining: 30 }], baseline: 50 });
    await t.service.warn('org1');
    expect(t.mail.sendNotification).not.toHaveBeenCalled();
  });

  it('warns at 80 %, once, in the application and by email, with the packs on sale', async () => {
    const t = setup({ credits: [{ remaining: 9 }], baseline: 50 });
    await t.service.warn('org1');
    await t.service.warn('org1');
    expect(t.mail.sendNotification).toHaveBeenCalledTimes(1);
    expect(t.mail.sendNotification).toHaveBeenCalledWith('admin@example.test', 'O saldo de IA está 80 % gasto', expect.stringContaining('25 €, 50 €, 100 €'));
    expect(t.db.notification.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ userId: 'u1', type: 'AI_BALANCE' })] });
  });

  it('warns again at 95 % and at the end', async () => {
    const t = setup({ credits: [{ remaining: 9 }], baseline: 50 });
    await t.service.warn('org1');
    t.credits[0].remaining = 2;
    await t.service.warn('org1');
    t.credits[0].remaining = 0;
    await t.service.warn('org1');
    expect(t.mail.sendNotification.mock.calls.map((c: any[]) => c[1])).toEqual(['O saldo de IA está 80 % gasto', 'O saldo de IA está 95 % gasto', 'O saldo de IA terminou']);
  });

  it('says nothing with the charging off', async () => {
    const t = setup({ enabled: false });
    await t.service.warn('org1');
    expect(t.mail.sendNotification).not.toHaveBeenCalled();
  });

  it('a mail server that fails does not fail anything', async () => {
    const t = setup();
    t.mail.sendNotification.mockRejectedValue(new Error('smtp'));
    await expect(t.service.warn('org1')).resolves.toBeUndefined();
  });
});
