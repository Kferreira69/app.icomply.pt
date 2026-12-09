/*
 * With the rule applied to every request, a screen must not call an API that its own plan does not open: it would
 * work in the menu and break on the first request. This reads the frontend (the menu, the API client and the screens)
 * and the controllers, and fails when a screen needs an API of a higher plan without having been dealt with.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { DEFAULT_FLAGS } from '../feature-flags/feature-flags.service';
import { defOf, PLAN_RANK } from './entitlements';

const SRC = join(__dirname, '../../../frontend/src');
const BACKEND = join(__dirname, '..');
const read = (p: string) => readFileSync(p, 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

/** The files a screen is made of: its own and the components it imports, however deep. */
function filesOf(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const m of read(file).matchAll(/from\s+['"]((?:@\/|\.{1,2}\/)[^'"]+)['"]/g)) {
      const base = m[1].startsWith('@/') ? join(SRC, m[1].slice(2)) : resolve(dirname(file), m[1]);
      const found = [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find(p => {
        try { return statSync(p).isFile(); } catch { return false; }
      });
      // record-governance only offers RACI when the plan includes it (useGovernance), so what it reaches is not followed
      if (found && !/lib[\/]api\.ts$/.test(found) && !/record-governance\.tsx$/.test(found)) visit(found);
    }
  };
  walk(entry).forEach(visit);
  return [...seen];
}

const planOf = (feature: string) => {
  const flag = defOf(feature).flag;
  const required = DEFAULT_FLAGS.find(f => f.key === flag)?.requiredPlan ?? 'FREE';
  return PLAN_RANK[required] ?? 0;
};

/** `xApi.method` -> [verb, path] from the API client. */
function clientCalls() {
  const calls = new Map<string, [string, string]>();
  for (const m of read(join(SRC, 'lib/api.ts')).matchAll(/export const (\w+Api)\s*=\s*\{([\s\S]*?)\n\};/g)) {
    for (const c of m[2].matchAll(/^\s*(\w+):\s*(?:async\s*)?\([^)]*\)\s*=>\s*(?:\w+\.)?api\.(get|post|put|patch|delete)\(\s*[`'"]([^`'"]+)/gm)) {
      calls.set(`${m[1]}.${c[1]}`, [c[2].toUpperCase(), c[3]]);
    }
  }
  return calls;
}

/** controller prefix -> features of the whole controller, and the routes that have their own. */
function controllers() {
  const out: { prefix: string; features: string[]; routes: { verb: string; path: string; features: string[] | null }[] }[] = [];
  const walkBackend = (dir: string): string[] => readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'node_modules' ? [] : walkBackend(p)) : n.endsWith('.controller.ts') ? [p] : [];
  });
  for (const file of walkBackend(BACKEND)) {
    const s = read(file).replace(/\r\n/g, '\n');
    const prefix = s.match(/@Controller\(\s*['"]([^'"]*)['"]/)?.[1];
    if (prefix === undefined) continue;
    const head = s.slice(0, s.indexOf('@Controller('));
    const features = [...head.matchAll(/@RequireFeature\(([^)]*)\)/g)].flatMap(m => [...m[1].matchAll(/'(\w+)'/g)].map(x => x[1]));
    const routes: { verb: string; path: string; features: string[] | null }[] = [];
    for (const m of s.matchAll(/((?: {2}@[^\n]*\n(?: {4}[^\n]*\n)*?)*?) {2}@(Get|Post|Put|Patch|Delete)\(([^)]*)\)/g)) {
      const own = m[1].match(/@RequireFeature\(([^)]*)\)/);
      routes.push({
        verb: m[2].toUpperCase(),
        path: (m[3].match(/['"]([^'"]*)['"]/)?.[1] ?? ''),
        features: own ? [...own[1].matchAll(/'(\w+)'/g)].map(x => x[1]) : null,
      });
    }
    out.push({ prefix, features, routes });
  }
  return out;
}

