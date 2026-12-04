'use client';

import { useState, useEffect, useMemo } from 'react';
import { integrationHubApi } from '@/lib/api';
import {
  Plug2, Search, CheckCircle2, Circle, Settings2,
  Loader2, X, ExternalLink, Key, ChevronDown, ChevronUp,
  Shield, Users, Smartphone, Briefcase, Cloud, Code2,
  MessageSquare, Scale, BookOpen, Activity, Mail, Server,
  Star,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { integrationDescriptionsPt, type IntegrationDescriptions } from './descriptions.pt';
import { integrationDescriptionsEn } from './descriptions.en';
import { integrationDescriptionsEs } from './descriptions.es';
import { integrationDescriptionsFr } from './descriptions.fr';

const DESCRIPTIONS: Record<string, IntegrationDescriptions> = {
  pt: integrationDescriptionsPt, en: integrationDescriptionsEn, es: integrationDescriptionsEs, fr: integrationDescriptionsFr,
};
const useDescriptions = () => DESCRIPTIONS[useLocale()] ?? integrationDescriptionsPt;

// ─── Integration catalog ──────────────────────────────────────────────────────

type IntegrationEntry = {
  key: string;
  name: string;
  category: string;
  type: 'native' | 'truto';
  popular?: boolean;
};

const CATALOG: IntegrationEntry[] = [
  // IAM
  { key: 'okta', name: 'Okta', category: 'iam', type: 'truto', popular: true },
  { key: 'entra-id', name: 'Microsoft Entra ID', category: 'iam', type: 'native', popular: true },
  { key: 'google-workspace', name: 'Google Workspace', category: 'iam', type: 'truto', popular: true },
  { key: 'jumpcloud', name: 'JumpCloud', category: 'iam', type: 'truto' },
  { key: 'onelogin', name: 'OneLogin', category: 'iam', type: 'truto' },
  { key: 'duo', name: 'Duo Security', category: 'iam', type: 'truto' },
  { key: 'auth0', name: 'Auth0', category: 'iam', type: 'truto' },
  { key: 'aws-iam', name: 'AWS IAM', category: 'iam', type: 'truto' },
  { key: 'keycloak', name: 'Keycloak', category: 'iam', type: 'truto' },
  { key: 'cyberark', name: 'CyberArk', category: 'iam', type: 'truto' },
  { key: 'sailpoint', name: 'SailPoint', category: 'iam', type: 'truto' },
  { key: 'beyondtrust', name: 'BeyondTrust', category: 'iam', type: 'truto' },
  { key: 'hashicorp-vault', name: 'HashiCorp Vault', category: 'iam', type: 'truto' },
  { key: 'cloudflare-access', name: 'Cloudflare Access', category: 'iam', type: 'truto' },
  { key: 'zscaler', name: 'Zscaler', category: 'iam', type: 'truto' },
  { key: '1password', name: '1Password Teams', category: 'iam', type: 'truto' },
  { key: 'ping-identity', name: 'Ping Identity', category: 'iam', type: 'truto' },
  { key: 'forgerock', name: 'ForgeRock', category: 'iam', type: 'truto' },
  // MDM
  { key: 'jamf', name: 'Jamf Pro', category: 'mdm', type: 'truto', popular: true },
  { key: 'intune', name: 'Microsoft Intune', category: 'mdm', type: 'truto', popular: true },
  { key: 'kandji', name: 'Kandji', category: 'mdm', type: 'truto' },
  { key: 'workspace-one', name: 'VMware Workspace ONE', category: 'mdm', type: 'truto' },
  { key: 'mosyle', name: 'Mosyle', category: 'mdm', type: 'truto' },
  { key: 'addigy', name: 'Addigy', category: 'mdm', type: 'truto' },
  { key: 'simplemdm', name: 'SimpleMDM', category: 'mdm', type: 'truto' },
  { key: 'hexnode', name: 'Hexnode', category: 'mdm', type: 'truto' },
  { key: 'soti', name: 'SOTI MobiControl', category: 'mdm', type: 'truto' },
  { key: 'meraki-mdm', name: 'Cisco Meraki MDM', category: 'mdm', type: 'truto' },
  { key: 'esper', name: 'Esper', category: 'mdm', type: 'truto' },
  { key: 'miradore', name: 'Miradore', category: 'mdm', type: 'truto' },
  // HRIS
  { key: 'rippling', name: 'Rippling', category: 'hris', type: 'truto', popular: true },
  { key: 'bamboohr', name: 'BambooHR', category: 'hris', type: 'truto', popular: true },
  { key: 'workday', name: 'Workday', category: 'hris', type: 'truto' },
  { key: 'adp', name: 'ADP Workforce Now', category: 'hris', type: 'truto' },
  { key: 'sap-sf', name: 'SAP SuccessFactors', category: 'hris', type: 'truto' },
  { key: 'gusto', name: 'Gusto', category: 'hris', type: 'truto' },
  { key: 'hibob', name: 'HiBob', category: 'hris', type: 'truto' },
  { key: 'personio', name: 'Personio', category: 'hris', type: 'truto' },
  { key: 'paycor', name: 'Paycor', category: 'hris', type: 'truto' },
  { key: 'deel', name: 'Deel', category: 'hris', type: 'truto' },
  { key: 'remote', name: 'Remote', category: 'hris', type: 'truto' },
  { key: 'greenhouse', name: 'Greenhouse', category: 'hris', type: 'truto' },
  { key: 'lattice', name: 'Lattice', category: 'hris', type: 'truto' },
  // Ticketing
  { key: 'jira', name: 'Jira', category: 'ticketing', type: 'truto', popular: true },
  { key: 'linear', name: 'Linear', category: 'ticketing', type: 'truto' },
  { key: 'asana', name: 'Asana', category: 'ticketing', type: 'truto' },
  { key: 'monday', name: 'Monday.com', category: 'ticketing', type: 'truto' },
  { key: 'servicenow', name: 'ServiceNow', category: 'ticketing', type: 'truto' },
  { key: 'zendesk', name: 'Zendesk', category: 'ticketing', type: 'truto' },
  { key: 'clickup', name: 'ClickUp', category: 'ticketing', type: 'truto' },
  { key: 'trello', name: 'Trello', category: 'ticketing', type: 'truto' },
  { key: 'notion', name: 'Notion', category: 'ticketing', type: 'truto' },
  { key: 'freshservice', name: 'Freshservice', category: 'ticketing', type: 'truto' },
  { key: 'azure-devops', name: 'Azure DevOps', category: 'ticketing', type: 'truto' },
  { key: 'shortcut', name: 'Shortcut', category: 'ticketing', type: 'truto' },
  { key: 'github-issues', name: 'GitHub Issues', category: 'ticketing', type: 'native' },
  // Cloud Security
  { key: 'aws-cloudtrail', name: 'AWS CloudTrail', category: 'cloud', type: 'native', popular: true },
  { key: 'gcp-audit', name: 'GCP Audit Logs', category: 'cloud', type: 'native' },
  { key: 'sentinel', name: 'Microsoft Sentinel', category: 'cloud', type: 'truto' },
  { key: 'aws-security-hub', name: 'AWS Security Hub', category: 'cloud', type: 'truto' },
  { key: 'aws-guardduty', name: 'AWS GuardDuty', category: 'cloud', type: 'truto' },
  { key: 'wiz', name: 'Wiz', category: 'cloud', type: 'truto' },
  { key: 'snyk', name: 'Snyk', category: 'cloud', type: 'truto' },
  { key: 'lacework', name: 'Lacework', category: 'cloud', type: 'truto' },
  { key: 'crowdstrike', name: 'CrowdStrike Falcon', category: 'cloud', type: 'truto', popular: true },
  { key: 'prisma-cloud', name: 'Prisma Cloud', category: 'cloud', type: 'truto' },
  { key: 'orca', name: 'Orca Security', category: 'cloud', type: 'truto' },
  { key: 'tenable', name: 'Tenable.io', category: 'cloud', type: 'truto' },
  { key: 'qualys', name: 'Qualys VMDR', category: 'cloud', type: 'truto' },
  { key: 'rapid7', name: 'Rapid7 InsightVM', category: 'cloud', type: 'truto' },
  { key: 'datadog', name: 'Datadog', category: 'cloud', type: 'truto' },
  // DevSecOps
  { key: 'github', name: 'GitHub', category: 'devsecops', type: 'native', popular: true },
  { key: 'gitlab', name: 'GitLab', category: 'devsecops', type: 'truto' },
  { key: 'bitbucket', name: 'Bitbucket', category: 'devsecops', type: 'truto' },
  { key: 'sonarqube', name: 'SonarQube', category: 'devsecops', type: 'truto' },
  { key: 'checkmarx', name: 'Checkmarx', category: 'devsecops', type: 'truto' },
  { key: 'veracode', name: 'Veracode', category: 'devsecops', type: 'truto' },
  { key: 'semgrep', name: 'Semgrep', category: 'devsecops', type: 'truto' },
  { key: 'terraform', name: 'Terraform Cloud', category: 'devsecops', type: 'truto' },
  { key: 'kubernetes', name: 'Kubernetes', category: 'devsecops', type: 'truto' },
  { key: 'docker', name: 'Docker Hub', category: 'devsecops', type: 'truto' },
  { key: 'circleci', name: 'CircleCI', category: 'devsecops', type: 'truto' },
  { key: 'argocd', name: 'ArgoCD', category: 'devsecops', type: 'truto' },
  // Communications
  { key: 'slack', name: 'Slack', category: 'comms', type: 'truto', popular: true },
  { key: 'teams', name: 'Microsoft Teams', category: 'comms', type: 'truto' },
  { key: 'google-chat', name: 'Google Chat', category: 'comms', type: 'truto' },
  { key: 'zoom', name: 'Zoom', category: 'comms', type: 'truto' },
  { key: 'webex', name: 'Cisco Webex', category: 'comms', type: 'truto' },
  { key: 'pagerduty', name: 'PagerDuty', category: 'comms', type: 'truto' },
  // GRC
  { key: 'vanta', name: 'Vanta', category: 'grc', type: 'truto' },
  { key: 'drata', name: 'Drata', category: 'grc', type: 'truto' },
  { key: 'secureframe', name: 'Secureframe', category: 'grc', type: 'truto' },
  { key: 'sprinto', name: 'Sprinto', category: 'grc', type: 'truto' },
  { key: 'onetrust', name: 'OneTrust', category: 'grc', type: 'truto' },
  { key: 'logicgate', name: 'LogicGate', category: 'grc', type: 'truto' },
  { key: 'hyperproof', name: 'Hyperproof', category: 'grc', type: 'truto' },
  { key: 'metacompliance', name: 'MetaCompliance', category: 'grc', type: 'truto' },
  // Training
  { key: 'knowbe4', name: 'KnowBe4', category: 'training', type: 'truto', popular: true },
  { key: 'proofpoint-aware', name: 'Proofpoint Security Awareness', category: 'training', type: 'truto' },
  { key: 'sans', name: 'SANS Awareness', category: 'training', type: 'truto' },
  { key: 'mimecast-train', name: 'Mimecast Training', category: 'training', type: 'truto' },
  { key: 'curricula', name: 'Curricula', category: 'training', type: 'truto' },
  { key: 'ninjio', name: 'Ninjio', category: 'training', type: 'truto' },
  { key: 'docebo', name: 'Docebo LMS', category: 'training', type: 'truto' },
  // SIEM
  { key: 'splunk', name: 'Splunk', category: 'siem', type: 'truto' },
  { key: 'qradar', name: 'IBM QRadar', category: 'siem', type: 'truto' },
  { key: 'elastic-siem', name: 'Elastic SIEM', category: 'siem', type: 'truto' },
  { key: 'sumo-logic', name: 'Sumo Logic', category: 'siem', type: 'truto' },
  { key: 'logrhythm', name: 'LogRhythm', category: 'siem', type: 'truto' },
  { key: 'exabeam', name: 'Exabeam', category: 'siem', type: 'truto' },
  { key: 'new-relic', name: 'New Relic', category: 'siem', type: 'truto' },
  // Email Security
  { key: 'proofpoint', name: 'Proofpoint', category: 'email', type: 'truto', popular: true },
  { key: 'mimecast', name: 'Mimecast', category: 'email', type: 'truto' },
  { key: 'abnormal', name: 'Abnormal Security', category: 'email', type: 'truto' },
  { key: 'barracuda', name: 'Barracuda', category: 'email', type: 'truto' },
  { key: 'cofense', name: 'Cofense', category: 'email', type: 'truto' },
  // Other
  { key: 'palo-alto', name: 'Palo Alto Networks', category: 'other', type: 'truto' },
  { key: 'fortinet', name: 'Fortinet', category: 'other', type: 'truto' },
  { key: 'cisco-security', name: 'Cisco Security', category: 'other', type: 'truto' },
  { key: 'veeam', name: 'Veeam', category: 'other', type: 'truto' },
  { key: 'rubrik', name: 'Rubrik', category: 'other', type: 'truto' },
  { key: 'box', name: 'Box', category: 'other', type: 'truto' },
  { key: 'dropbox', name: 'Dropbox Business', category: 'other', type: 'truto' },
  { key: 'hackerone', name: 'HackerOne', category: 'other', type: 'truto' },
  { key: 'salt-security', name: 'Salt Security', category: 'other', type: 'truto' },
  { key: 'sysdig', name: 'Sysdig', category: 'other', type: 'truto' },
  { key: 'falco', name: 'Falco', category: 'other', type: 'truto' },
  { key: 'nessus', name: 'Nessus', category: 'other', type: 'truto' },
];

const CATEGORIES = [
  { key: 'all', icon: Plug2 },
  { key: 'popular', icon: Star },
  { key: 'iam', icon: Shield },
  { key: 'mdm', icon: Smartphone },
  { key: 'hris', icon: Users },
  { key: 'ticketing', icon: Briefcase },
  { key: 'cloud', icon: Cloud },
  { key: 'devsecops', icon: Code2 },
  { key: 'comms', icon: MessageSquare },
  { key: 'grc', icon: Scale },
  { key: 'training', icon: BookOpen },
  { key: 'siem', icon: Activity },
  { key: 'email', icon: Mail },
  { key: 'other', icon: Server },
];

// ─── Truto key modal ─────────────────────────────────────────────────────────

function TrutoKeyModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const t = useTranslations('integrationHub');

  const save = async () => {
    if (!apiKey.trim()) return;
    setSaving(true);
    try {
      await integrationHubApi.saveTrutoKey(apiKey.trim());
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <Key className="w-5 h-5 text-blue-600" /> {t('configureKeyTitle')}
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-400" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          {t('configureKeyText')}{' '}
          <span className="text-blue-600">truto.one</span>.
        </p>
        <input
          type="password"
          value={apiKey}
          onChange={e => setApiKey(e.target.value)}
          placeholder="sk-truto-..."
          className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
        />
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
            {t('cancel')}
          </button>
          <button
            onClick={save}
            disabled={saving || !apiKey.trim()}
            className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {t('saveKey')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Integration card ─────────────────────────────────────────────────────────

function IntegrationCard({
  item,
  connected,
  onConnect,
  onDisconnect,
  loading,
}: {
  item: IntegrationEntry;
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  loading: boolean;
}) {
  const t = useTranslations('integrationHub');
  const descriptions = useDescriptions();
  return (
    <div className={cn(
      'bg-white rounded-2xl border p-4 flex flex-col gap-3 transition-all hover:shadow-md',
      connected ? 'border-green-200 bg-green-50/30' : 'border-gray-100',
    )}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={cn(
            'w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold flex-shrink-0',
            item.type === 'native' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600',
          )}>
            {item.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">{item.name}</p>
            <span className={cn(
              'text-[10px] font-medium px-1.5 py-0.5 rounded-full',
              item.type === 'native' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500',
            )}>
              {item.type === 'native' ? t('native') : 'Truto'}
            </span>
          </div>
        </div>
        {connected && <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />}
      </div>
      <p className="text-xs text-gray-500 leading-relaxed line-clamp-2">{descriptions[item.key]}</p>
      <div className="flex gap-2 mt-auto">
        {connected ? (
          <button
            onClick={onDisconnect}
            disabled={loading}
            className="flex-1 px-3 py-1.5 border border-red-200 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50 disabled:opacity-50 flex items-center justify-center gap-1"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
            {t('disconnect')}
          </button>
        ) : (
          <button
            onClick={onConnect}
            disabled={loading}
            className="flex-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-1"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plug2 className="w-3 h-3" />}
            {t('connect')}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function IntegrationsPage() {
  const [connectedMap, setConnectedMap] = useState<Record<string, boolean>>({});
  const [loadingKeys, setLoadingKeys] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [showTrutoModal, setShowTrutoModal] = useState(false);
  const [trutoConfigured, setTrutoConfigured] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const t = useTranslations('integrationHub');
  const descriptions = useDescriptions();

  useEffect(() => {
    Promise.all([
      integrationHubApi.list(),
      integrationHubApi.getTrutoKey(),
    ]).then(([listRes, keyRes]) => {
      const map: Record<string, boolean> = {};
      (listRes.data as any[]).forEach((i: any) => { map[i.key] = i.isConnected; });
      setConnectedMap(map);
      setTrutoConfigured(!!(keyRes.data as any).configured);
    }).catch(() => {}).finally(() => setPageLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let items = CATALOG;
    if (activeCategory === 'popular') items = items.filter(i => i.popular);
    else if (activeCategory !== 'all') items = items.filter(i => i.category === activeCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter(i => i.name.toLowerCase().includes(q) || (descriptions[i.key] ?? '').toLowerCase().includes(q));
    }
    return items;
  }, [activeCategory, search, descriptions]);

  const connect = async (item: IntegrationEntry) => {
    setLoadingKeys(prev => new Set(prev).add(item.key));
    try {
      await integrationHubApi.upsert({ key: item.key, displayName: item.name, category: item.category, isConnected: false });
      await integrationHubApi.connect(item.key);
      setConnectedMap(prev => ({ ...prev, [item.key]: true }));
    } finally {
      setLoadingKeys(prev => { const s = new Set(prev); s.delete(item.key); return s; });
    }
  };

  const disconnect = async (item: IntegrationEntry) => {
    setLoadingKeys(prev => new Set(prev).add(item.key));
    try {
      await integrationHubApi.disconnect(item.key);
      setConnectedMap(prev => ({ ...prev, [item.key]: false }));
    } finally {
      setLoadingKeys(prev => { const s = new Set(prev); s.delete(item.key); return s; });
    }
  };

  const connectedCount = Object.values(connectedMap).filter(Boolean).length;

  if (pageLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Plug2 className="w-6 h-6 text-blue-600" />
            {/* i18n-ignore: module name, as in the sidebar */}
            Integration Hub
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {t('summary', { total: CATALOG.length, connected: connectedCount })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn(
            'text-xs font-medium px-3 py-1.5 rounded-full',
            trutoConfigured ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700',
          )}>
            {trutoConfigured ? t('trutoConfigured') : t('trutoNotConfigured')}
          </span>
          <button
            onClick={() => setShowTrutoModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700"
          >
            <Settings2 className="w-4 h-4" />
            {t('configureTruto')}
          </button>
        </div>
      </div>

      {/* Truto banner */}
      {!trutoConfigured && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
            <Key className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1">
            <p className="font-semibold text-blue-900">{t('bannerTitle')}</p>
            <p className="text-sm text-blue-700 mt-0.5">
              {t('bannerText')}
            </p>
          </div>
          <button
            onClick={() => setShowTrutoModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 whitespace-nowrap"
          >
            {t('configureNow')}
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Category tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {CATEGORIES.map(cat => {
          const Icon = cat.icon;
          const count = cat.key === 'all' ? CATALOG.length
            : cat.key === 'popular' ? CATALOG.filter(i => i.popular).length
            : CATALOG.filter(i => i.category === cat.key).length;
          return (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors',
                activeCategory === cat.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {t(`cat_${cat.key}`)}
              <span className={cn(
                'text-[10px] px-1 rounded-full',
                activeCategory === cat.key ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-500',
              )}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Plug2 className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">{t('noneFound')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map(item => (
            <IntegrationCard
              key={item.key}
              item={item}
              connected={!!connectedMap[item.key]}
              onConnect={() => connect(item)}
              onDisconnect={() => disconnect(item)}
              loading={loadingKeys.has(item.key)}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      {showTrutoModal && (
        <TrutoKeyModal
          onClose={() => setShowTrutoModal(false)}
          onSaved={() => setTrutoConfigured(true)}
        />
      )}
    </div>
  );
}
