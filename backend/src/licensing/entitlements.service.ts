import { inForceWhere } from './addon-validity';
import { ForbiddenException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { onDomainEvent } from '../common/events/domain-events';
import { DEFAULT_FLAGS, KEPT_REASON, keepFeature } from '../feature-flags/feature-flags.service';
import {
  Decision, Enforcement, FEATURES, OrgFacts, PLAN_RANK, decide, decideAny, enforcementOf, planGaps, refuses,
} from './entitlements';

const PLATFORM_ORG = 'contemporary constellation';
const FACTS_MS = 30_000;
const FLAGS_MS = 10_000;
const NOTE_EVERY_MS = 60 * 60 * 1000;
/** CUSTOM licences created before the rule was applied keep what they had (they were never refused anything). */
export const CUSTOM_KEPT_BEFORE = new Date('2026-12-07T00:00:00Z');

export interface Entitlement {
  allowed: boolean;
  requiredPlan: string;
  via: string | null;
  disabled: boolean;
  /** open today, but closed once the rule is applied to it (a CUSTOM licence without the module) */
  wouldBlock: boolean;
}

/**
 * Loads what an organisation has (plan, licence modules, add-ons, grants) and applies the rule in `entitlements.ts`.
 * In `log` mode the API only records what it would refuse, so the operator can see who is affected first.
 */
@Injectable()
export class EntitlementsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('PlanAccess');
  private facts = new Map<string, { value: OrgFacts; until: number }>();
  private flagCache?: { value: Record<string, string>; until: number };
  private noted = new Map<string, number>();
  private tally = new Map<string, { organizationId: string; feature: string; plan: string | null; method: string; count: number; last: string }>();

  constructor(private prisma: PrismaService, private config: ConfigService) {}

  private unsubscribe?: () => void;

  onModuleDestroy() {
    this.unsubscribe?.();
  }

  async onModuleInit() {
    // Receiving one opens its own screen (see `decide`): the answer kept for a few seconds must not outlive it.
    this.unsubscribe = onDomainEvent((organizationId, event) => {
      if (event === 'dsar.received' || event === 'whistleblow.received') this.invalidate(organizationId);
    });
    try {
      await this.keepCustomLicences();
    } catch (error) {
      this.logger.error(`Exceções das licenças CUSTOM: ${(error as Error).message}`);
    }
  }

  /**
   * A CUSTOM plan has no rank, so the rule opens it only through modules, add-ons and exceptions. Those licences were
   * never refused before: every paid feature is kept for them as an exception the backoffice shows and can remove.
   * A removed exception stays removed (the row stays, disabled), and licences created from now on are not covered.
   */
  async keepCustomLicences() {
    const db = this.prisma as any;
    const orgs: any[] = await db.organization.findMany({
      where: { plan: 'CUSTOM', createdAt: { lt: CUSTOM_KEPT_BEFORE } },
      select: { id: true, license: { select: { id: true } } },
    });
    // the Trust Center is sold on its own: it is never kept
    const keys = DEFAULT_FLAGS.filter(f => f.requiredPlan !== 'FREE' && f.key !== 'trust_center').map(f => f.key);
    if (!orgs.length) return;
    // Only what is missing is created and reported: a restart with nothing to add says nothing.
    const rows: any[] = await db.featureFlag.findMany({
      where: { organizationId: { in: orgs.map(o => o.id) } }, select: { organizationId: true, licenseId: true, key: true },
    });
    const had = new Set(rows.map(r => `${r.organizationId}|${r.licenseId ?? ''}|${r.key}`));
    let given = 0;
    for (const org of orgs) {
      const missing = keys.filter(key => !had.has(`${org.id}|${org.license?.id ?? ''}|${key}`));
      for (const key of missing) await keepFeature(db, org, key, KEPT_REASON.custom);
      if (missing.length) given++;
    }
    if (given) this.logger.warn(`${given} organização(ões) CUSTOM receberam exceções para manter o acesso`);
  }

  /** The exceptions the rule created by itself that are still on: what to check after a deploy. */
  async keptExceptions() {
    const db = this.prisma as any;
    const reasons = Object.values(KEPT_REASON);
    const flags: any[] = await db.featureFlag.findMany({ where: { enabled: true }, select: { key: true, organizationId: true, metadata: true } });
    const kept = flags.filter(f => reasons.includes(f.metadata?.reason));
    const orgs: any[] = kept.length
      ? await db.organization.findMany({ where: { id: { in: [...new Set(kept.map(f => f.organizationId))] } }, select: { id: true, name: true, plan: true }, orderBy: { name: 'asc' } })
      : [];
    return {
      organizations: orgs.length,
      rows: orgs.map(o => ({
        organizationId: o.id, organization: o.name, plan: o.plan,
        features: kept.filter(f => f.organizationId === o.id).map(f => f.key).sort(),
      })),
    };
  }

  mode(): Enforcement {
    return enforcementOf(this.config.get<string>('PLAN_ENFORCEMENT'));
  }

  invalidate(organizationId: string) {
    this.facts.delete(organizationId);
  }

  async flags(): Promise<Record<string, string>> {
    if (this.flagCache && this.flagCache.until > Date.now()) return this.flagCache.value;
    const rows: any[] = await (this.prisma as any).planFeatureFlag.findMany({ select: { key: true, requiredPlan: true, isActive: true } });
    const value = Object.fromEntries(rows.map(f => [f.key, f.isActive ? f.requiredPlan : 'DISABLED']));
    this.flagCache = { value, until: Date.now() + FLAGS_MS };
    return value;
  }

  async factsFor(organizationId: string): Promise<OrgFacts> {
    const hit = this.facts.get(organizationId);
    if (hit && hit.until > Date.now()) return hit.value;

    // exceptions of an organisation that has no licence record
    const loose: any[] = await (this.prisma as any).featureFlag.findMany({
      where: { organizationId, licenseId: null, enabled: true }, select: { key: true, expiresAt: true },
    });
    const received = await (this.prisma as any).whistleblowReport.findFirst({ where: { organizationId }, select: { id: true } });
    const request = await (this.prisma as any).dataSubjectRequest.findFirst({ where: { organizationId }, select: { id: true } });
    const org: any = await (this.prisma as any).organization.findUnique({
      where: { id: organizationId },
      select: {
        name: true, plan: true, isDemoMode: true,
        license: {
          select: {
            modules: { where: { enabled: true }, select: { module: true } },
            addons: { where: inForceWhere(), select: { addonKey: true, expiresAt: true } },
            featureFlags: { where: { enabled: true }, select: { key: true, expiresAt: true } },
          },
        },
      },
    });
    const now = Date.now();
    const value: OrgFacts = {
      plan: org?.plan ?? null,
      isDemo: !!org?.isDemoMode,
      isPlatform: !!org?.name?.toLowerCase().includes(PLATFORM_ORG),
      modules: new Set((org?.license?.modules ?? []).map((m: any) => m.module)),
      addons: new Set((org?.license?.addons ?? []).map((a: any) => a.addonKey)),
      grants: new Set([...(org?.license?.featureFlags ?? []), ...loose]
        .filter((f: any) => !f.expiresAt || f.expiresAt.getTime() > now)
        .map((f: any) => f.key)),
    };
    if (received) (value.grants as Set<string>).add('whistleblow_reports');
    if (request) (value.grants as Set<string>).add('dsar_requests');
    // a remembered answer does not outlive the next add-on end date
    const ends = (org?.license?.addons ?? []).filter((a: any) => a.expiresAt).map((a: any) => new Date(a.expiresAt).getTime());
    this.facts.set(organizationId, { value, until: Math.min(now + FACTS_MS, ...ends) });
    return value;
  }

  /** The plain rule, with no rollout softening: this is what the API applies. */
  async decide(organizationId: string, features: string[]): Promise<Decision> {
    const [flags, facts] = await Promise.all([this.flags(), this.factsFor(organizationId)]);
    return decideAny(features, flags, facts);
  }

  /** Refuses what the plan does not include, as the rollout mode says; whatever it would refuse is recorded. */
  async assert(organizationId: string, features: string[], method: string): Promise<void> {
    const decision = await this.decide(organizationId, features);
    if (decision.allowed) return;

    const facts = await this.factsFor(organizationId);
    this.record(organizationId, features, facts.plan, method);
    if (!refuses(this.mode(), method)) return;
    throw new ForbiddenException(decision.disabled
      ? 'Esta funcionalidade está desativada.'
      : 'Esta funcionalidade não está incluída no plano da organização. Fale com a iComply para a ativar.');
  }

  /** What the menu and the screen need: one answer per feature. */
  async mine(organizationId: string) {
    const [flags, facts] = await Promise.all([this.flags(), this.factsFor(organizationId)]);
    const mode = this.mode();
    const keys = new Set([...Object.keys(flags), ...Object.keys(FEATURES)]);
    const features: Record<string, Entitlement> = {};
    for (const key of keys) {
      const d = decide(key, flags, facts);
      // A CUSTOM licence used to open every screen. Until the rule is applied (PLAN_ENFORCEMENT), the screen keeps that.
      const legacy = !d.allowed && !d.disabled && (facts.plan === null || PLAN_RANK[facts.plan] === undefined);
      features[key] = legacy && mode === 'log'
        ? { allowed: true, requiredPlan: d.requiredPlan, via: 'legacy', disabled: false, wouldBlock: true }
        : { allowed: d.allowed, requiredPlan: d.requiredPlan, via: d.via, disabled: d.disabled, wouldBlock: false };
    }
    return { plan: facts.plan ?? 'FREE', isDemoMode: facts.isDemo, enforcement: mode, features };
  }

  /** Remembers a request the rule would refuse; one log line per organisation and feature each hour. */
  record(organizationId: string, features: string[], plan: string | null, method: string) {
    const feature = features.join('|');
    const key = `${organizationId}:${feature}`;
    const seen = this.tally.get(key);
    const stamp = new Date().toISOString();
    if (seen) { seen.count++; seen.last = stamp; seen.method = method; }
    else this.tally.set(key, { organizationId, feature, plan, method, count: 1, last: stamp });
    const lastNote = this.noted.get(key) ?? 0;
    if (Date.now() - lastNote > NOTE_EVERY_MS) {
      this.noted.set(key, Date.now());
      this.logger.warn(`PLAN_WOULD_BLOCK org=${organizationId} plan=${plan ?? '-'} feature=${feature} method=${method} mode=${this.mode()}`);
    }
  }

  /** Who the rule would have refused since the server started (not stored: a restart empties it). */
  async wouldBlock() {
    const rows = [...this.tally.values()].sort((a, b) => b.count - a.count);
    const orgs: any[] = rows.length
      ? await (this.prisma as any).organization.findMany({ where: { id: { in: [...new Set(rows.map(r => r.organizationId))] } }, select: { id: true, name: true } })
      : [];
    const names = new Map(orgs.map(o => [o.id, o.name]));
    return { mode: this.mode(), since: 'server start', rows: rows.map(r => ({ ...r, organization: names.get(r.organizationId) ?? r.organizationId })) };
  }

  async reconciliation(plans: Record<string, { modules: string[] }>, moduleKeys: string[]) {
    return planGaps(await this.flags(), plans, moduleKeys);
  }
}
