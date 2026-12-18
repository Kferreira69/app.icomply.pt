import * as fs from 'fs';
import * as path from 'path';
import { CallHandler, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DEFAULT_FLAGS } from '../feature-flags/feature-flags.service';
import { ADDON_CATALOGUE, MODULE_CATALOGUE, PLANS } from './licensing.service';
import {
  DISABLED, FEATURES, OrgFacts, decide, decideAny, defOf, enforcementOf, planGaps, refuses,
} from './entitlements';
import { EntitlementsService } from './entitlements.service';
import { FeatureAccessInterceptor } from './feature-access.interceptor';
import { RequireFeature } from './require-feature.decorator';

const FLAGS: Record<string, string> = Object.fromEntries(DEFAULT_FLAGS.map(f => [f.key, f.requiredPlan]));
const org = (o: Partial<OrgFacts> = {}): OrgFacts => ({
  plan: 'FREE', isDemo: false, isPlatform: false, modules: new Set(), addons: new Set(), grants: new Set(), ...o,
});
const set = (...v: string[]) => new Set(v);

describe('plan rule', () => {
  it('closes a feature above the plan, and opens it from that plan up', () => {
    expect(decide('management_body', FLAGS, org({ plan: 'FREE' })).allowed).toBe(false);
    expect(decide('management_body', FLAGS, org({ plan: 'PROFESSIONAL' })).allowed).toBe(false);
    expect(decide('management_body', FLAGS, org({ plan: 'ENTERPRISE' }))).toMatchObject({ allowed: true, via: 'plan' });
    expect(decide('audits', FLAGS, org({ plan: 'STARTER' })).allowed).toBe(true);
  });

  it('says which plan is missing', () => {
    expect(decide('aml', FLAGS, org({ plan: 'STARTER' }))).toMatchObject({ allowed: false, requiredPlan: 'PROFESSIONAL', disabled: false });
  });

  it('leaves a free feature open to every plan, even CUSTOM', () => {
    expect(decide('tasks', FLAGS, org({ plan: 'FREE' })).via).toBe('free');
    expect(decide('tasks', FLAGS, org({ plan: 'CUSTOM' })).allowed).toBe(true);
  });

  it('opens a feature below the plan through a licence module or a paid add-on, and only with it', () => {
    expect(decide('soa', FLAGS, org({ plan: 'FREE' })).allowed).toBe(false);
    expect(decide('soa', FLAGS, org({ plan: 'FREE', modules: set('soa') }))).toMatchObject({ allowed: true, via: 'module' });
    expect(decide('identity_verification', FLAGS, org({ plan: 'STARTER' })).allowed).toBe(false);
    expect(decide('identity_verification', FLAGS, org({ plan: 'STARTER', addons: set('identity_verification') }))).toMatchObject({ allowed: true, via: 'addon' });
  });

  it('keeps the screens of one flag apart: the FRIA add-on does not open the AI Act screen', () => {
    const fria = org({ plan: 'FREE', addons: set('fria_engine') });
    expect(decide('fria', FLAGS, fria).allowed).toBe(true);
    expect(decide('ai_governance', FLAGS, fria).allowed).toBe(true); // listed for the screen as before
    expect(decide('ai_tools', FLAGS, fria).allowed).toBe(false);
  });

  it('opens AI labelling with its add-on only, and the add-on opens the AI Act screen', () => {
    const labelling = org({ plan: 'FREE', addons: set('ai_labelling') });
    expect(decide('ai_labelling', FLAGS, labelling)).toMatchObject({ allowed: true, via: 'addon' });
    expect(decide('ai_governance', FLAGS, labelling).allowed).toBe(true);
    expect(decide('fria', FLAGS, labelling).allowed).toBe(false);
    expect(decide('ai_labelling', FLAGS, org({ plan: 'FREE', addons: set('fria_engine') })).allowed).toBe(false);
  });

  it('opens the AI assistant to who bought the module or the AI Copilot add-on', () => {
    expect(decide('ai_assistant', FLAGS, org({ plan: 'PROFESSIONAL' })).allowed).toBe(false);
    expect(decide('ai_assistant', FLAGS, org({ plan: 'PROFESSIONAL', modules: set('aiAssistant') })).allowed).toBe(true);
    expect(decide('ai_assistant', FLAGS, org({ plan: 'PROFESSIONAL', addons: set('ai_copilot') })).allowed).toBe(true);
    expect(decide('ai_tools', FLAGS, org({ plan: 'PROFESSIONAL', addons: set('ai_copilot') })).allowed).toBe(true);
  });

  it('never opens a CUSTOM licence by plan: only a module, an add-on or a grant does', () => {
    const custom = (o: Partial<OrgFacts> = {}) => org({ plan: 'CUSTOM', ...o });
    expect(decide('management_body', FLAGS, custom()).allowed).toBe(false);
    expect(decide('nis2', FLAGS, custom()).allowed).toBe(false);
    expect(decide('nis2', FLAGS, custom({ modules: set('nis2') })).via).toBe('module');
    expect(decide('management_body', FLAGS, custom({ grants: set('management_body') })).via).toBe('grant');
    expect(decide('soc2', FLAGS, custom({ grants: set('soc2') })).allowed).toBe(true);
  });

  it('opens by a grant given for the flag as well as for the feature', () => {
    expect(decide('fria', FLAGS, org({ grants: set('ai_governance') })).allowed).toBe(true);
  });

  it('opens everything for the platform organisation and for a demonstration, except what is switched off', () => {
    expect(decide('management_body', FLAGS, org({ isPlatform: true })).via).toBe('platform');
    expect(decide('management_body', FLAGS, org({ isDemo: true })).via).toBe('demo');
    const off = { ...FLAGS, management_body: DISABLED };
    expect(decide('management_body', off, org({ isPlatform: true }))).toMatchObject({ allowed: false, disabled: true });
    expect(decide('management_body', off, org({ plan: 'ENTERPRISE', modules: set('x') })).disabled).toBe(true);
  });

  it('takes the plan from the flag a feature points to', () => {
    expect(defOf('soa').flag).toBe('audits');
    expect(decide('soa', { ...FLAGS, audits: 'PROFESSIONAL' }, org({ plan: 'STARTER' })).allowed).toBe(false);
  });

  it('treats a feature the flags do not know as free, as the menu always did', () => {
    expect(decide('something_new', FLAGS, org()).via).toBe('free');
  });

  it('opens when any of several features is open', () => {
    expect(decideAny(['ai_assistant', 'tasks'], FLAGS, org()).allowed).toBe(true);
    expect(decideAny(['ai_assistant', 'ai_tools'], FLAGS, org({ plan: 'FREE' })).allowed).toBe(false);
  });
});

