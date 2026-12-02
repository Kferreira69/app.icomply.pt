import {
  LayoutDashboard, CheckSquare, AlertTriangle, Shield, ShieldCheck, Brain, Scale,
  ClipboardList, BookOpen, CalendarDays, Wrench,
} from 'lucide-react';

/**
 * Regrouping of the menu for the rail layout: by what the person wants to do, not by how the modules were built.
 * Only the grouping lives here. Labels, icons, plans and who may see each entry come from useNavModel()
 * (sidebar.tsx). An entry that exists there but is missing here shows up under "Outros", so nothing gets lost.
 */
export interface NavAreaDef {
  key: string;
  label: string;
  icon: React.ElementType;
  groups: { label?: string; hrefs: string[] }[];
}

export const NAV_AREAS: NavAreaDef[] = [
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
  {
    key: 'security', label: 'Segurança e privacidade', icon: ShieldCheck,
    groups: [
      { label: 'Segurança', hrefs: ['/soa', '/nis2', '/nis2/incidents', '/dora', '/dora/register', '/soc2', '/cis', '/tisax', '/standards/ISO_20000'] },
      { label: 'Privacidade', hrefs: ['/gdpr', '/iso27701', '/standards/ISO_27018'] },
      { label: 'Continuidade', hrefs: ['/business-continuity'] },
    ],
  },
  {
    key: 'ai', label: 'Governação de IA', icon: Brain,
    groups: [{ hrefs: ['/ai-governance', '/standards/NIST_AI_RMF', '/standards/ISO_23894', '/ai-tools'] }],
  },
  {
    key: 'ethics', label: 'Ética, pessoas e terceiros', icon: Scale,
    groups: [
      { label: 'Ética e AML', hrefs: ['/denuncias', '/aml', '/identity-verification', '/anti-bribery'] },
      { label: 'Pessoas', hrefs: ['/hr-compliance', '/workforce'] },
      { label: 'Terceiros', hrefs: ['/vendors', '/standards/ISO_27036'] },
    ],
  },
  {
    key: 'quality', label: 'Qualidade e ambiente', icon: ClipboardList,
    groups: [
      { label: 'Qualidade', hrefs: ['/quality', '/standards/ISO_22000', '/standards/ISO_13485'] },
      { label: 'Ambiente e ESG', hrefs: ['/esg', '/environment', '/quality/documents?standard=ISO_14001'] },
    ],
  },
  {
    key: 'docs', label: 'Documentos e relatórios', icon: BookOpen,
    groups: [
      { label: 'Documentos', hrefs: ['/policies', '/quality/documents'] },
      { label: 'Relatórios', hrefs: ['/reports', '/board-reports', '/management-body'] },
    ],
  },
  {
    key: 'regulation', label: 'Regulação', icon: CalendarDays,
    groups: [{ hrefs: ['/regulatory-change', '/regulatory-feed', '/governance/obligations'] }],
  },
  {
    key: 'tools', label: 'Ferramentas', icon: Wrench,
    groups: [
      { hrefs: ['/ai-assistant', '/automation', '/integrations', '/excel-import', '/iguard', '/academy', '/client-hub'] },
      { label: 'Plataforma', hrefs: ['/backoffice/licensing', '/backoffice/feature-flags', '/backoffice/leads', '/backoffice/kyc-terms', '/admin/support'] },
    ],
  },
];

/** The entry that matches the current page: the longest href wins ('/nis2/incidents' over '/nis2'). */
export function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter(h => !h.includes('?') && (pathname === h || pathname.startsWith(h + '/')))
    .sort((a, b) => b.length - a.length)[0];
}
