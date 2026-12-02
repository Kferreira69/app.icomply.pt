'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HelpCircle, Maximize2, Minimize2, Send, SquarePen, X } from 'lucide-react';
import { aiAssistantApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth-store';
import { useHelp } from '@/components/help/HelpContext';
import { useNavModel, PLAN_RANK, PLAN_LABEL } from '@/components/layout/sidebar';
import { activeHref } from '@/components/layout/nav-areas';
import { AssistantMascot } from './mascot';
import { usePanelWidth } from './use-panel-width';
import { PAGE_SUGGESTIONS, DEFAULT_SUGGESTIONS, COMMANDS } from './suggestions';

/*
 * Assistant docked on the right (opt-in with the rail menu). It uses the existing /ai-assistant/chat endpoint:
 * the server adds a summary of the ORGANISATION's data (projects, risks, tasks, audits, evidence) and the
 * current module. It only answers with text: it changes nothing.
 */

interface Message { role: 'user' | 'assistant'; content: string }

const OPEN_KEY = 'icomply_assistant_open';

/** Bold, headings and lists: enough for the model's answers, without rendering any HTML from them. */
function Answer({ text }: { text: string }) {
  const bold = (line: string) => line.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
  return (
    <>
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-2" />;
        const heading = line.match(/^#{1,4}\s+(.*)/);
        if (heading) return <p key={i} className="mt-2 font-semibold">{bold(heading[1])}</p>;
        const item = line.match(/^\s*([-•*]|\d+\.)\s+(.*)/);
        if (item) {
          return (
            <div key={i} className="mt-0.5 flex gap-2">
              <span className="flex-shrink-0 text-blue-500">{/\d/.test(item[1]) ? item[1] : '•'}</span>
              <span>{bold(item[2])}</span>
            </div>
          );
        }
        return <p key={i} className="mt-1">{bold(line)}</p>;
      })}
    </>
  );
}

