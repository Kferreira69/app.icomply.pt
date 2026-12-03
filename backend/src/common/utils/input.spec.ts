import { BadRequestException } from '@nestjs/common';
import { text, webUrl } from './input';

describe('text', () => {
  it('trims and turns blank into null', () => {
    expect(text('  a  ')).toBe('a');
    expect(text('   ')).toBeNull();
    expect(text(undefined)).toBeNull();
  });

  it('refuses what is over the limit instead of cutting it', () => {
    expect(text('x'.repeat(10), 10)).toHaveLength(10);
    expect(() => text('x'.repeat(11), 10)).toThrow(BadRequestException);
    expect(text('x'.repeat(15_000))).toHaveLength(15_000);
  });
});

describe('webUrl', () => {
  it('reads an address typed without a scheme as https', () => {
    expect(webUrl('www.exemplo.pt/doc', 'URL')).toBe('https://www.exemplo.pt/doc');
    expect(webUrl('http://exemplo.pt', 'URL')).toBe('http://exemplo.pt');
    expect(webUrl('', 'URL')).toBeNull();
  });

  it('accepts only web addresses', () => {
    for (const bad of ['javascript:alert(1)', 'ftp://exemplo.pt', 'texto solto', '/caminho', 'abc']) {
      expect(() => webUrl(bad, 'URL')).toThrow(BadRequestException);
    }
  });
});
