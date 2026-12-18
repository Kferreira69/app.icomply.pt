'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  ExternalLink, ChevronRight, Lock, Key, Copy, Check,
  Zap, Shield, FileText, Users, AlertTriangle, Target,
  BookOpen, BarChart3, Server, Settings, ClipboardList,
  Search, FolderKanban,
} from 'lucide-react';
import { IntegrationApiGuide } from '@/components/docs/IntegrationApiGuide';
import { apiDocsContent, type ApiDocsContent } from './content';

// The documentation of the API this application talks to: a server may have it switched off.
const SWAGGER_URL = `${(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1').replace(/\/api\/v1\/?$/, '')}/api/docs`;
const BASE = 'https://api.icomply.pt/api/v1';

function CopyCode({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
      className="absolute top-2 right-2 p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-gray-400 hover:text-white transition-colors"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

// Text per language in content.<locale>.ts; `anchor` is the Swagger tag used in the link.
const ENDPOINT_GROUPS: { id: keyof ApiDocsContent['groups']; anchor: string; icon: React.ElementType; color: string }[] = [
  { id: 'integrationApi', anchor: 'API de integração (chave de API)', icon: Key, color: 'text-violet-600 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'keysWebhooks', anchor: 'Chaves de API e webhooks (gestão)', icon: Settings, color: 'text-gray-600 bg-gray-50 border-gray-200' }, // i18n-ignore
  { id: 'aiAssistant', anchor: 'Assistente de IA', icon: Lock, color: 'text-violet-600 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'aiInventory', anchor: 'Governação de IA — inventário', icon: Lock, color: 'text-violet-600 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'dpia', anchor: 'Avaliações de impacto (DPIA)', icon: Lock, color: 'text-rose-600 bg-rose-50 border-rose-100' }, // i18n-ignore
  { id: 'dsar', anchor: 'Pedidos dos titulares (DSAR)', icon: Lock, color: 'text-rose-600 bg-rose-50 border-rose-100' }, // i18n-ignore
  { id: 'vendorQuestionnaires', anchor: 'Questionários a fornecedores', icon: Lock, color: 'text-indigo-600 bg-indigo-50 border-indigo-100' }, // i18n-ignore
  { id: 'vulnerabilities', anchor: 'Vulnerabilidades', icon: Lock, color: 'text-rose-600 bg-rose-50 border-rose-100' }, // i18n-ignore
  { id: 'fria', anchor: 'Direitos fundamentais (FRIA)', icon: Lock, color: 'text-violet-600 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'aiLabelling', anchor: 'Rotulagem de IA', icon: Lock, color: 'text-violet-600 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'regulatoryMonitoring', anchor: 'Atualizações regulatórias', icon: Search, color: 'text-emerald-700 bg-emerald-50 border-emerald-100' }, // i18n-ignore
  { id: 'auth', anchor: 'Auth', icon: Lock, color: 'text-red-600 bg-red-50 border-red-100' }, // i18n-ignore
  { id: 'organizations', anchor: 'Organizations', icon: Users, color: 'text-blue-600 bg-blue-50 border-blue-100' }, // i18n-ignore
  { id: 'risks', anchor: 'Risks', icon: AlertTriangle, color: 'text-orange-600 bg-orange-50 border-orange-100' }, // i18n-ignore
  { id: 'tasks', anchor: 'Tasks', icon: Target, color: 'text-green-600 bg-green-50 border-green-100' }, // i18n-ignore
  { id: 'evidence', anchor: 'Evidence', icon: FileText, color: 'text-purple-600 bg-purple-50 border-purple-100' }, // i18n-ignore
  { id: 'controls', anchor: 'Controls', icon: Settings, color: 'text-cyan-600 bg-cyan-50 border-cyan-100' }, // i18n-ignore
  { id: 'diagnostics', anchor: 'Diagnostics', icon: Search, color: 'text-teal-600 bg-teal-50 border-teal-100' }, // i18n-ignore
  { id: 'projects', anchor: 'Projects', icon: FolderKanban, color: 'text-indigo-600 bg-indigo-50 border-indigo-100' }, // i18n-ignore
  { id: 'reports', anchor: 'Reports', icon: BarChart3, color: 'text-pink-600 bg-pink-50 border-pink-100' }, // i18n-ignore
  { id: 'iguard', anchor: 'iGuard', icon: Shield, color: 'text-blue-700 bg-blue-50 border-blue-100' }, // i18n-ignore
  { id: 'audits', anchor: 'Audits', icon: ClipboardList, color: 'text-amber-600 bg-amber-50 border-amber-100' }, // i18n-ignore
  { id: 'intake', anchor: 'Intake', icon: ClipboardList, color: 'text-indigo-600 bg-indigo-50 border-indigo-100' }, // i18n-ignore
  { id: 'supportTickets', anchor: 'Support Tickets', icon: Search, color: 'text-rose-700 bg-rose-50 border-rose-100' }, // i18n-ignore
  { id: 'identityVerification', anchor: 'Identity Verification (KYC)', icon: Search, color: 'text-violet-700 bg-violet-50 border-violet-100' }, // i18n-ignore
  { id: 'search', anchor: 'Search', icon: Search, color: 'text-sky-600 bg-sky-50 border-sky-100' }, // i18n-ignore
  { id: 'standards', anchor: 'Standards (checklists por norma)', icon: Target, color: 'text-blue-700 bg-blue-50 border-blue-100' }, // i18n-ignore
  { id: 'publicSite', anchor: 'Public (site)', icon: Search, color: 'text-emerald-700 bg-emerald-50 border-emerald-100' }, // i18n-ignore
  { id: 'environment', anchor: 'Environment (ISO 14001)', icon: Target, color: 'text-lime-700 bg-lime-50 border-lime-100' }, // i18n-ignore
  { id: 'qualityDocuments', anchor: 'Quality Documents (Gestão Documental)', icon: FileText, color: 'text-cyan-700 bg-cyan-50 border-cyan-100' }, // i18n-ignore
];

const METHOD_COLOR: Record<string, string> = {
  GET:    'bg-green-100 text-green-700',
  POST:   'bg-blue-100 text-blue-700',
  PATCH:  'bg-amber-100 text-amber-700',
  PUT:    'bg-amber-100 text-amber-700',
  DELETE: 'bg-red-100 text-red-700',
};

export default function ApiDocsPage() {
  const [filter, setFilter] = useState('');
  // The links are shown only when that documentation answers for this person.
  const [swagger, setSwagger] = useState(false);
  useEffect(() => {
    fetch(`${SWAGGER_URL}-json`, { method: 'HEAD', credentials: 'include' })
      .then((r) => setSwagger(r.ok))
      .catch(() => setSwagger(false));
  }, []);
  const content = apiDocsContent(useLocale());
  const c = content.chrome;

  const groups = ENDPOINT_GROUPS.map(g => {
    const text = content.groups[g.id];
    return {
      ...g,
      tag: text.tag,
      desc: text.desc,
      endpoints: Object.entries(text.endpoints).map(([key, desc]) => {
        const [method, path] = key.split(' ');
        return { method, path, desc };
      }),
    };
  });

  const filtered = filter.trim()
    ? groups.map(g => ({
        ...g,
        endpoints: g.endpoints.filter(
          e => e.path.toLowerCase().includes(filter.toLowerCase()) ||
               e.desc.toLowerCase().includes(filter.toLowerCase()),
        ),
      })).filter(g => g.endpoints.length > 0 ||
        g.tag.toLowerCase().includes(filter.toLowerCase()))
    : groups;

  return (
    <div className="max-w-5xl mx-auto space-y-8 py-2">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs text-gray-400 mb-2">
          <Link href="/help" className="hover:text-gray-600">{c.help}</Link>
          <ChevronRight className="w-3 h-3" />
          <Link href="/docs/iguard" className="hover:text-gray-600">Docs</Link>
          <ChevronRight className="w-3 h-3" />
          <span>API</span>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">iComply REST API</h1>
            <p className="text-gray-500 mt-1">
              {c.intro}{' '}
              <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs font-mono">{BASE}</code>
            </p>
          </div>
          {swagger && (
            <a
              href={SWAGGER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-2 bg-blue-600 text-white font-semibold text-sm px-4 py-2.5 rounded-xl hover:bg-blue-700 transition-colors"
            >
              <Zap className="w-4 h-4" /> Swagger UI
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>
          )}
        </div>
      </div>

      {/* Auth banner */}
      <div className="bg-gray-900 rounded-2xl p-6 text-white">
        <div className="flex items-center gap-2 mb-4">
          <Key className="w-5 h-5 text-yellow-400" />
          <h2 className="font-semibold">{c.authTitle}</h2>
        </div>
        <p className="text-gray-400 text-sm mb-4">
          {c.authRequires}{' '}
          <code className="text-gray-200 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded">Authorization: Bearer &lt;token&gt;</code>{' '}
          {c.authExcept} <code className="text-gray-200 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded">/auth/login</code>,{' '}
          <code className="text-gray-200 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded">/auth/refresh</code>,{' '}
          <code className="text-gray-200 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded">/auth/forgot-password</code> {c.and}{' '}
          <code className="text-gray-200 font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded">/auth/reset-password</code>.
        </p>

        <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">{c.stepGetToken}</p>
        <div className="relative bg-gray-950 rounded-xl p-4 mb-4 font-mono text-xs text-gray-300">
          {/* i18n-ignore: code sample */}
          <CopyCode text={`curl -X POST ${BASE}/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"email":"user@empresa.pt","password":"••••••••"}'`} />
          {/* i18n-ignore: code sample */}
          {`curl -X POST ${BASE}/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"email":"user@empresa.pt","password":"••••••••"}'`}
        </div>

        <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">{c.stepUseToken}</p>
        <div className="relative bg-gray-950 rounded-xl p-4 font-mono text-xs text-gray-300">
          {/* i18n-ignore: code sample */}
          <CopyCode text={`curl ${BASE}/risks \\
  -H "Authorization: Bearer SEU_ACCESS_TOKEN"`} />
          {/* i18n-ignore: code sample */}
          {`curl ${BASE}/risks \\
  -H "Authorization: Bearer SEU_ACCESS_TOKEN"`}
        </div>
      </div>

      <IntegrationApiGuide />

      {/* Meta cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: c.totalLabel, value: '98', desc: c.totalDesc, icon: Zap, color: 'text-blue-600' },
          { label: c.versionLabel, value: c.versionValue, desc: c.versionDesc, icon: Server, color: 'text-green-600' },
          { label: c.twoFaLabel, value: 'TOTP', desc: 'Google Authenticator / Authy', icon: BookOpen, color: 'text-purple-600' },
        ].map(item => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="bg-white rounded-xl border border-gray-100 p-4 flex gap-3">
              <div className={`shrink-0 mt-0.5 ${item.color}`}><Icon className="w-5 h-5" /></div>
              <div>
                <p className="text-xs text-gray-500">{item.label}</p>
                <p className="font-semibold text-gray-900">{item.value}</p>
                <p className="text-xs text-gray-400 mt-0.5">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative">
        <input
          type="text"
          placeholder={c.filterPlaceholder}
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm pl-10 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
        />
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
      </div>

      {/* Endpoints by group */}
      <div className="space-y-4">
        {filtered.map(group => {
          const Icon = group.icon;
          return (
            <div key={group.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-100">
                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${group.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-semibold text-gray-900 text-sm">{group.tag}</span>
                  <span className="text-xs text-gray-400 ml-2">{group.desc}</span>
                </div>
                {swagger && (
                  <a
                    href={`${SWAGGER_URL}#tag/${group.anchor}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto text-xs text-blue-600 hover:underline flex items-center gap-1"
                  >
                    Swagger <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="divide-y divide-gray-50">
                {group.endpoints.map(ep => (
                  <div key={ep.method + ep.path} className="flex items-center gap-3 px-5 py-2.5 hover:bg-gray-50/50 transition-colors">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded font-mono w-14 text-center shrink-0 ${METHOD_COLOR[ep.method] ?? 'bg-gray-100 text-gray-600'}`}>
                      {ep.method}
                    </span>
                    <code className="text-xs font-mono text-gray-700 shrink-0">{ep.path}</code>
                    <span className="text-xs text-gray-400 ml-auto text-right hidden md:block">{ep.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Swagger CTA */}
      {swagger && <div className="bg-gradient-to-r from-indigo-600 to-blue-700 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="text-white">
          <p className="font-semibold text-lg">{c.ctaTitle}</p>
          <p className="text-blue-100 text-sm mt-1">
            {c.ctaText}
          </p>
        </div>
        <a
          href={SWAGGER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center gap-2 bg-white text-blue-700 font-semibold text-sm px-5 py-2.5 rounded-xl hover:bg-blue-50 transition-colors"
        >
          <Zap className="w-4 h-4" /> {c.ctaButton}
          <ExternalLink className="w-3.5 h-3.5 opacity-70" />
        </a>
      </div>}
    </div>
  );
}