export function AssistantPanel() {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const { allNavItems, flagsMap, userPlan } = useNavModel();
  const { openHelp } = useHelp();
  const { width, wide, floating, dragging, toggleWide, handle } = usePanelWidth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [useContext, setUseContext] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandIndex, setCommandIndex] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const conversation = useRef(0); // a late answer must not land in a new conversation

  const segment = pathname.split('/')[1] || 'dashboard';
  const href = activeHref(pathname, allNavItems.map(i => i.href));
  const pageLabel = allNavItems.find(i => i.href === href)?.label.replace(/^↳\s*/, '') ?? null;
  const suggestions = PAGE_SUGGESTIONS[segment] ?? DEFAULT_SUGGESTIONS;
  const commands = input.startsWith('/') ? COMMANDS.filter(c => c.command.startsWith(input.trim().toLowerCase())) : [];
  const requiredPlan = flagsMap['ai_assistant'] ?? 'FREE';
  const gated = PLAN_RANK[userPlan] < PLAN_RANK[requiredPlan];

  useEffect(() => { try { setOpen(localStorage.getItem(OPEN_KEY) === 'true'); } catch { /* ignore */ } }, []);

  const setOpenAndRemember = useCallback((next: boolean) => {
    setOpen(next);
    try { localStorage.setItem(OPEN_KEY, String(next)); } catch { /* ignore */ }
    if (next) setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setOpenAndRemember(!open); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpenAndRemember]);

  useEffect(() => { setUseContext(true); }, [segment]);
  useEffect(() => {
    if (!open) return;
    document.body.dataset.assistantOpen = 'true';
    return () => { delete document.body.dataset.assistantOpen; };
  }, [open]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, loading]);

  if (!user || user.role === 'SUPPORT') return null;

  // shortcuts have blanks like [norma]: select the first one, so typing replaces it
  const fill = (text: string) => {
    setInput(text); setCommandIndex(0);
    setTimeout(() => {
      const box = inputRef.current;
      if (!box) return;
      box.focus();
      const from = text.indexOf('[');
      if (from >= 0) box.setSelectionRange(from, text.indexOf(']', from) + 1);
    }, 0);
  };

  const newConversation = () => { conversation.current++; setMessages([]); setError(null); setInput(''); setLoading(false); };

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    const id = conversation.current;
    const next: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(next); setInput(''); setError(null); setLoading(true);
    try {
      const res = await aiAssistantApi.chat(next, useContext ? segment : undefined);
      if (id === conversation.current) setMessages([...next, { role: 'assistant', content: String(res.data.reply ?? '') }]);
    } catch (err: any) {
      if (id !== conversation.current) return;
      setError(err?.response?.status === 403
        ? 'O seu perfil ou plano não inclui o assistente. Fale com o administrador da sua organização.'
        : (err?.response?.data?.message ?? 'Não foi possível obter resposta. Tente outra vez.'));
      setMessages(messages); setInput(text); // keep what was typed
    } finally {
      if (id === conversation.current) setLoading(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (commands.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setCommandIndex(i => (i + 1) % commands.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setCommandIndex(i => (i - 1 + commands.length) % commands.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); fill(commands[commandIndex % commands.length].prompt); return; }
    }
    if (e.key === 'Escape') { if (input.startsWith('/')) setInput(''); else setOpenAndRemember(false); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); }
  };

  if (!open) {
    return (
      <div className="flex w-12 flex-shrink-0 flex-col items-center border-l border-gray-200 bg-white pt-3 max-md:hidden">
        <button onClick={() => setOpenAndRemember(true)} title="Assistente iComply (Ctrl+J)" aria-label="Abrir o assistente">
          <AssistantMascot />
        </button>
      </div>
    );
  }

  const iconButton = 'rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700';

  return (
    <aside aria-label="Assistente iComply" style={{ '--assistant-w': `${width}px` } as React.CSSProperties}
      className={cn('relative flex h-full w-[var(--assistant-w)] flex-shrink-0 flex-col border-l border-gray-200 bg-white max-lg:fixed max-lg:right-0 max-lg:top-0 max-lg:z-40 max-lg:shadow-2xl max-md:w-full',
        floating && 'lg:!fixed lg:right-0 lg:top-0 lg:z-40 lg:shadow-2xl', dragging && 'select-none')}>
      <div {...handle} title="Arraste para alargar (duplo clique: largo/estreito)"
        className={cn('absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize touch-none outline-none max-md:hidden hover:bg-blue-400/40 focus-visible:bg-blue-400/60', dragging && 'bg-blue-500/60')} />
      <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5">
        <AssistantMascot size="sm" />
        <h2 className="flex-1 truncate text-sm font-bold text-gray-900">Assistente iComply</h2>
        <button onClick={toggleWide} title={wide ? 'Estreitar' : 'Alargar para ler melhor'} aria-label={wide ? 'Estreitar o assistente' : 'Alargar o assistente'} aria-pressed={wide}
          className={cn(iconButton, 'max-md:hidden')}>{wide ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
        <button onClick={newConversation} title="Conversa nova" aria-label="Conversa nova" className={iconButton}><SquarePen className="h-4 w-4" /></button>
        <button onClick={() => openHelp(segment)} title="Ajuda desta página" aria-label="Ajuda desta página" className={iconButton}><HelpCircle className="h-4 w-4" /></button>
        <button onClick={() => setOpenAndRemember(false)} title="Fechar (Ctrl+J)" aria-label="Fechar o assistente" className={iconButton}><X className="h-4 w-4" /></button>
      </div>

      {pageLabel && (
        <div className="px-3 pt-2">
          {useContext ? (
            <span className="inline-flex max-w-full items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-700">
              <span className="truncate">A ver: {pageLabel}</span>
              <button onClick={() => setUseContext(false)} aria-label="Não usar esta página como contexto"><X className="h-3 w-3" /></button>
            </span>
          ) : (
            <button onClick={() => setUseContext(true)} className="text-xs text-gray-400 underline hover:text-gray-600">Usar esta página como contexto</button>
          )}
        </div>
      )}

      <div className={cn('flex-1 overflow-y-auto px-3 py-3 text-gray-800', wide ? 'text-[15px] leading-relaxed' : 'text-sm')}>
        <div className="mx-auto w-full max-w-3xl">
        {messages.length === 0 && (
          <>
            <p className="text-base font-semibold text-gray-900">Como posso ajudar?</p>
            <p className="mt-1 text-xs text-gray-500">Pergunte sobre os seus dados de conformidade ou sobre uma norma.</p>
            <p className="mb-1.5 mt-4 text-[10px] font-bold uppercase tracking-widest text-gray-400">Sugestões para esta página</p>
            <div className="space-y-1.5">
              {suggestions.map(s => (
                <button key={s.label} onClick={() => fill(s.prompt)}
                  className="block w-full rounded-xl border border-gray-200 px-3 py-2 text-left text-sm hover:border-blue-300 hover:bg-blue-50">
                  {s.label}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={cn('rounded-2xl px-3 py-2', m.role === 'user' ? 'ml-8 bg-blue-600 text-white' : 'bg-gray-100')}>
              {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.content}</p> : <Answer text={m.content} />}
            </div>
          ))}
          {loading && <p className="text-xs text-gray-400">A preparar a resposta…</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        </div>
        <div ref={endRef} />
        </div>
      </div>

      <div className="relative border-t border-gray-100 p-3">
        {commands.length > 0 && (
          <div role="listbox" className="absolute bottom-full left-3 right-3 mb-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            {commands.map((c, i) => (
              <button key={c.command} role="option" aria-selected={i === commandIndex % commands.length}
                onClick={() => fill(c.prompt)}
                className={cn('flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm', i === commandIndex % commands.length ? 'bg-blue-50' : 'hover:bg-gray-50')}>
                <span>{c.label}</span><span className="font-mono text-xs text-gray-400">{c.command}</span>
              </button>
            ))}
          </div>
        )}
        {gated ? (
          <p className="text-xs text-gray-600">O assistente requer o plano {PLAN_LABEL[requiredPlan] ?? requiredPlan} ou superior.</p>
        ) : (
          <div className="flex items-end gap-2">
            <textarea ref={inputRef} value={input} onChange={e => { setInput(e.target.value); setCommandIndex(0); }} onKeyDown={onKeyDown}
              rows={wide ? 4 : 3} placeholder="Pergunte, ou escreva / para atalhos" aria-label="Mensagem para o assistente"
              className="flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none" />
            <button onClick={() => void send()} disabled={!input.trim() || loading} aria-label="Enviar"
              className="rounded-xl bg-blue-600 p-2.5 text-white hover:bg-blue-500 disabled:opacity-40">
              <Send className="h-4 w-4" />
            </button>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-snug text-gray-400">
          Respostas geradas por IA com um resumo dos dados da sua organização, enviado ao fornecedor de IA.
          Confirme antes de usar. O assistente não altera nada.
        </p>
      </div>
    </aside>
  );
}
