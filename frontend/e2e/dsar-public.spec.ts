/**
 * dsar-public.spec.ts
 *
 * The public data protection form (/dsar/<organisation>) is read by people outside the app: everything on it,
 * the types of request included, is in the language they chose. The API names the types in Portuguese.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const TYPES = ['ACCESS', 'RECTIFICATION', 'ERASURE', 'RESTRICTION', 'PORTABILITY', 'OBJECTION', 'AUTOMATED'];
const FROM_API = 'vindo do servidor';

for (const locale of ['pt', 'en', 'es', 'fr']) {
  test(`the types of request are read in ${locale}`, async ({ page, context, baseURL }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const messages = require(`../messages/${locale}.json`).dsarPublic;
    await context.addCookies([{ name: 'locale', value: locale, url: baseURL! }]);
    await page.route('**/api/v1/gdpr/dsar/public/**', (route) => route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type, accept-language',
        'access-control-allow-methods': 'GET, POST',
      },
      contentType: 'application/json',
      body: JSON.stringify({
        orgName: 'Acme',
        requestTypes: [...TYPES, 'NEW_TYPE'].map((type) => ({ type, label: `${type} ${FROM_API}`, description: `${type} descrição ${FROM_API}` })),
      }),
    }));
    await page.goto('/dsar/acme');

    for (const type of TYPES) {
      const option = page.locator('label', { has: page.locator(`input[value="${type}"]`) });
      await expect(option).toContainText(messages.types[type].label);
      await expect(option).toContainText(messages.types[type].description);
      await expect(option).not.toContainText(FROM_API);
    }
    // a type the page does not know yet is still offered, with the words of the API
    await expect(page.locator('label', { has: page.locator('input[value="NEW_TYPE"]') })).toContainText(`NEW_TYPE ${FROM_API}`);
  });
}
