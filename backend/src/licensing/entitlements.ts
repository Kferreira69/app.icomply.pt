/*
 * The single rule that says whether an organisation may use a feature. The menu, the screen and the API all ask it
 * (through GET /licensing/my/entitlements and the FeatureAccessInterceptor), so they can never disagree.
 *
 * A feature is open when, in this order:
 *  1. it is switched off in the backoffice            -> closed for everyone
 *  2. the organisation is the platform's own or a demo -> open
 *  3. its plan flag is FREE                            -> open
 *  4. the plan includes it (FREE < STARTER < PROFESSIONAL < ENTERPRISE)
 *  5. a licence module or a paid add-on includes it
 *  6. the backoffice granted it to this organisation   -> open
 * A CUSTOM plan has no rank: it opens only through 3, 5 and 6.
 * A received report always opens `whistleblow_reports`, and a received data subject request `dsar_requests`,
 * whatever the plan.
 */

export const PLAN_RANK: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, ENTERPRISE: 3 };
export const DISABLED = 'DISABLED';

export interface FeatureDef {
  /** The plan flag that sets the plan this feature needs (default: the feature key itself). */
  flag?: string;
  /** Licence modules that open it on their own. */
  modules?: string[];
  /** Paid add-ons that open it on their own. */
  addons?: string[];
}

/**
 * Every feature that is more than "the flag of the same name". Features that appear only in the flag list have no
 * module or add-on, so a CUSTOM organisation gets them only by a backoffice grant.
 */
export const FEATURES: Record<string, FeatureDef> = {
  projects:             { modules: ['projects'] },
  risks_basic:          { modules: ['risks'] },
  evidence:             { modules: ['evidence'] },
  audits:               { modules: ['audits'] },
  soa:                  { flag: 'audits', modules: ['soa'] },
  capa:                 { modules: ['capa'] },
  reports:              { modules: ['reports'], addons: ['advanced_reporting'] },
  policies:             { modules: ['policies'] },
  gdpr_basic:           { modules: ['gdpr'] },
  whistleblow:          { modules: ['whistleblow'] },
  // reading and handling reports: also open to whoever has received one (the law gives deadlines to answer)
  whistleblow_reports:  { flag: 'whistleblow', modules: ['whistleblow'] },
  // data subject requests: reading and handling them is also open to whoever has received one (one month to answer)
  dsar_requests:        { flag: 'gdpr_basic', modules: ['gdpr'] },
  nis2:                 { modules: ['nis2'] },
  dora:                 { modules: ['dora'] },
  vendors:              { modules: ['vendors'], addons: ['vendor_security'] },
  hr_compliance:        { modules: ['hr_compliance'] },
  ai_governance:        { modules: ['ai_governance'], addons: ['ai_inventory', 'model_monitoring', 'fria_engine', 'ai_labelling'] },
  fria:                 { flag: 'ai_governance', modules: ['ai_governance'], addons: ['fria_engine'] },
  ai_labelling:         { flag: 'ai_governance', modules: ['ai_governance'], addons: ['ai_labelling'] },
  ai_assistant:         { modules: ['aiAssistant'], addons: ['ai_copilot'] },
  ai_tools:             { modules: ['aiAssistant'], addons: ['ai_copilot'] },
  identity_verification: { flag: 'aml', addons: ['identity_verification'] },
  regulatory_change:    { addons: ['regulatory_monitoring'] },
  portfolio:            { addons: ['multi_entity'] },
  client_hub:           { addons: ['multi_entity'] },
  trust_center:         { modules: ['trustCenter'] },
};

export const defOf = (feature: string): Required<FeatureDef> => {
  const d = FEATURES[feature];
  return { flag: d?.flag ?? feature, modules: d?.modules ?? [], addons: d?.addons ?? [] };
};

export interface OrgFacts {
  plan: string | null;
  isDemo: boolean;
  isPlatform: boolean;
  modules: ReadonlySet<string>;
  addons: ReadonlySet<string>;
  /** Features (or flags) the backoffice opened for this organisation. */
  grants: ReadonlySet<string>;
}

export type Via = 'free' | 'plan' | 'module' | 'addon' | 'grant' | 'demo' | 'platform' | 'legacy';

export interface Decision {
  allowed: boolean;
  requiredPlan: string;
  via: Via | null;
  /** closed because the feature is switched off, not because of the plan */
  disabled: boolean;
}

export function decide(feature: string, flags: Record<string, string>, org: OrgFacts): Decision {
  const def = defOf(feature);
  const flag = flags[def.flag] ?? 'FREE';
  if (flag === DISABLED) return { allowed: false, requiredPlan: 'FREE', via: null, disabled: true };

  const open = (via: Via): Decision => ({ allowed: true, requiredPlan: flag, via, disabled: false });
  if (org.isPlatform) return open('platform');
  if (org.isDemo) return open('demo');
  if (flag === 'FREE') return open('free');

  const rank = org.plan ? PLAN_RANK[org.plan] : undefined; // CUSTOM and anything unknown have no rank
  if (rank !== undefined && rank >= (PLAN_RANK[flag] ?? 0)) return open('plan');
  if (def.modules.some(m => org.modules.has(m))) return open('module');
  if (def.addons.some(a => org.addons.has(a))) return open('addon');
  if (org.grants.has(feature) || org.grants.has(def.flag)) return open('grant');
  return { allowed: false, requiredPlan: flag, via: null, disabled: false };
}

/** Any of several features opens the door (a screen served by one controller may belong to two flags). */
export function decideAny(features: string[], flags: Record<string, string>, org: OrgFacts): Decision {
  const all = features.map(f => decide(f, flags, org));
  return all.find(d => d.allowed) ?? all[0];
}

export type Enforcement = 'log' | 'writes' | 'all';

export function enforcementOf(value: string | undefined): Enforcement {
  return value === 'writes' || value === 'all' ? value : 'log';
}

const READ = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Whether a closed feature refuses this request. In `log` nothing is refused: it is only recorded. */
export function refuses(mode: Enforcement, method: string): boolean {
  if (mode === 'all') return true;
  return mode === 'writes' && !READ.has(method.toUpperCase());
}

/**
 * The plan of a feature against the modules the plans sell. The menu flags and `PLANS.modules` were written apart and
 * do not agree; this lists where, per environment, so that the commercial rule is changed on purpose.
 */
export interface PlanGap {
  feature: string;
  module: string;
  flagPlan: string;
  /** lowest plan whose included modules contain the module */
  modulePlan: string;
  gap: 'same' | 'flag-lower' | 'flag-higher';
}

export function planGaps(
  flags: Record<string, string>,
  plans: Record<string, { modules: string[] }>,
  moduleKeys: string[],
): PlanGap[] {
  const order = ['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE'];
  const rows: PlanGap[] = [];
  const names = new Set([...Object.keys(flags), ...Object.keys(FEATURES)]);
  for (const feature of names) {
    const def = defOf(feature);
    const flagPlan = flags[def.flag] ?? 'FREE';
    if (flagPlan === DISABLED) continue;
    for (const module of def.modules.filter(m => moduleKeys.includes(m))) {
      const modulePlan = order.find(p => plans[p]?.modules.includes(module)) ?? 'ENTERPRISE';
      const gap = PLAN_RANK[flagPlan] === PLAN_RANK[modulePlan] ? 'same'
        : PLAN_RANK[flagPlan] < PLAN_RANK[modulePlan] ? 'flag-lower' : 'flag-higher';
      rows.push({ feature, module, flagPlan, modulePlan, gap });
    }
  }
  return rows.sort((a, b) => a.feature.localeCompare(b.feature));
}
