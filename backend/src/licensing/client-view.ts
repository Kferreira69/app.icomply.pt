import { addonExpired, addonInForce } from './addon-validity';
/**
 * What the customer's own people get of their licence. The backoffice reads the whole record; here:
 * billing (prices, invoices, history) is for whoever manages the organisation, everybody else only gets
 * what the screens need to know which features are on. What the platform keeps for itself never leaves.
 */

/** The same two roles that may open Settings > Billing and pay. */
export const seesBilling = (role: string | undefined) => role === 'ADMIN' || role === 'SUPER_ADMIN';

/** Internal notes about the customer and the platform's ids in the accounting and payment systems. */
const PLATFORM_ONLY = [
  'notes', 'moloniClientId', 'moloniCustomerId',
  'stripeCustomerId', 'stripeSubscriptionId', 'stripePaymentMethodId', 'stripePriceId',
  'renewalReminderSentAt',
];

/** Failures of the platform's own invoicing, with the raw message of the other system. */
const PLATFORM_EVENTS = ['BILLING_ERROR', 'MOLONI_ERROR'];

export function eventsForCustomer(events: any[]) {
  return events
    .filter((e) => !PLATFORM_EVENTS.includes(e.type))
    .map(({ id, type, fromPlan, toPlan, createdAt }) => ({ id, type, fromPlan, toPlan, createdAt }));
}

export function addonsForCustomer(addons: any[], role: string | undefined) {
  // to the customer's screens, whoever is looking, an add-on past its end date is not switched on
  const state = (a: { enabled?: boolean | null; expiresAt?: Date | string | null }) => ({
    enabled: addonInForce(a), ...(a.enabled && addonExpired(a) && { expired: true }),
  });
  if (seesBilling(role)) return addons.map((a) => ({ ...a, ...state(a) }));
  return addons.map(({ addonKey, enabled, expiresAt }) => ({ addonKey, expiresAt, ...state({ enabled, expiresAt }) }));
}

export function licenceForCustomer(licence: any, role: string | undefined) {
  if (!licence) return licence;
  if (!seesBilling(role)) {
    const { plan, status, trialEndsAt, endDate } = licence;
    return {
      plan, status, trialEndsAt, endDate,
      modules: (licence.modules ?? []).map(({ module, enabled }: any) => ({ module, enabled })),
      addons: addonsForCustomer(licence.addons ?? [], role),
    };
  }
  const own = { ...licence };
  for (const key of PLATFORM_ONLY) delete own[key];
  if (own.addons) own.addons = addonsForCustomer(own.addons, role);
  if (own.events) own.events = eventsForCustomer(own.events);
  return own;
}
