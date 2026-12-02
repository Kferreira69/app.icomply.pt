import { Decimal } from '@prisma/client/runtime/client';
import { decimalsToNumbers } from '../common/interceptors/decimal-to-number.interceptor';
import { mergeCatalogue, sellPrices } from './addon-catalogue';

const DEFAULTS = [
  { key: 'ai_copilot', label: 'AI Copilot', monthlyPrice: 99, annualPrice: 990 },
  { key: 'api_access', label: 'API Access', monthlyPrice: 79, annualPrice: 790 },
];

describe('add-on catalogue', () => {
  it('keeps every add-on after one of them was saved', () => {
    const merged = mergeCatalogue(DEFAULTS, [{ key: 'ai_copilot', label: 'AI Copilot', monthlyPrice: 120 }]);
    expect(merged.map(a => a.key)).toEqual(['ai_copilot', 'api_access']);
    expect(merged.map(a => a.monthlyPrice)).toEqual([120, 79]);
  });

  it('does not offer a retired add-on, even with a saved price', () => {
    expect(mergeCatalogue(DEFAULTS, [{ key: 'white_label', label: 'White Label', monthlyPrice: 199 }]).map(a => a.key)).toEqual(['ai_copilot', 'api_access']);
  });

  it('never makes an add-on free just because there is no cost yet', () => {
    const current = { costPrice: 0, marginMultiplier: 1.5, monthlyPrice: 99, annualPrice: 990 };
    expect(sellPrices({ marginMultiplier: 2 }, current)).toMatchObject({ monthlyPrice: 99, annualPrice: 990 });
    expect(sellPrices({ costPrice: 10, marginMultiplier: 2 }, current)).toMatchObject({ monthlyPrice: 20, annualPrice: 200 });
    expect(sellPrices({ monthlyPrice: 49 }, current)).toMatchObject({ monthlyPrice: 49, annualPrice: 490 });
  });
});

describe('decimals in responses', () => {
  it('sends them as numbers and leaves dates alone', () => {
    const when = new Date('2026-12-02T00:00:00Z');
    const out = decimalsToNumbers({ price: new Decimal('49.00'), rows: [{ amount: new Decimal('0.4') }], when, none: null });
    expect(out).toEqual({ price: 49, rows: [{ amount: 0.4 }], when, none: null });
    expect(out.when).toBe(when);
  });
});
