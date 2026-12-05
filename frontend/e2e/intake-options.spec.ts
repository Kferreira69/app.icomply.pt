/**
 * intake-options.spec.ts
 *
 * The options of a choice question are typed one per line. Pressing Enter has to start a new option,
 * and what is saved has no empty lines or outer spaces.
 *
 * The API is stubbed, so no backend or test account is needed:
 *   npm run build && npm run test:session
 */

import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

for (const type of ['select', 'radio', 'checkbox']) {
  test(`a "${type}" question takes one option per line`, async ({ page }) => {
    test.slow();
    let saved: any;
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      let body: unknown = [];
      if (url.pathname.endsWith('/legal/status')) body = { dpa: { required: false }, unreadNotices: 0 };
      else if (url.pathname.endsWith('/permissions/me')) body = {};
      else if (url.pathname.endsWith('/api/v1/intake') && request.method() === 'POST') body = saved = request.postDataJSON();
      await route.fulfill({
        status: request.method() === 'OPTIONS' ? 204 : 200,
        headers: {
          'access-control-allow-origin': request.headers().origin ?? '*',
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
        },
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    });

    await page.goto('/login');
    await page.evaluate((state) => {
      localStorage.setItem('icomply-auth', JSON.stringify({ state, version: 0 }));
      document.cookie = 'icomply-auth-session=1; path=/; SameSite=Lax';
    }, {
      user: { id: 'u1', email: 'user@example.test', firstName: 'Test', lastName: 'User', role: 'ADMIN', organizationId: 'o1' },
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      isAuthenticated: true,
      rememberMe: false,
      rememberMeStoredAt: null,
    });
    await page.goto('/intake');

    // the interface language of the test browser may vary: find things by structure, not by text
    await page.locator('main button:has(svg.lucide-plus)').first().click();
    await page.locator('main input:not([type="checkbox"])').first().fill('Form with choices');
    await page.locator('main select').selectOption(type);
    const options = page.locator('main textarea').last();
    await options.click();
    await options.pressSequentially('First option');
    await options.press('Enter');
    await options.press('Enter');
    await options.pressSequentially('Second ');
    await options.press('Enter');
    await expect(options).toHaveValue('First option\n\nSecond \n');
    await page.locator('main button.bg-primary').last().click();

    await expect.poll(() => saved?.fields?.[0]?.options).toEqual(['First option', 'Second']);
  });
}
