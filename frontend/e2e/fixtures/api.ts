/**
 * fixtures/api.ts
 *
 * API mocks. Several frontend routes share their name with an endpoint
 * (/evidence, /risks, /tasks, /projects), so a glob such as **\/risks* also
 * catches the page and the browser shows the JSON. Match the API path instead.
 */

import type { Page, Route } from '@playwright/test';

const API_PREFIX = '/api/v1';

/** `page.route` matcher for one API endpoint, whatever the query string. */
export function apiPath(path: string) {
  return (url: URL) => url.pathname === `${API_PREFIX}${path}`;
}

export async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': route.request().headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
    },
    body: JSON.stringify(body),
  });
}

/** Answers one method on one endpoint; everything else falls through. */
export async function mockApi(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  respond: (url: URL) => unknown,
  status = 200,
) {
  await page.route(apiPath(path), async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await fulfillJson(route, respond(new URL(route.request().url())), status);
  });
}
