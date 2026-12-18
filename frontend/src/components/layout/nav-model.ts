import {
  LayoutDashboard, ClipboardCheck, FolderOpen, CheckSquare,
  AlertTriangle, FileText, Shield, AlertCircle, BarChart2, Database,
  Settings, Upload,
  BookOpen, ShieldCheck, Network, Building2, FileCheck2, FileSignature,
  Activity, MessageSquareWarning, Bot, Brain,
  Briefcase, Scale, Users, Layers, Zap, ScrollText, Inbox, UserCheck, LifeBuoy,
  GitMerge, Eye, Leaf, ShieldAlert, Award, Car,
  HardHat, ClipboardList, CalendarDays, Handshake, Rss,
  Grid3X3, GanttChart, BookTemplate, Plug2, GraduationCap,
  Flag, Recycle, Bug, Tag,
} from 'lucide-react';
import { splitDisabled } from '@/lib/nav-flags';

/*
 * The model of the menu: the single source of the entries (labels, icons, plans, role rules).
 * It is pure (no React, no stores), so the same code runs in the app and in scripts/check-nav-parity.mjs.
 * The hook that feeds it with the user, the flags and the support counter is in use-nav-model.ts.
 */

export interface NavLeaf  { href: string; label: string; icon: React.ElementType; badge?: string; pro?: boolean; flagKey?: string;
  /** Key of the access rule when it is not the plan flag (see licensing/entitlements.ts on the server). */
  feature?: string; }
export interface NavDomain { key: string; label: string; icon: React.ElementType; color: string; items: NavLeaf[]; }
export interface NavSection {
  label?: string;
  key?: string;
  type: 'domains' | 'flat' | 'flat-overflow';
  domains?: NavDomain[];
  items?: NavLeaf[];
  overflowAfter?: number;
  fixed?: boolean;
}

export const PLAN_RANK: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, ENTERPRISE: 3 };
export const PLAN_LABEL: Record<string, string> = { STARTER: 'Starter', PROFESSIONAL: 'Professional', ENTERPRISE: 'Enterprise', FREE: 'Free' };
export const PLAN_BADGE: Record<string, string> = { STARTER: 'STR', PROFESSIONAL: 'PRO', ENTERPRISE: 'ENT', FREE: '' };

export type NavT = (key: string, values?: Record<string, string | number>) => string;

export interface NavContext {
  /** Super-admin of the platform's own organisation: sees the backoffice pages. */
  isCCAdmin: boolean;
  /** SUPPORT role: answers tickets and sees nothing else. */
  isSupportAgent: boolean;
  /** Support agents and platform admins: see the support desk. */
  isSupportStaff: boolean;
  /** Open + in-progress tickets, shown as a badge. */
  supportWaiting: number;
}

