/**
 * fixtures/accounts.ts
 *
 * Account used to log in. The e-mail defaults to the administrator that
 * backend/prisma/seed.ts creates. The seed no longer has a fixed password: it uses
 * SEED_PASSWORD, or draws a random one and prints it once. Seed the test database with
 * SEED_PASSWORD=<something> and give the same value here as TEST_PASSWORD.
 */

export const TEST_EMAIL = process.env.TEST_EMAIL || 'admin@demo.icomply.pt';
export const TEST_PASSWORD = process.env.TEST_PASSWORD || '';

/** Fails with a clear message, instead of a login that never redirects. */
export function requireTestPassword(): string {
  if (!TEST_PASSWORD) {
    throw new Error(
      'TEST_PASSWORD is not set. Seed the database with SEED_PASSWORD=<value> (npm run seed in backend/) ' +
      'and run the tests with TEST_PASSWORD=<the same value>.',
    );
  }
  return TEST_PASSWORD;
}
