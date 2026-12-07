import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ALL_MODULES } from '../permissions/permissions.service';
import { STANDARDS } from '../standards/standards.registry';
import { CATALOG_DOMAINS } from './catalog.data';
import { PublicCatalogService } from './public-catalog.service';
import { LeadsService, esc } from './leads.service';
import { CreateLeadDto } from './leads.dto';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { PublicCatalogController, LeadsAdminController } from './public-catalog.controller';

describe('product catalog (what the website may promise)', () => {
  const standards = CATALOG_DOMAINS.flatMap(d => d.standards);

  it('lists every checklist standard of the generic engine as available', () => {
    for (const s of STANDARDS) {
      const entry = standards.find(x => x.appPath === `/standards/${s.key}`);
      expect(entry).toBeDefined();
      expect(entry!.status).toBe('available');
    }
  });

  it('only references real permission modules', () => {
    for (const d of CATALOG_DOMAINS) {
      for (const m of d.modules) expect((ALL_MODULES as readonly string[]).includes(m)).toBe(true);
    }
  });

  it('has unique domain ids and website numbers', () => {
    const ids = CATALOG_DOMAINS.map(d => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    const numbers = CATALOG_DOMAINS.map(d => d.number).filter(Boolean);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers).toHaveLength(10);
  });

  it('explains every non-available standard', () => {
    for (const s of standards.filter(x => x.status === 'partial')) expect(s.note).toBeTruthy();
  });

  it('keeps the roadmap honest: EU Taxonomy is not claimed as available', () => {
    expect(standards.find(s => s.name.includes('Taxonomia'))?.status).toBe('roadmap');
  });

  it('exposes only public fields (no internal paths or module keys)', () => {
    const out = new PublicCatalogService().get();
    const json = JSON.stringify(out);
    expect(json).not.toContain('appPath');
    expect(json).not.toContain('"modules"');
    expect(out.totals.domains).toBe(CATALOG_DOMAINS.length);
    expect(out.totals.standardsAvailable).toBeGreaterThan(20);
    expect(out.totals.standardsRoadmap).toBeGreaterThanOrEqual(1);
  });
});

