/**
 * fixtures/accounts.ts
 *
 * Account used to log in. The defaults are the administrator that
 * backend/prisma/seed.ts creates; override them for any other database.
 */

export const TEST_EMAIL = process.env.TEST_EMAIL || 'admin@demo.icomply.pt';
export const TEST_PASSWORD = process.env.TEST_PASSWORD || 'Admin@123456';
