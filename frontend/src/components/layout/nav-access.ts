import type { NavLeaf, NavSection } from './nav-model';

/*
 * What each page of the menu asks of the person's ROLE, mirroring the @RequireModule / @Roles rules of the API.
 * An entry the role cannot open leaves the menu. The plan is a different rule: an entry closed by the plan stays,
 * with a lock, because it shows what can be bought.
 * Pure (no React): the app and scripts/check-nav-parity.mjs run it. The check fails for a page that is in
 * neither list below, so a new page has to say who may open it.
 */

/** Any one of the permission modules (read, or write with `level: 2`), or one of the roles. */
export type NavNeed = { modules: string[]; level?: 2 } | { roles: string[] };

const of = (...modules: string[]): NavNeed => ({ modules });

/** A controlled document belongs to a standard, and each standard has its module (document-standards.ts). */
const DOCUMENT_MODULES = [
  'quality', 'environment', 'workforce', 'soa', 'bcp', 'antiBribery', 'iso27701', 'aiGovernance', 'itsm', 'vendors', 'policies',
];

export const PAGE_NEEDS: Record<string, NavNeed> = {
  '/diagnostic': of('diagnostic'),
  '/tasks': of('tasks'),
  '/reports/time-report': of('tasks'),
  '/risks': of('risks'),
  '/projects': of('projects'),
  '/portfolio': of('projects'),
  '/program-templates': of('projects'),
  '/itsm': of('itsm'),
  '/vulnerabilities': of('itsm'),
  '/standards/ISO_20000': of('itsm'),
  '/evidence': of('evidence'),
  '/audits': of('audits'),
  '/audit-templates': of('audits'),
  '/auditor-sessions': of('audits'),
  '/capa': of('capa'),
  '/action-plans': of('capa'),
  '/policies': of('policies'),
  '/quality/documents': of(...DOCUMENT_MODULES),
  '/quality/documents?standard=ISO_14001': of('environment'),
  '/reports': of('reports'),
  '/unified-controls': of('soa'),
  '/governance/controls': of('soa'),
  '/governance/framework-map': of('soa'),
  '/governance/gaps': of('soa'),
  '/governance/obligations': of('soa'),
  '/soa': of('soa'),
  '/nis2': of('nis2'),
  '/nis2/incidents': of('nis2'),
  '/dora': of('dora'),
  '/dora/register': of('dora'),
  '/soc2': of('soc2'),
  '/cis': of('cis'),
  '/tisax': of('tisax'),
  '/gdpr': of('gdpr'),
  '/iso27701': of('iso27701'),
  '/standards/ISO_27018': of('iso27701'),
  '/ai-governance': of('aiGovernance'),
  '/fria': of('aiGovernance'),

  '/ai-labelling': of('aiGovernance'),
  '/standards/NIST_AI_RMF': of('aiGovernance'),
  '/standards/ISO_23894': of('aiGovernance'),
  '/denuncias': of('denuncias'),
  '/aml': of('aml'),
  '/identity-verification': of('aml'),
  '/anti-bribery': of('antiBribery'),
  '/hr-compliance': of('hrCompliance'),
  '/workforce': of('workforce'),
  '/vendors': of('vendors'),
  '/standards/ISO_27036': of('vendors'),
  '/esg': of('esg'),
  '/environment': of('environment'),
  '/business-continuity': of('bcp'),
  '/quality': of('quality'),
  '/standards/ISO_22000': of('quality'),
  '/standards/ISO_13485': of('quality'),
  '/regulatory-change': of('regulatoryChange'),
  '/regulatory-feed': of('regulatoryChange'),
  '/management-body': of('governance'),
  '/client-hub': of('trustCenter'),
  '/automation': of('automation'),
  '/iguard': of('iguard'),
  '/excel-import': of('excelImport'),
  // every request of the assistant and of the AI tools needs write access to it
  '/ai-assistant': { modules: ['aiAssistant'], level: 2 },
  '/ai-tools': { modules: ['aiAssistant'], level: 2 },
  // the stored integrations carry credentials: administrators only
  '/integrations': { roles: ['ADMIN', 'SUPER_ADMIN'] },
};

/**
 * Pages every role may open. Some have no module rule in the API; /signatures and /approvals hold what waits for
 * the person, whatever the role; the backoffice and the support desk are already limited in nav-model.ts.
 */
export const OPEN_PAGES = [
  '/dashboard', '/signatures', '/approvals', '/raci', '/intake', '/board-reports', '/compliance-monitor', '/academy',
  '/backoffice/licensing', '/backoffice/feature-flags', '/backoffice/leads', '/backoffice/legal', '/backoffice/kyc-terms', '/backoffice/ai-billing',
  '/admin/support',
];

export interface NavPerson {
  role?: string;
  /** The answer of /permissions/me. Absent while it loads or if it cannot be read. */
  permissions?: Record<string, number>;
}

/**
 * Only an explicit answer closes a page: while the permissions are not known the entry stays, and the server
 * refuses what it must.
 */
export function mayOpen(href: string, { role, permissions }: NavPerson): boolean {
  const need = PAGE_NEEDS[href];
  if (!need) return true;
  if ('roles' in need) return !role || need.roles.includes(role);
  if (!permissions) return true;
  return need.modules.some((m) => permissions[m] === undefined || permissions[m] >= (need.level ?? 1));
}

/** The menu without the entries the role cannot open, and without the groups that stay empty. */
export function visibleByRole(sections: NavSection[], person: NavPerson) {
  const keep = (items: NavLeaf[]) => items.filter((i) => mayOpen(i.href, person));
  const visible = sections
    .map((s): NavSection => ({
      ...s,
      items: s.items && keep(s.items),
      domains: s.domains?.map((d) => ({ ...d, items: keep(d.items) })).filter((d) => d.items.length),
    }))
    .filter((s) => (s.items?.length ?? 0) > 0 || (s.domains?.length ?? 0) > 0);
  const allNavItems: NavLeaf[] = visible.flatMap((s) => s.items ?? (s.domains ?? []).flatMap((d) => d.items));
  return { sections: visible, allNavItems };
}
