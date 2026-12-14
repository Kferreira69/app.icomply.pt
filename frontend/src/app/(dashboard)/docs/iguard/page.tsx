'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import {
  Terminal, Download, Shield, Server, Network,
  ChevronRight, Copy, Check, AlertTriangle, Info,
} from 'lucide-react';
import { iguardDocsPt, type IGuardDocsContent } from './content.pt';
import { iguardDocsEn } from './content.en';
import { iguardDocsEs } from './content.es';
import { iguardDocsFr } from './content.fr';

const CONTENT: Record<string, IGuardDocsContent> = {
  pt: iguardDocsPt, en: iguardDocsEn, es: iguardDocsEs, fr: iguardDocsFr,
};
const useContent = () => CONTENT[useLocale()] ?? iguardDocsPt;

// ── Code Block ────────────────────────────────────────────────
function Code({ children, lang = 'bash' }: { children: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  const content = useContent();
  const copy = () => {
    navigator.clipboard.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="rounded-xl overflow-hidden border border-gray-800 my-3">
      <div className="flex items-center justify-between bg-gray-900 px-4 py-2">
        <span className="text-xs text-gray-400 font-mono">{lang}</span>
        <button onClick={copy} className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors">
          {copied ? <><Check className="w-3 h-3 text-green-400" /> {content.copied}</> : <><Copy className="w-3 h-3" /> {content.copy}</>}
        </button>
      </div>
      <pre className="bg-gray-950 text-gray-100 text-sm font-mono p-4 overflow-x-auto leading-relaxed whitespace-pre">{children}</pre>
    </div>
  );
}

function Note({ type = 'info', children }: { type?: 'info' | 'warn'; children: React.ReactNode }) {
  const styles = type === 'warn'
    ? 'bg-amber-50 border-amber-200 text-amber-800'
    : 'bg-blue-50 border-blue-200 text-blue-800';
  const Icon = type === 'warn' ? AlertTriangle : Info;
  return (
    <div className={`flex gap-3 p-4 rounded-xl border my-3 text-sm ${styles}`}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div>{children}</div>
    </div>
  );
}

// ── Nav sections ──────────────────────────────────────────────
const SECTIONS = ['overview', 'install', 'commands', 'server-mode', 'probes', 'checks', 'troubleshoot'] as const;

// command syntax is the same in every language
const COMMANDS = [
  { id: 'setup', cmd: 'iguard setup', example: 'iguard setup --token abc123 --api https://api.icomply.pt/api/v1 --name "MacBook-João"' }, // i18n-ignore
  { id: 'run', cmd: 'iguard run', example: 'iguard run --dry-run' },
  { id: 'status', cmd: 'iguard status', example: 'iguard status' },
  { id: 'service', cmd: 'iguard service', example: 'iguard service install' },
  { id: 'version', cmd: 'iguard version', example: 'iguard version' },
] as const;

const CHECK_ROWS = [
  ['disk', '✅ FileVault', '✅ BitLocker', '✅ LUKS', '20'],
  ['screenLock', '✅', '✅', '✅', '20'],
  ['antivirus', '✅ XProtect', '✅ Defender', '✅ ClamAV', '20'],
  ['osUpdated', '✅', '✅', '✅', '20'],
  ['passwordManager', '✅ Keychain+', '✅', '✅', '20'],
  ['sshRoot', '✅ (server)', '✅ (server)', '✅ (server)', '25'],
  ['firewall', '✅ (server)', '✅ (server)', '✅ (server)', '25'],
  ['patches', '✅ (server)', '✅ (server)', '✅ (server)', '25'],
  ['ports', '✅ (server)', '✅ (server)', '✅ (server)', '—'],
] as const;

export default function IGuardDocsPage() {
  const [activeSection, setActiveSection] = useState('overview');
  const c = useContent();

  const scrollTo = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex gap-8">
        {/* Sidebar nav */}
        <aside className="hidden lg:block w-52 shrink-0">
          <div className="sticky top-6">
            <div className="flex items-center gap-2 mb-4">
              <Shield className="w-5 h-5 text-blue-600" />
              <span className="font-semibold text-gray-900 text-sm">iGuard Docs</span>
            </div>
            <nav className="space-y-1">
              {SECTIONS.map(id => (
                <button
                  key={id}
                  onClick={() => scrollTo(id)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-sm transition-colors ${
                    activeSection === id
                      ? 'bg-blue-50 text-blue-700 font-medium'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  {c.nav[id]}
                </button>
              ))}
            </nav>
            <div className="mt-6 pt-6 border-t border-gray-100">
              <Link href="/iguard/install" className="flex items-center gap-2 text-xs text-blue-600 hover:underline">
                <Download className="w-3.5 h-3.5" /> {c.sidebar.install}
              </Link>
              <Link href="/docs/api" className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700 mt-2">
                <ChevronRight className="w-3.5 h-3.5" /> {c.sidebar.apiDocs}
              </Link>
              <Link href="/help" className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700 mt-2">
                <ChevronRight className="w-3.5 h-3.5" /> {c.sidebar.helpCenter}
              </Link>
            </div>
          </div>
        </aside>

        {/* Content */}
        <div className="flex-1 min-w-0 space-y-12 py-2">

          {/* Header */}
          <div>
            <div className="flex items-center gap-2 text-xs text-gray-400 mb-2">
              <Link href="/help" className="hover:text-gray-600">{c.header.help}</Link>
              <ChevronRight className="w-3 h-3" />
              <span>iGuard</span>
            </div>
            <h1 className="text-3xl font-bold text-gray-900">{c.header.title}</h1>
            <p className="text-gray-500 mt-2">{c.header.subtitle}</p>
          </div>

          {/* Overview */}
          <section id="overview">
            <h2 className="text-xl font-bold text-gray-900 mb-3">{c.nav.overview}</h2>
            <p className="text-sm text-gray-600 leading-relaxed mb-4">
              {c.overview.introBefore} <strong>iGuard</strong> {c.overview.introAfter}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Terminal className="w-4 h-4 text-blue-600" />
                  <span className="font-semibold text-blue-900 text-sm">{c.overview.endpointTitle}</span>
                </div>
                <p className="text-xs text-blue-800 leading-relaxed">{c.overview.endpointText}</p>
              </div>
              <div className="p-4 bg-purple-50 border border-purple-100 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Server className="w-4 h-4 text-purple-600" />
                  <span className="font-semibold text-purple-900 text-sm">{c.overview.serverTitle}</span>
                </div>
                <p className="text-xs text-purple-800 leading-relaxed">{c.overview.serverText}</p>
              </div>
            </div>
          </section>

          {/* Install */}
          <section id="install">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Download className="w-5 h-5 text-blue-600" /> {c.nav.install}
            </h2>

            <h3 className="font-semibold text-gray-800 mt-4 mb-2">macOS (Apple Silicon / Intel)</h3>
            {/* i18n-ignore: code sample */}
            <Code>{`# Apple Silicon (M1/M2/M3)
curl -fsSL https://app.icomply.pt/downloads/iguard-darwin-arm64 -o /usr/local/bin/iguard
chmod +x /usr/local/bin/iguard

# Intel
curl -fsSL https://app.icomply.pt/downloads/iguard-darwin-amd64 -o /usr/local/bin/iguard
chmod +x /usr/local/bin/iguard

# ${c.install.comments.configureToken}
iguard setup --token TOKEN --api https://api.icomply.pt/api/v1

# ${c.install.comments.serviceMac}
iguard service install`}</Code>

            <h3 className="font-semibold text-gray-800 mt-6 mb-2">Windows</h3>
            {/* i18n-ignore: code sample */}
            <Code lang="powershell">{`# ${c.install.comments.download}
New-Item -ItemType Directory -Force "C:\\Program Files\\iGuard" | Out-Null
Invoke-WebRequest -Uri "https://app.icomply.pt/downloads/iguard-windows-amd64.exe" \`
  -OutFile "C:\\Program Files\\iGuard\\iguard.exe"

# ${c.install.comments.configure}
& "C:\\Program Files\\iGuard\\iguard.exe" setup \`
  --token TOKEN --api https://api.icomply.pt/api/v1

# ${c.install.comments.serviceWindows}
& "C:\\Program Files\\iGuard\\iguard.exe" service install`}</Code>

            <Note type="warn">
              {c.install.windowsNoteBefore} <strong>{c.install.windowsNoteAction}</strong>{c.install.windowsNoteAfter}
            </Note>

            <h3 className="font-semibold text-gray-800 mt-6 mb-2">Linux (Endpoint)</h3>
            {/* i18n-ignore: code sample */}
            <Code>{`# amd64
curl -fsSL https://app.icomply.pt/downloads/iguard-linux-amd64 -o /usr/local/bin/iguard
chmod +x /usr/local/bin/iguard
iguard setup --token TOKEN --api https://api.icomply.pt/api/v1
iguard service install`}</Code>

            <h3 className="font-semibold text-gray-800 mt-6 mb-2">{c.install.linuxServerHeading}</h3>
            {/* i18n-ignore: code sample */}
            <Code>{`# ${c.install.comments.serverScript}
curl -fsSL https://app.icomply.pt/downloads/iguard-server-linux-amd64 -o /usr/local/bin/iguard
chmod +x /usr/local/bin/iguard

# ${c.install.comments.serverMode}
iguard setup --token TOKEN --api https://api.icomply.pt/api/v1 --mode server

# ${c.install.comments.serviceSystemd}
iguard service install`}</Code>
          </section>

          {/* Commands */}
          <section id="commands">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Terminal className="w-5 h-5 text-blue-600" /> {c.commands.title}
            </h2>

            <div className="space-y-6">
              {COMMANDS.map(command => {
                const text: { desc: string; flags?: string[][] } = c.commands[command.id];
                return { ...command, desc: text.desc, flags: text.flags ?? [] };
              }).map(command => (
                <div key={command.cmd} className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                  <div className="bg-gray-900 px-4 py-3 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-green-400" />
                    <code className="text-green-400 font-mono font-bold text-sm">{command.cmd}</code>
                  </div>
                  <div className="p-4">
                    <p className="text-sm text-gray-600 mb-3">{command.desc}</p>
                    {command.flags.length > 0 && (
                      <table className="w-full text-xs mb-3">
                        <thead>
                          <tr className="border-b border-gray-100">
                            <th className="text-left py-1.5 font-semibold text-gray-500 w-1/3">{c.commands.flag}</th>
                            <th className="text-left py-1.5 font-semibold text-gray-500">{c.commands.description}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {command.flags.map(([flag, desc]) => (
                            <tr key={flag} className="border-b border-gray-50">
                              <td className="py-1.5 font-mono text-blue-700 pr-4">{flag}</td>
                              <td className="py-1.5 text-gray-600">{desc}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <div className="bg-gray-950 rounded-lg px-3 py-2">
                      <code className="text-gray-300 font-mono text-xs">{command.example}</code>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Server mode */}
          <section id="server-mode">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Server className="w-5 h-5 text-purple-600" /> {c.serverMode.title}
            </h2>
            <p className="text-sm text-gray-600 mb-4 leading-relaxed">
              {c.serverMode.intro}{' '}
              <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs font-mono">--mode server</code> {c.serverMode.inSetupOr}{' '}
              <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs font-mono">--server</code> {c.serverMode.inRun}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
              {c.serverMode.checks.map(item => (
                <div key={item.check} className="flex gap-3 p-4 bg-purple-50 border border-purple-100 rounded-xl">
                  <div className="w-10 h-10 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0 font-bold text-xs">25pts</div>
                  <div>
                    <p className="font-semibold text-purple-900 text-sm">{item.check}</p>
                    <p className="text-xs text-purple-700 mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <Note>
              {c.serverMode.noteBefore} <strong>{c.serverMode.noteStrong}</strong> {c.serverMode.noteAfter}
            </Note>
          </section>

          {/* Network Probes */}
          <section id="probes">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Network className="w-5 h-5 text-blue-600" /> {c.probes.title}
            </h2>
            <p className="text-sm text-gray-600 mb-4 leading-relaxed">
              {c.probes.intro}
            </p>
            <div className="bg-white rounded-xl border border-gray-100 p-5">
              <h3 className="font-semibold text-gray-800 mb-3 text-sm">{c.probes.flowTitle}</h3>
              <ol className="space-y-3">
                {c.probes.steps.map((step, i) => (
                  <li key={i} className="flex gap-3 text-sm text-gray-600">
                    <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Checks */}
          <section id="checks">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <Shield className="w-5 h-5 text-green-600" /> {c.checks.title}
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-gray-100 rounded-xl overflow-hidden">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold text-gray-600 text-xs">{c.checks.check}</th>
                    <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs">macOS</th>
                    <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs">Windows</th>
                    <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs">Linux</th>
                    <th className="text-center px-4 py-3 font-semibold text-gray-600 text-xs">{c.checks.points}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {CHECK_ROWS.map(([check, macos, win, linux, pts]) => (
                    <tr key={check} className="hover:bg-gray-50/50">
                      <td className="px-4 py-2.5 font-medium text-gray-700 text-xs">{c.checks.rows[check]}</td>
                      <td className="px-4 py-2.5 text-center text-xs text-gray-500">{macos}</td>
                      <td className="px-4 py-2.5 text-center text-xs text-gray-500">{win}</td>
                      <td className="px-4 py-2.5 text-center text-xs text-gray-500">{linux}</td>
                      <td className="px-4 py-2.5 text-center text-xs font-semibold text-blue-700">{pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Troubleshooting */}
          <section id="troubleshoot">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" /> {c.troubleshoot.title}
            </h2>

            <div className="space-y-4">
              {c.troubleshoot.items.map((item, i) => (
                <div key={i} className="bg-white rounded-xl border border-gray-100 p-5">
                  <p className="font-semibold text-gray-800 text-sm flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-700 font-bold text-xs flex items-center justify-center shrink-0">!</span>
                    {item.problem}
                  </p>
                  <Code>{item.solution}</Code>
                </div>
              ))}
            </div>

            <div className="mt-6 p-5 bg-blue-50 border border-blue-100 rounded-xl flex flex-col md:flex-row items-start md:items-center gap-4">
              <div className="flex-1">
                <p className="font-semibold text-blue-900 text-sm">{c.troubleshoot.stillTitle}</p>
                <p className="text-xs text-blue-700 mt-0.5">{c.troubleshoot.stillText}</p>
              </div>
              <a href="mailto:support@icomply.pt?subject=iGuard%20Support"
                className="shrink-0 inline-flex items-center gap-2 bg-blue-600 text-white font-semibold text-sm px-4 py-2 rounded-xl hover:bg-blue-700 transition-colors">
                {c.troubleshoot.contact}
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