describe('rollout', () => {
  it('only records in log mode and refuses writes, then everything, as it is raised', () => {
    expect(enforcementOf(undefined)).toBe('log');
    expect(enforcementOf('nonsense')).toBe('log');
    expect(refuses('log', 'POST')).toBe(false);
    expect(refuses('writes', 'GET')).toBe(false);
    expect(refuses('writes', 'PATCH')).toBe(true);
    expect(refuses('writes', 'DELETE')).toBe(true);
    expect(refuses('all', 'GET')).toBe(true);
  });
});

describe('the catalogue is consistent', () => {
  const flagKeys = new Set(DEFAULT_FLAGS.map(f => f.key));
  const moduleKeys = new Set(MODULE_CATALOGUE.map(m => m.key));
  const addonKeys = new Set(ADDON_CATALOGUE.map(a => a.key));

  it.each(Object.entries(FEATURES))('%s points to real flags, modules and add-ons', (_key, def) => {
    if (def.flag) expect(flagKeys.has(def.flag)).toBe(true);
    for (const m of def.modules ?? []) expect(moduleKeys.has(m)).toBe(true);
    for (const a of def.addons ?? []) expect(addonKeys.has(a)).toBe(true);
  });

  it('every @RequireFeature in the controllers names a known feature', () => {
    const known = new Set([...flagKeys, ...Object.keys(FEATURES)]);
    const seen: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'generated' && e.name !== 'node_modules') walk(p); }
        else if (p.endsWith('.controller.ts')) {
          for (const m of fs.readFileSync(p, 'utf8').matchAll(/@RequireFeature\(([^)]*)\)/g)) {
            for (const k of m[1].matchAll(/'([^']+)'/g)) seen.push(`${e.name}:${k[1]}`);
          }
        }
      }
    };
    walk(path.join(__dirname, '..'));
    expect(seen.length).toBeGreaterThan(30);
    expect(seen.filter(s => !known.has(s.split(':')[1]))).toEqual([]);
  });

  it('every feature with a plan above FREE is guarded in the API, or is on the list of screens without an API of their own', () => {
    const guarded = new Set<string>();
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'generated' && e.name !== 'node_modules') walk(p); }
        else if (p.endsWith('.controller.ts')) {
          for (const m of fs.readFileSync(p, 'utf8').matchAll(/@RequireFeature\(([^)]*)\)/g)) {
            for (const k of m[1].matchAll(/'([^']+)'/g)) { guarded.add(k[1]); guarded.add(defOf(k[1]).flag); }
          }
        }
      }
    };
    walk(path.join(__dirname, '..'));
    // portfolio reads the projects API and the compliance monitor reads the organisation summary: nothing to close there.
    // risks_basic and policies are free; gdpr_basic and diagnostic too.
    const withoutOwnApi = new Set(['portfolio', 'compliance_monitor']);
    const open = DEFAULT_FLAGS.filter(f => f.requiredPlan !== 'FREE' && !withoutOwnApi.has(f.key) && !guarded.has(f.key)).map(f => f.key);
    expect(open).toEqual([]);
  });
});