/** The features that must be open for the request, or [] when the API leaves it out of the rule. */
function featuresOf(ctl: ReturnType<typeof controllers>, verb: string, url: string): string[] {
  const path = url.replace(/\$\{[^}]*\}/g, ':x').replace(/^\//, '').split('?')[0];
  const match = ctl
    .filter(c => path === c.prefix || path.startsWith(`${c.prefix}/`))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!match) return [];
  const rest = path.slice(match.prefix.length).replace(/^\//, '');
  const pattern = (route: string) => new RegExp(`^${route.replace(/:[A-Za-z]+/g, '[^/]+')}$`);
  const route = match.routes.find(r => r.verb === verb && pattern(r.path).test(rest.replace(/:x/g, 'x')));
  return route?.features ?? match.features;
}

/** The plan a screen has: the lowest plan among the menu entries under its folder (no entry: free). */
function menuPlans() {
  const plans = new Map<string, number>();
  for (const line of read(join(SRC, 'components/layout/nav-model.ts')).split('\n')) {
    const href = line.includes('label:') ? line.match(/href:\s*'(\/[^'?]*)/)?.[1] : undefined;
    if (!href) continue;
    const feature = line.match(/feature:\s*'(\w+)'/)?.[1] ?? line.match(/flagKey:\s*'(\w+)'/)?.[1];
    const dir = href.split('/')[1];
    const plan = feature ? planOf(feature) : 0;
    plans.set(dir, Math.min(plans.get(dir) ?? 9, plan));
  }
  return plans;
}

/** Screens that call an API of a higher plan and deal with it in the screen. */
const HANDLED: Record<string, string> = {
  'dashboard:capa': 'the list is only asked for when the plan includes it (enabled)',
  'dashboard:audits': 'the list is only asked for when the plan includes it (enabled)',
  'settings:evidence': 'settings/layout locks the integrations tab',
  'settings:trust_center': 'settings/layout locks the Trust Center tab',
  'backoffice:identity_verification': 'the platform organisation is always open',
};

describe('screens and the API they call', () => {
  const calls = clientCalls();
  const ctl = controllers();
  const plans = menuPlans();

  it('reads the client, the controllers and the menu', () => {
    expect(calls.size).toBeGreaterThan(300);
    expect(ctl.length).toBeGreaterThan(80);
    expect(plans.get('dashboard')).toBe(0);
    expect(plans.get('nis2')).toBe(1);
  });

  it('no screen calls an API that needs a higher plan than the screen has, unless the screen deals with it', () => {
    const problems = new Set<string>();
    const pagesDir = join(SRC, 'app/(dashboard)');
    for (const dir of readdirSync(pagesDir).filter(n => statSync(join(pagesDir, n)).isDirectory())) {
      const own = plans.get(dir) ?? 0;
      for (const file of filesOf(join(pagesDir, dir))) {
        for (const m of read(file).matchAll(/\b(\w+Api\.\w+)\(/g)) {
          const call = calls.get(m[1]);
          if (!call) continue;
          const needs = featuresOf(ctl, call[0], call[1]);
          if (!needs.length || needs.some(f => planOf(f) <= own)) continue;
          const dealt = needs.some(f => HANDLED[`${dir}:${f}`]);
          if (!dealt) problems.add(`/${dir} calls ${call[0]} ${call[1]} (${needs.join('/')}) with the plan of its menu entry`);
        }
      }
    }
    expect([...problems].sort()).toEqual([]);
  });

  it('every exception in the list still happens (so the list does not keep what is gone)', () => {
    const used = new Set<string>();
    const pagesDir = join(SRC, 'app/(dashboard)');
    for (const dir of readdirSync(pagesDir).filter(n => statSync(join(pagesDir, n)).isDirectory())) {
      const own = plans.get(dir) ?? 0;
      for (const file of filesOf(join(pagesDir, dir))) {
        for (const m of read(file).matchAll(/\b(\w+Api\.\w+)\(/g)) {
          const call = calls.get(m[1]);
          const needs = call ? featuresOf(ctl, call[0], call[1]) : [];
          if (needs.length && !needs.some(f => planOf(f) <= own)) needs.forEach(f => used.add(`${dir}:${f}`));
        }
      }
    }
    const stale = Object.keys(HANDLED).filter(k => !used.has(k));
    expect(stale).toEqual([]);
  });
});
