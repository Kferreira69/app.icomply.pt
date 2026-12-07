import { swaggerEnabled } from './swagger-enabled';

describe('API catalogue switch', () => {
  it('is off on a server unless asked for', () => {
    expect(swaggerEnabled(undefined, true)).toBe(false);
    expect(swaggerEnabled('', true)).toBe(false);
    expect(swaggerEnabled('false', true)).toBe(false);
    expect(swaggerEnabled('1', true)).toBe(false);
    expect(swaggerEnabled('true', true)).toBe(true);
  });

  it('is on while developing unless turned off', () => {
    expect(swaggerEnabled(undefined, false)).toBe(true);
    expect(swaggerEnabled('false', false)).toBe(false);
  });
});