describe('plans and flags', () => {
  const moduleKeys = MODULE_CATALOGUE.map(m => m.key);
  const gaps = planGaps(FLAGS, PLANS as any, moduleKeys);

  it('lists where the flag and the plan that sells the module differ, so that it is changed on purpose', () => {
    const differing = gaps.filter(g => g.gap !== 'same').map(g => `${g.feature}/${g.module}:${g.flagPlan}<>${g.modulePlan}`);
    expect(differing.length).toBeGreaterThan(0); // known today; shrink this list by deciding each one
    expect(gaps.find(g => g.feature === 'nis2')).toMatchObject({ flagPlan: 'STARTER', modulePlan: 'ENTERPRISE', gap: 'flag-lower' });
    expect(gaps.find(g => g.feature === 'projects')).toMatchObject({ gap: 'same' });
  });
});

describe('FeatureAccessInterceptor', () => {
  class Marked {
    @RequireFeature('management_body') write() {}
    @RequireFeature() free() {}
  }
  const request = (method: string, user: any = { organizationId: 'o1' }) => ({ method, user: user ?? undefined });
  const context = (req: any, handler: Function) => ({
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => Marked,
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;
  const next = { handle: jest.fn(() => 'done') } as unknown as CallHandler & { handle: jest.Mock };

  const build = (mode: string, allowed: boolean) => {
    const entitlements: any = {
      mode: () => mode,
      decide: jest.fn().mockResolvedValue({ allowed, disabled: false, requiredPlan: 'ENTERPRISE', via: null }),
      factsFor: jest.fn().mockResolvedValue({ plan: 'FREE' }),
      record: jest.fn(),
    };
    entitlements.assert = EntitlementsService.prototype.assert;
    return { entitlements, interceptor: new FeatureAccessInterceptor(new Reflector(), entitlements) };
  };

  beforeEach(() => next.handle.mockClear());

  it('lets an open feature through without recording anything', async () => {
    const { interceptor, entitlements } = build('all', true);
    await interceptor.intercept(context(request('POST'), Marked.prototype.write), next);
    expect(next.handle).toHaveBeenCalled();
    expect(entitlements.record).not.toHaveBeenCalled();
  });

  it('only records in log mode', async () => {
    const { interceptor, entitlements } = build('log', false);
    await interceptor.intercept(context(request('POST'), Marked.prototype.write), next);
    expect(next.handle).toHaveBeenCalled();
    expect(entitlements.record).toHaveBeenCalledWith('o1', ['management_body'], 'FREE', 'POST');
  });

  it('refuses writes but not reads in writes mode', async () => {
    const { interceptor } = build('writes', false);
    await expect(interceptor.intercept(context(request('PUT'), Marked.prototype.write), next)).rejects.toBeInstanceOf(ForbiddenException);
    await interceptor.intercept(context(request('GET'), Marked.prototype.write), next);
    expect(next.handle).toHaveBeenCalledTimes(1);
  });

  it('refuses reads too in all mode', async () => {
    const { interceptor } = build('all', false);
    await expect(interceptor.intercept(context(request('GET'), Marked.prototype.write), next)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a request without a user through (public routes, webhooks, devices)', async () => {
    const { interceptor, entitlements } = build('all', false);
    await interceptor.intercept(context(request('POST', null), Marked.prototype.write), next);
    expect(next.handle).toHaveBeenCalled();
    expect(entitlements.decide).not.toHaveBeenCalled();
  });

  it('leaves out a route marked with no feature', async () => {
    const { interceptor, entitlements } = build('all', false);
    await interceptor.intercept(context(request('POST'), Marked.prototype.free), next);
    expect(entitlements.decide).not.toHaveBeenCalled();
  });
});