// The website shows, on each governance card, the same icon the app's menu shows. The catalog is the single
// source of those icons (icon = lucide name in kebab-case, color = hex of the Tailwind 600 shade of the menu).
describe('product catalog: governance icons (same as the app menu)', () => {
  // Catalog domain id -> key of the domain in useNavModel() (frontend/src/components/layout/).
  // 'audit' has no governance block in the menu: it is the "Audit & Assurance" domain (indigo) of the Manage section.
  const MENU_KEY: Record<string, string> = {
    security: 'security', privacy: 'privacy', ai: 'ai', ethics: 'ethics', people: 'workforce',
    'third-parties': 'thirdparty', esg: 'esg', quality: 'quality', audit: 'audit',
    'regulatory-change': 'regulatory', resilience: 'resilience',
  };
  // Tailwind v3 palette, shade 600 (what `bg-<colour>-600` renders as).
  const TAILWIND_600: Record<string, string> = {
    blue: '#2563eb', purple: '#9333ea', violet: '#7c3aed', orange: '#ea580c', green: '#16a34a', teal: '#0d9488',
    emerald: '#059669', amber: '#d97706', cyan: '#0891b2', pink: '#db2777', indigo: '#4f46e5',
  };
  // The only icons the website cards may use. Adding one needs the same icon in the menu.
  const ALLOWED_ICONS = [
    'shield-check', 'eye', 'brain', 'scale', 'briefcase', 'building-2', 'leaf', 'clipboard-list', 'shield',
    'calendar-days', 'shield-alert',
  ];
  const kebab = (pascal: string) => pascal.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase();

  const frontend = join(__dirname, '..', '..', '..', 'frontend');
  // useNavModel() lives in the menu's folder (sidebar.tsx, or nav-model.ts after the split): read every file there,
  // so moving the model between files does not silently switch the parity check off.
  const layout = join(frontend, 'src', 'components', 'layout');
  const lucideIcons = join(frontend, 'node_modules', 'lucide-react', 'dist', 'esm', 'icons');

  it('gives every domain a lucide icon from the allowed list and a hex colour', () => {
    for (const d of CATALOG_DOMAINS) {
      expect(ALLOWED_ICONS).toContain(d.icon);
      expect(d.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(Object.values(TAILWIND_600)).toContain(d.color);
    }
  });

  it('does not repeat an icon between domains (each governance is recognisable by its icon)', () => {
    const icons = CATALOG_DOMAINS.map(d => d.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('maps every catalog domain to a menu domain', () => {
    expect(Object.keys(MENU_KEY).sort()).toEqual(CATALOG_DOMAINS.map(d => d.id).sort());
  });

  it('serves icon and colour on the public endpoint, keeping the previous fields', () => {
    const out = new PublicCatalogService().get();
    for (const d of out.domains) {
      expect(d.icon).toBeTruthy();
      expect(d.color).toBeTruthy();
      expect(d.id && d.name && d.tagline && d.standards && d.capabilities).toBeTruthy();
    }
  });

  // The checks below read the frontend sources; they are skipped where the frontend is not in the checkout.
  const withFrontend = existsSync(layout) ? it : it.skip;

  withFrontend('uses exactly the icon and colour of the menu (useNavModel)', () => {
    const src = readdirSync(layout).filter(f => /\.tsx?$/.test(f)).map(f => readFileSync(join(layout, f), 'utf8')).join('\n');
    const menu = new Map<string, { icon: string; color: string }>();
    const re = /key:\s*'([\w-]+)',\s*label:\s*[^,]+,\s*icon:\s*(\w+),\s*color:\s*'bg-([a-z]+)-600 text-white'/g;
    for (let m = re.exec(src); m; m = re.exec(src)) menu.set(m[1], { icon: kebab(m[2]), color: TAILWIND_600[m[3]] });
    expect(menu.size).toBeGreaterThanOrEqual(CATALOG_DOMAINS.length);
    for (const d of CATALOG_DOMAINS) {
      const entry = menu.get(MENU_KEY[d.id]);
      expect({ id: d.id, found: !!entry }).toEqual({ id: d.id, found: true });
      expect({ id: d.id, icon: d.icon, color: d.color }).toEqual({ id: d.id, icon: entry!.icon, color: entry!.color });
    }
  });

  (existsSync(lucideIcons) ? it : it.skip)('only uses icons that exist in the installed lucide-react', () => {
    for (const d of CATALOG_DOMAINS) expect({ icon: d.icon, exists: existsSync(join(lucideIcons, `${d.icon}.mjs`)) }).toEqual({ icon: d.icon, exists: true });
  });
});

describe('public/backoffice route protection', () => {
  const isPublic = (target: object) => Reflect.getMetadata(IS_PUBLIC_KEY, target) === true;

  it('the website endpoints bypass the global JWT guard (the site has no session)', () => {
    expect(isPublic(PublicCatalogController)).toBe(true);
  });

  it('the backoffice leads endpoints stay behind login', () => {
    expect(isPublic(LeadsAdminController)).toBe(false);
  });
});

describe('LeadsService', () => {
  const base: CreateLeadDto = { type: 'DEMO', name: 'Ana Silva', email: 'Ana@Empresa.PT', consent: true };
  let prisma: any;
  let mail: any;
  let config: any;
  let svc: LeadsService;

  beforeEach(() => {
    prisma = {
      productLead: {
        create: jest.fn(async ({ data }: any) => ({ id: 'l1', ...data, company: data.company ?? null, message: data.message ?? null })),
        findMany: jest.fn(async () => []),
        groupBy: jest.fn(async () => [{ status: 'NEW', _count: { _all: 2 } }]),
        findUnique: jest.fn(async () => ({ id: 'l1' })),
        update: jest.fn(async ({ data }: any) => ({ id: 'l1', ...data })),
      },
    };
    mail = { sendNotification: jest.fn(async () => undefined) };
    config = { get: jest.fn(() => 'vendas@icomply.pt') };
    svc = new LeadsService(prisma, mail, config);
  });

  it('refuses a submission without consent', async () => {
    await expect(svc.create({ ...base, consent: false })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.productLead.create).not.toHaveBeenCalled();
  });

  it('drops honeypot hits silently with the same response', async () => {
    const out = await svc.create({ ...base, website: 'http://spam.example' });
    expect(out).toEqual({ received: true });
    expect(prisma.productLead.create).not.toHaveBeenCalled();
  });

  it('stores a lead with a normalised email and consent timestamp', async () => {
    const out = await svc.create({ ...base, domains: [' ESG ', ''] });
    expect(out).toEqual({ received: true });
    const data = prisma.productLead.create.mock.calls[0][0].data;
    expect(data.email).toBe('ana@empresa.pt');
    expect(data.domains).toEqual(['ESG']);
    expect(data.consentAt).toBeInstanceOf(Date);
  });

  it('a feature request needs a description', async () => {
    await expect(svc.create({ ...base, type: 'FEATURE_REQUEST' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('notifies the sales mailbox with escaped content', async () => {
    await svc.create({ ...base, message: '<script>alert(1)</script>' });
    await new Promise(r => setImmediate(r));
    expect(mail.sendNotification).toHaveBeenCalledTimes(1);
    const [to, , body] = mail.sendNotification.mock.calls[0];
    expect(to).toBe('vendas@icomply.pt');
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;script&gt;');
  });

  it('does not lose the lead when the notification fails', async () => {
    mail.sendNotification.mockRejectedValue(new Error('smtp down'));
    await expect(svc.create(base)).resolves.toEqual({ received: true });
    expect(prisma.productLead.create).toHaveBeenCalled();
  });

  it('skips the notification when no mailbox is configured', async () => {
    config.get.mockReturnValue(undefined);
    await svc.create(base);
    await new Promise(r => setImmediate(r));
    expect(mail.sendNotification).not.toHaveBeenCalled();
  });

  it('ignores unknown filter values when listing', async () => {
    await svc.list({ status: 'HACK', type: 'DEMO' });
    expect(prisma.productLead.findMany.mock.calls[0][0].where).toEqual({ type: 'DEMO' });
  });

  it('updates only status and notes', async () => {
    await svc.update('l1', { status: 'CONTACTED', notes: 'ligar' });
    expect(prisma.productLead.update.mock.calls[0][0].data).toEqual({ status: 'CONTACTED', notes: 'ligar' });
    prisma.productLead.findUnique.mockResolvedValue(null);
    await expect(svc.update('x', { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('erasure and retention (GDPR)', () => {
    const old = (id: string, email: string) => ({ id, email });

    beforeEach(() => {
      prisma.productLead.delete = jest.fn().mockResolvedValue({});
      prisma.productLead.deleteMany = jest.fn(async ({ where }: any) => ({ count: where.id ? where.id.in.length : 2 }));
      prisma.user = { findMany: jest.fn().mockResolvedValue([]) };
      prisma.orgContact = { findMany: jest.fn().mockResolvedValue([]) };
    });

    it('erases one lead, or every lead of an email, on request', async () => {
      expect(await svc.remove('l1')).toEqual({ deleted: 1 });
      prisma.productLead.findUnique.mockResolvedValue(null);
      await expect(svc.remove('x')).rejects.toBeInstanceOf(NotFoundException);
      expect(await svc.removeByEmail('  Ana@Empresa.PT ')).toEqual({ deleted: 2 });
      expect(prisma.productLead.deleteMany.mock.calls[0][0].where).toEqual({ email: 'ana@empresa.pt' });
      await expect(svc.removeByEmail('not-an-email')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('purges leads whose last activity is older than 24 months', async () => {
      prisma.productLead.findMany = jest.fn().mockResolvedValue([old('a', 'a@x.pt'), old('b', 'b@x.pt')]);
      const now = new Date('2026-10-02T03:15:00Z');
      expect(await svc.purgeExpired(now)).toBe(2);
      const cutoff = prisma.productLead.findMany.mock.calls[0][0].where.updatedAt.lt as Date;
      expect(cutoff.toISOString().slice(0, 10)).toBe('2024-10-02');
      expect(prisma.productLead.deleteMany.mock.calls[0][0].where).toEqual({ id: { in: ['a', 'b'] } });
    });

    it('keeps leads whose email is a registered user or an organisation contact (customer / free user)', async () => {
      prisma.productLead.findMany = jest.fn().mockResolvedValue([old('a', 'a@x.pt'), old('b', 'B@x.pt'), old('c', 'c@x.pt')]);
      prisma.user.findMany.mockResolvedValue([{ email: 'a@x.pt' }]);
      prisma.orgContact.findMany.mockResolvedValue([{ email: 'b@X.pt' }]);
      expect(await svc.purgeExpired()).toBe(1);
      expect(prisma.productLead.deleteMany.mock.calls[0][0].where).toEqual({ id: { in: ['c'] } });
      expect(prisma.user.findMany.mock.calls[0][0].where.status).toEqual({ not: 'DELETED' });
    });

    it('does nothing (and never loops forever) when everything old is still related', async () => {
      prisma.productLead.findMany = jest.fn().mockResolvedValue([old('a', 'a@x.pt')]);
      prisma.user.findMany.mockResolvedValue([{ email: 'a@x.pt' }]);
      expect(await svc.purgeExpired()).toBe(0);
      expect(prisma.productLead.deleteMany).not.toHaveBeenCalled();
      expect(prisma.productLead.findMany).toHaveBeenCalledTimes(1);
    });

    it('pages past retained rows so later expired leads are still found', async () => {
      const page1 = Array.from({ length: 500 }, (_, i) => old('k' + i, 'rel' + i + '@x.pt'));
      prisma.user.findMany.mockImplementation(async ({ where }: any) => where.email.in.filter((e: string) => e.startsWith('rel')).map((email: string) => ({ email })));
      prisma.productLead.findMany = jest.fn().mockResolvedValueOnce(page1).mockResolvedValueOnce([old('z', 'gone@x.pt')]);
      expect(await svc.purgeExpired()).toBe(1);
      expect(prisma.productLead.findMany.mock.calls[1][0].skip).toBe(500);
    });
  });

  it('escapes html', () => {
    expect(esc(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
});
