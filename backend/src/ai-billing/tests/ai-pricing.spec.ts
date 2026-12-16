import { addMonths, chargeEur, configProblem, costUsd, DEFAULT_CONFIG, levelFor, percentUsed, priceOf } from '../ai-pricing';

const prices = DEFAULT_CONFIG.prices;

describe('what an AI request costs', () => {
  it('matches the dated model id a provider returns, preferring the most specific name', () => {
    expect(priceOf('gpt-4o-mini-2024-07-18', prices).model).toBe('gpt-4o-mini');
    expect(priceOf('gpt-4o-2024-11-20', prices).model).toBe('gpt-4o');
    expect(priceOf('claude-sonnet-4-5-20250929', prices).model).toBe('claude-sonnet-4-5');
  });

  it('a model nobody priced is charged at the price for the rest', () => {
    expect(priceOf('modelo-novo', prices)).toEqual({ model: '*', input: 10, output: 50 });
  });

  it('counts input and output at their own price', () => {
    expect(costUsd('claude-sonnet-4-5', 3000, 1000, prices)).toBe(0.024);
    expect(costUsd('gpt-4o-mini', 3000, 1000, prices)).toBe(0.00105);
  });

  it('takes 1,50 € from the balance for 1 € of AI', () => {
    expect(chargeEur(1, { multiplier: 1.5, eurPerUsd: 1 })).toBe(1.5);
    expect(chargeEur(0.024, DEFAULT_CONFIG)).toBeCloseTo(0.033541, 6);
  });
});

describe('how far a balance has gone', () => {
  it.each([
    [100, 100, 0], [20.01, 100, 0], [20, 100, 80], [5.01, 100, 80], [5, 100, 95], [0.01, 100, 95], [0.004, 100, 100], [0, 100, 100], [0, 0, 100],
  ])('%p € left of %p € is level %p', (available, baseline, level) => {
    expect(levelFor(available, baseline)).toBe(level);
  });

  it('shows a whole percentage between 0 and 100', () => {
    expect(percentUsed(12.5, 50)).toBe(75);
    expect(percentUsed(60, 50)).toBe(0);
    expect(percentUsed(0, 0)).toBe(100);
  });
});

describe('validity of a credit', () => {
  it.each([
    ['2026-12-16T10:00:00Z', 12, '2027-12-16T10:00:00.000Z'],
    ['2028-02-29T10:00:00Z', 12, '2029-02-28T10:00:00.000Z'],
    ['2026-01-31T10:00:00Z', 1, '2026-02-28T10:00:00.000Z'],
  ])('%s plus %p months ends on %s', (from, months, end) => {
    expect(addMonths(new Date(from), months).toISOString()).toBe(end);
  });
});

describe('values typed in the backoffice', () => {
  it('accepts the values the application starts with', () => {
    expect(configProblem(DEFAULT_CONFIG)).toBeNull();
    expect(configProblem({})).toBeNull();
  });

  it.each([
    [{ multiplier: 0.9 }], [{ multiplier: NaN }], [{ eurPerUsd: 0 }], [{ validityMonths: 1.5 }], [{ courtesyEur: -1 }],
    [{ packs: [] }], [{ packs: [25, 25] }], [{ packs: [2] }], [{ enabled: 'sim' as any }],
    [{ prices: [{ model: 'gpt-4o', input: 1, output: 1 }] }],
    [{ prices: [{ model: '*', input: 0, output: 0 }] }],
    [{ prices: [{ model: '*', input: 1, output: 1 }, { model: '*', input: 2, output: 2 }] }],
    [{ prices: [{ model: '*', input: -1, output: 1 }] }],
  ])('refuses %j', (patch) => {
    expect(configProblem(patch)).toEqual(expect.any(String));
  });
});
