import { LayoutDashboard, CheckSquare, AlertTriangle, Shield, BookOpen, Wrench } from 'lucide-react';

/**
 * Areas of the rail layout. The GOVERNANCE areas are not listed here: each governance of the classic menu is its
 * own area, with the same name, icon, colour and pages, taken from useNavModel() (sidebar.tsx). What is here are
 * the cross-cutting areas around them, grouped by what the person wants to do.
 * An entry of the menu that is in neither shows up under "Outros", so nothing gets lost.
 */
export interface NavAreaDef {
  key: string;
  label: string;
  icon: React.ElementType;
  groups: { label?: string; hrefs: string[] }[];
}

/** Shown above the governances. */
export const AREAS_BEFORE: NavAreaDef[] = [
  {
    key: 'home', label: 'Início', icon: LayoutDashboard,
    groups: [{ hrefs: ['/dashboard', '/diagnostic', '/approvals', '/portfolio'] }],
  },
  {
    key: 'work', label: 'O meu trabalho', icon: CheckSquare,
    groups: [
      { hrefs: ['/tasks', '/action-plans', '/projects', '/intake'] },
      { label: 'Organização', hrefs: ['/raci', '/itsm', '/reports/time-report'] },
    ],
  },
  {
    key: 'risk', label: 'Riscos e controlos', icon: AlertTriangle,
    groups: [
      { label: 'Riscos e evidências', hrefs: ['/risks', '/evidence', '/compliance-monitor'] },
      { label: 'Controlos', hrefs: ['/unified-controls', '/governance/controls', '/governance/framework-map', '/governance/gaps'] },
    ],
  },
  {
    key: 'audit', label: 'Auditoria', icon: Shield,
    groups: [
      { hrefs: ['/audits', '/capa', '/auditor-sessions'] },
      { label: 'Modelos', hrefs: ['/audit-templates', '/program-templates'] },
    ],
  },
];

/** Shown below the governances. */
export const AREAS_AFTER: NavAreaDef[] = [
  {
    key: 'docs', label: 'Documentos e relatórios', icon: BookOpen,
    groups: [
      { label: 'Documentos', hrefs: ['/policies', '/quality/documents', '/signatures'] },
      { label: 'Relatórios', hrefs: ['/reports', '/board-reports', '/management-body'] },
    ],
  },
  {
    key: 'tools', label: 'Ferramentas', icon: Wrench,
    groups: [
      { hrefs: ['/ai-assistant', '/automation', '/integrations', '/excel-import', '/iguard', '/academy', '/client-hub'] },
      { label: 'Plataforma', hrefs: ['/backoffice/licensing', '/backoffice/feature-flags', '/backoffice/leads', '/backoffice/legal', '/backoffice/kyc-terms', '/admin/support'] },
    ],
  },
];

/** Pages the classic menu keeps elsewhere that belong with a governance (by the domain's key). */
export const GOVERNANCE_EXTRAS: Record<string, string[]> = {
  ai: ['/ai-tools'],
  regulatory: ['/regulatory-feed', '/governance/obligations'],
};

/** The entry that matches the current page: the longest href wins ('/nis2/incidents' over '/nis2'). */
export function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter(h => !h.includes('?') && (pathname === h || pathname.startsWith(h + '/')))
    .sort((a, b) => b.length - a.length)[0];
}
