/**
 * Prices, invoices and payments are for whoever manages the licence: the administrator of the customer's organisation
 * and the platform's super-administrator. The API decides (backend/src/licensing/client-view.ts); this only hides
 * what it would refuse.
 */
export const BILLING_PATH = '/settings/billing';

export const seesBilling = (role: string | undefined) => role === 'ADMIN' || role === 'SUPER_ADMIN';