export function buildNavModel(t: NavT, ctx: NavContext, flagsMap: Record<string, string>) {
  const { isCCAdmin, isSupportAgent, isSupportStaff, supportWaiting } = ctx;

  const supportItem: NavLeaf = {
    href: '/admin/support', label: t('item.supportTickets'), icon: LifeBuoy,
    badge: supportWaiting > 0 ? String(supportWaiting) : undefined,
  };

  const INTELLIGENCE_ITEMS: NavLeaf[] = [
    { href: '/approvals',          label: t('item.approvals'),         icon: CheckSquare },
    { href: '/portfolio',          label: t('item.portfolio'),         icon: LayoutDashboard, flagKey: 'portfolio' },
    { href: '/raci',               label: t('item.raci'),              icon: Grid3X3,         flagKey: 'raci' },
    { href: '/intake',             label: t('item.intakeForms'),       icon: ClipboardList },
    { href: '/action-plans',       label: t('item.actionPlans'),       icon: GanttChart },
    { href: '/board-reports',      label: t('item.boardReports'),      icon: BarChart2,        flagKey: 'board_reports' },
    { href: '/program-templates',  label: t('item.programTemplates'),  icon: BookTemplate,    flagKey: 'program_templates' },
    { href: '/automation',         label: t('item.automation'),        icon: Zap,             flagKey: 'automation' },
    { href: '/compliance-monitor', label: t('item.complianceMonitor'), icon: Activity,        flagKey: 'compliance_monitor' },
    { href: '/regulatory-feed',    label: t('item.regulatoryFeed'),    icon: Rss,             flagKey: 'regulatory_change' },
    { href: '/management-body',    label: t('item.managementBody'),    icon: Users,           flagKey: 'management_body' },
    { href: '/auditor-sessions',   label: t('item.auditorSessions'),   icon: ShieldCheck,     flagKey: 'auditor_sessions' },
    { href: '/client-hub',         label: t('item.clientHub'),         icon: Building2,       flagKey: 'client_hub' },
    { href: '/ai-tools',           label: t('item.aiTools'),           icon: Brain,           flagKey: 'ai_tools' },
    { href: '/audit-templates',    label: t('item.auditTemplates'),    icon: ClipboardList,   flagKey: 'audit_templates' },
    { href: '/integrations',       label: t('item.integrations'),      icon: Plug2,           flagKey: 'integrations' },
    { href: '/iguard',             label: 'iGuard',                    icon: ShieldAlert,     flagKey: 'iguard' },
    { href: '/academy',            label: t('item.academy'),           icon: GraduationCap },
  ];

  const allSections: NavSection[] = [
    {
      key: 'top',
      fixed: true,
      type: 'flat',
      items: [
        { href: '/dashboard',   label: t('dashboard'),  icon: LayoutDashboard },
        { href: '/diagnostic', label: t('diagnostic'), icon: ClipboardCheck, flagKey: 'diagnostic' },
        { href: '/tasks',       label: t('tasks'),       icon: CheckSquare,   flagKey: 'tasks' },
        { href: '/risks',       label: t('risks'),       icon: AlertTriangle, flagKey: 'risks_basic' },
      ],
    },
    {
      key: 'gerir',
      type: 'domains',
      label: t('section.manage'),
      domains: [
        {
          key: 'projects', label: t('projectsTasks'), icon: FolderOpen, color: 'bg-sky-600 text-white',
          items: [
            { href: '/projects', label: t('projects'),      icon: FolderOpen, flagKey: 'projects' },
            { href: '/itsm',     label: t('item.itsm'), icon: Settings,   flagKey: 'itsm' },
          ],
        },
        {
          key: 'risk', label: t('riskEvidence'), icon: AlertTriangle, color: 'bg-yellow-600 text-white',
          items: [
            { href: '/evidence', label: t('evidence'), icon: FileText, flagKey: 'evidence' },
          ],
        },
        {
          key: 'audit', label: t('auditAssurance'), icon: Shield, color: 'bg-indigo-600 text-white',
          items: [
            { href: '/audits', label: t('audits'), icon: Shield,        flagKey: 'audits' },
            { href: '/capa',   label: t('capa'),   icon: AlertCircle,   flagKey: 'capa' },
          ],
        },
        {
          key: 'governance', label: t('policiesReports'), icon: BookOpen, color: 'bg-gray-600 text-white',
          items: [
            { href: '/policies',            label: t('policies'),         icon: BookOpen,  flagKey: 'policies' },
            { href: '/quality/documents',   label: t('item.documentManagement'), icon: FileText },
            { href: '/signatures',          label: t('item.signatures'),      icon: FileSignature },
            { href: '/reports',            label: t('reports'),          icon: BarChart2, flagKey: 'reports' },
            { href: '/reports/time-report', label: t('item.timeReport'), icon: BarChart2, flagKey: 'reports' },
          ],
        },
        {
          key: 'controls', label: t('unifiedControls'), icon: GitMerge, color: 'bg-rose-600 text-white',
          items: [
            { href: '/unified-controls',         label: t('item.unifiedLibrary'),    icon: Layers,  flagKey: 'unified_controls' },
            { href: '/governance/controls',      label: t('item.controlLibrary'),    icon: Layers, flagKey: 'unified_controls' },
            { href: '/governance/framework-map', label: t('item.frameworkMap'),      icon: GitMerge, flagKey: 'unified_controls' },
            { href: '/governance/gaps',          label: t('item.gapImpact'),         icon: Zap, flagKey: 'unified_controls' },
            { href: '/governance/obligations',   label: t('item.regulatoryHorizon'), icon: ScrollText, flagKey: 'unified_controls' },
          ],
        },
      ],
    },
    {
      key: 'conformidade',
      type: 'domains',
      label: t('section.compliance'),
      domains: [
        {
          key: 'security', label: t('securityGovernance'), icon: ShieldCheck, color: 'bg-blue-600 text-white',
          items: [
            { href: '/soa',            label: t('item.soa'),               icon: FileCheck2,   flagKey: 'audits', feature: 'soa' },
            { href: '/nis2',           label: t('item.nis2'),              icon: Network,      flagKey: 'nis2' },
            { href: '/nis2/incidents', label: `↳ ${t('item.nis2Incidents')}`, icon: AlertTriangle,flagKey: 'nis2' },
            { href: '/dora',           label: t('item.dora'),              icon: Activity,     flagKey: 'dora' },
            { href: '/dora/register',  label: `↳ ${t('item.doraRegister')}`, icon: Database,     flagKey: 'dora' },
            { href: '/soc2',           label: t('item.soc2'),              icon: Award,        flagKey: 'soc2' },
            { href: '/cis',            label: 'CIS Controls v8',           icon: Shield,       flagKey: 'cis' },
            { href: '/vulnerabilities', label: t('item.vulnerabilities'),   icon: Bug },
            { href: '/tisax',          label: 'TISAX — VDA ISA',           icon: Car,          flagKey: 'tisax' },
            { href: '/standards/ISO_20000', label: t('item.iso20000'), icon: FileCheck2 },
          ],
        },
        {
          key: 'privacy', label: t('privacyGovernance'), icon: Eye, color: 'bg-purple-600 text-white',
          items: [
            { href: '/gdpr',     label: t('item.gdpr'), icon: ShieldCheck, flagKey: 'gdpr_basic', feature: 'dsar_requests' },
            { href: '/iso27701', label: 'ISO 27701 — PIMS',    icon: Eye,         flagKey: 'iso27701' },
            { href: '/standards/ISO_27018', label: t('item.iso27018'), icon: FileCheck2 },
          ],
        },
        {
          key: 'ai', label: t('aiGovernanceDomain'), icon: Brain, color: 'bg-violet-600 text-white',
          items: [
            { href: '/ai-governance', label: t('item.aiAct'), icon: Brain, flagKey: 'ai_governance' },
            { href: '/fria', label: t('item.fria'), icon: Scale, flagKey: 'ai_governance', feature: 'fria' },
            { href: '/ai-labelling', label: t('item.aiLabelling'), icon: Tag, flagKey: 'ai_governance', feature: 'ai_labelling' },
            { href: '/standards/NIST_AI_RMF', label: 'NIST AI RMF', icon: FileCheck2 },
            { href: '/standards/ISO_23894', label: t('item.iso23894'), icon: FileCheck2 },
          ],
        },
        {
          key: 'ethics', label: t('ethicsSpeak'), icon: Scale, color: 'bg-orange-600 text-white',
          items: [
            { href: '/denuncias',    label: t('denuncias'),             icon: MessageSquareWarning, flagKey: 'whistleblow', feature: 'whistleblow_reports' },
            { href: '/aml',          label: t('item.aml'),               icon: Scale,     flagKey: 'aml' },
            { href: '/identity-verification', label: t('item.identityVerification'), icon: UserCheck, flagKey: 'aml', feature: 'identity_verification' },
            { href: '/anti-bribery', label: t('item.antiBribery'),       icon: Handshake, flagKey: 'anti_bribery' },
          ],
        },
        {
          key: 'workforce', label: t('workforceGovernance'), icon: Briefcase, color: 'bg-green-600 text-white',
          items: [
            { href: '/hr-compliance', label: t('hrCompliance'),            icon: Briefcase, flagKey: 'hr_compliance' },
            { href: '/workforce',     label: t('item.iso45001'),          icon: HardHat,   flagKey: 'workforce' },
          ],
        },
        {
          key: 'thirdparty', label: t('thirdPartyGovernance'), icon: Building2, color: 'bg-teal-600 text-white',
          items: [
            { href: '/vendors', label: t('vendors'), icon: Building2, flagKey: 'vendors' },
            { href: '/standards/ISO_27036', label: t('item.iso27036'), icon: FileCheck2 },
          ],
        },
        {
          key: 'esg', label: t('esgSustainability'), icon: Leaf, color: 'bg-emerald-600 text-white',
          items: [
            { href: '/esg', label: t('item.esg'), icon: Leaf, flagKey: 'esg' },
            // ISO 14001 is part of the ESG & Sustainability domain (not a domain of its own)
            { href: '/environment', label: t('item.iso14001'), icon: Recycle, flagKey: 'environment' },
            { href: '/quality/documents?standard=ISO_14001', label: t('item.iso14001Docs'), icon: FileText },
          ],
        },
        {
          key: 'resilience', label: t('resilienceContinuity'), icon: ShieldAlert, color: 'bg-amber-600 text-white',
          items: [{ href: '/business-continuity', label: 'ISO 22301 · BCP · DR', icon: ShieldAlert, flagKey: 'business_continuity' }],
        },
        {
          key: 'quality', label: t('qualityOps'), icon: ClipboardList, color: 'bg-cyan-600 text-white',
          items: [
            { href: '/quality', label: 'ISO 9001 · CAPA', icon: ClipboardList },
            { href: '/standards/ISO_22000', label: t('item.iso22000'), icon: FileCheck2 },
            { href: '/standards/ISO_13485', label: t('item.iso13485'), icon: FileCheck2 },
            { href: '/quality/documents', label: t('item.documentManagement'), icon: FileText },
          ],
        },
        {
          key: 'regulatory', label: t('regulatoryChangeDomain'), icon: CalendarDays, color: 'bg-pink-600 text-white',
          items: [{ href: '/regulatory-change', label: t('item.regulatoryCalendar'), icon: CalendarDays, flagKey: 'regulatory_change' }],
        },
      ],
    },
    {
      key: 'intelligence',
      type: 'flat-overflow',
      label: t('section.intelligence'),
      items: INTELLIGENCE_ITEMS,
      overflowAfter: 6,
    },
    {
      key: 'tools',
      type: 'flat',
      label: t('tools'),
      items: [
        { href: '/ai-assistant', label: t('aiAssistant'), icon: Bot,    flagKey: 'ai_assistant' },
        { href: '/excel-import', label: t('import'),      icon: Upload },
        ...(isCCAdmin ? [
          { href: '/backoffice/licensing',      label: t('backoffice'), icon: Layers },
          { href: '/backoffice/feature-flags',  label: t('item.featureFlags'), icon: Flag },
          { href: '/backoffice/leads',          label: t('item.leads'), icon: Inbox },
          { href: '/backoffice/legal',          label: t('item.legalNotices'), icon: FileText },
          { href: '/backoffice/kyc-terms',      label: t('item.kycTerms'), icon: UserCheck },
          { href: '/backoffice/ai-billing',     label: t('item.aiBilling'), icon: Bot },
        ] : []),
        ...(isSupportStaff ? [supportItem] : []),
      ],
    },
  ];

  // features switched off in the backoffice leave the menu
  const { sections, disabledHrefs } = splitDisabled<NavSection>(isSupportAgent
    ? [{ key: 'support', type: 'flat', label: t('section.support'), fixed: true, items: [supportItem] }]
    : allSections, flagsMap);

  const allNavItems: NavLeaf[] = sections.flatMap(s => {
    if (s.type === 'flat' || s.type === 'flat-overflow') return s.items ?? [];
    return (s.domains ?? []).flatMap(d => d.items);
  });

  return { sections, allNavItems, disabledHrefs };
}
