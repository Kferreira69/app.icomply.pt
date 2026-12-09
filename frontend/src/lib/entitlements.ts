/**
 * What the organisation may use, as answered by GET /licensing/my/entitlements: the same rule the API applies.
 * The menu, the page lock, the assistant and the record panels all read this instead of comparing plans themselves.
 */
export interface Entitlement {
  allowed: boolean;
  requiredPlan: string;
  via: string | null;
  disabled: boolean;
  wouldBlock: boolean;
}

export interface Entitlements {
  plan: string;
  isDemoMode: boolean;
  enforcement: 'log' | 'writes' | 'all';
  features: Record<string, Entitlement>;
}

export const PLAN_RANK: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, ENTERPRISE: 3 };

interface Leaf { flagKey?: string; feature?: string }

/** The key the rule is asked about: the menu entry's own feature, else its plan flag. */
export const featureOf = (item: Leaf): string | undefined => item.feature ?? item.flagKey;

/**
 * Whether the page of a feature is closed to the organisation. Until the answer arrives (or if it cannot be read) the
 * plan alone decides, as the menu always did; a plan the table does not know (CUSTOM) is then never locked.
 */
export function isLocked(
  feature: string | undefined,
  entitlements: Entitlements | undefined,
  fallback: { plan: string; flags: Record<string, string>; flagKey?: string },
): boolean {
  if (!feature) return false;
  const answer = entitlements?.features?.[feature];
  if (answer) return !answer.allowed;
  const required = fallback.flags[fallback.flagKey ?? feature] ?? 'FREE';
  return PLAN_RANK[fallback.plan] < PLAN_RANK[required];
}

export const requiredPlanOf = (
  feature: string | undefined,
  entitlements: Entitlements | undefined,
  flags: Record<string, string>,
  flagKey?: string,
): string => (feature && (entitlements?.features?.[feature]?.requiredPlan ?? flags[flagKey ?? feature])) || 'FREE';
