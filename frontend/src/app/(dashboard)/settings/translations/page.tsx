'use client';

import { Fragment, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Languages, Search, Save, RotateCcw, Zap, Check, AlertCircle, History, Lock, Loader2 } from 'lucide-react';
import { translationsApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { isPlatformAdminUser } from '@/lib/platform-admin';
import { useAuthStore } from '@/store/auth-store';
import { canReplace, messageArgs } from '@/i18n/message-args';
import { intlLocale } from '@/i18n/format';
import type { Locale } from '@/i18n/config';
import ptMessages from '../../../../../messages/pt.json';

// ── Flatten nested JSON into dot-notation keys ────────────────

type Flat = Record<string, string>;

function flattenMessages(obj: Record<string, any>, prefix = '', acc: Flat = {}): Flat {
  for (const [key, val] of Object.entries(obj)) {
    const dotKey = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'object' && val !== null) flattenMessages(val, dotKey, acc);
    else acc[dotKey] = String(val);
  }
  return acc;
}

const PT_FLAT = flattenMessages(ptMessages);

const FILES: Record<Locale, () => Promise<{ default: Record<string, any> }>> = {
  pt: async () => ({ default: ptMessages }),
  en: () => import('../../../../../messages/en.json'),
  es: () => import('../../../../../messages/es.json'),
  fr: () => import('../../../../../messages/fr.json'),
};

const LOCALES: { code: Locale; name: string; flag: string }[] = [
  // each language is listed by its own name
  { code: 'pt', name: 'Português', flag: '🇵🇹' }, // i18n-ignore
  { code: 'en', name: 'English', flag: '🇬🇧' },
  { code: 'es', name: 'Español', flag: '🇪🇸' }, // i18n-ignore
  { code: 'fr', name: 'Français', flag: '🇫🇷' }, // i18n-ignore
];

const PAGE = 100;

interface HistoryEntry { at: string; action: string; by: string | null; from: string | null; to: string | null }

export default function TranslationsPage() {
  const t = useTranslations('translationsPage');
  const uiLocale = useLocale();
  const user = useAuthStore(s => s.user);
  const allowed = isPlatformAdminUser(user);

  const [locale, setLocale] = useState<Locale>('pt');
  const [search, setSearch] = useState('');
  const [onlyCorrected, setOnlyCorrected] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const qc = useQueryClient();

  // the texts that ship with the application, in the chosen language
  const { data: original } = useQuery({
    queryKey: ['translation-files', locale],
    enabled: allowed,
    staleTime: Infinity,
    queryFn: () => FILES[locale]().then(m => flattenMessages(m.default)),
  });

  const { data: overrides = {} as Flat } = useQuery({
    queryKey: ['translation-overrides', locale],
    enabled: allowed,
    queryFn: () => translationsApi.getOverridesMap(locale).then(r => r.data as Flat),
  });

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ['translation-history', locale, historyKey],
    enabled: allowed && !!historyKey,
    queryFn: () => translationsApi.history(locale, historyKey as string).then(r => r.data as HistoryEntry[]),
  });

  const errorText = (e: any) => e?.response?.data?.message || t('saveError');

  const refresh = (key: string) => {
    qc.invalidateQueries({ queryKey: ['translation-overrides', locale] });
    qc.invalidateQueries({ queryKey: ['translation-history', locale, key] });
    setFailure(null);
    setSavedKey(key);
    setTimeout(() => setSavedKey(current => (current === key ? null : current)), 2000);
  };

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => translationsApi.upsertOverride(locale, key, value),
    onSuccess: (_, { key }) => { setEditingKey(null); refresh(key); },
    onError: e => setFailure(errorText(e)),
  });

  const reset = useMutation({
    mutationFn: (key: string) => translationsApi.deleteOverride(locale, key),
    onSuccess: (_, key) => refresh(key),
    onError: e => setFailure(errorText(e)),
  });

  const suggest = useMutation({
    mutationFn: (key: string) => translationsApi.translate(PT_FLAT[key], locale).then(r => r.data.translated as string),
    onSuccess: (translated, key) => { setEditingKey(key); setEditValue(translated); setFailure(null); },
    onError: e => setFailure(errorText(e)),
  });

  const keys = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return Object.keys(PT_FLAT).filter(k =>
      (!onlyCorrected || k in overrides) &&
      (!needle ||
        k.toLowerCase().includes(needle) ||
        PT_FLAT[k].toLowerCase().includes(needle) ||
        (overrides[k] ?? original?.[k] ?? '').toLowerCase().includes(needle)),
    );
  }, [search, onlyCorrected, overrides, original]);

  if (!allowed) {
    return (
      <div className="p-6 max-w-xl mx-auto text-center py-20">
        <Lock className="w-8 h-8 text-gray-300 mx-auto mb-3" />
        <p className="text-sm text-gray-600">{t('restricted')}</p>
      </div>
    );
  }

  const correctionCount = Object.keys(overrides).length;
  const when = new Intl.DateTimeFormat(intlLocale(uiLocale), { dateStyle: 'medium', timeStyle: 'short' });

  const choose = (code: Locale) => { setLocale(code); setEditingKey(null); setHistoryKey(null); setShown(PAGE); setFailure(null); };
  const startEdit = (key: string, value: string) => { setEditingKey(key); setEditValue(value); setFailure(null); };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2 bg-blue-50 rounded-lg">
            <Languages className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
            <p className="text-sm text-gray-500">{t('subtitle')}</p>
          </div>
        </div>
      </div>

      {/* Controls bar */}
      <div className="bg-white border rounded-xl p-4 mb-6">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-600">{t('translateTo')}</span>
            <div className="flex gap-1">
              {LOCALES.map(l => (
                <button
                  key={l.code}
                  onClick={() => choose(l.code)}
                  aria-pressed={locale === l.code}
                  className={cn(
                    'flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors',
                    locale === l.code ? 'bg-blue-600 text-white border-blue-600' : 'text-gray-600 border-gray-300 hover:bg-gray-50',
                  )}
                >
                  <span>{l.flag}</span>
                  <span>{l.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="text-sm text-gray-500">
            <span className="font-medium text-gray-900">{correctionCount}</span> {t('manualOverrides')} ·{' '}
            <span className="font-medium text-gray-900">{keys.length}</span> {t('totalKeys')}
          </div>

          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => { setSearch(e.target.value); setShown(PAGE); }}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={onlyCorrected} onChange={e => { setOnlyCorrected(e.target.checked); setShown(PAGE); }} />
            {t('onlyCorrected')}
          </label>
        </div>

        <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{t('howItWorks')} {t('deeplNote')}</span>
        </div>
        {failure && <p role="alert" className="mt-3 text-sm text-red-700">{failure}</p>}
      </div>

      {/* Table */}
      <div className="bg-white border rounded-xl overflow-hidden">
        <div className="grid grid-cols-12 bg-gray-50 border-b px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">
          <div className="col-span-3">{t('colKey')}</div>
          <div className="col-span-4">🇵🇹 {t('colPortuguese')}</div>
          <div className="col-span-4">{LOCALES.find(l => l.code === locale)?.flag} {t('colTranslation')}</div>
          <div className="col-span-1 text-center">{t('colActions')}</div>
        </div>

        {!original ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-300" /></div>
        ) : (
          <div className="divide-y divide-gray-100">
            {keys.slice(0, shown).map(key => {
              const base = original[key] ?? '';
              const correction = overrides[key];
              const current = correction ?? base;
              const stale = correction !== undefined && !canReplace(base, correction);
              const isEditing = editingKey === key;
              const invalid = isEditing && !canReplace(base, editValue);

              return (
                <Fragment key={key}>
                  <div className={cn('grid grid-cols-12 px-4 py-3 items-start', correction !== undefined ? 'bg-blue-50/30' : 'hover:bg-gray-50')}>
                    <div className="col-span-3 pr-3">
                      <code className="text-xs text-gray-500 break-all">{key}</code>
                      {correction !== undefined && (
                        <span className={cn('ml-1 text-xs px-1 rounded', stale ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-600')}>
                          {stale ? t('ignoredBadge') : t('manualBadge')}
                        </span>
                      )}
                    </div>

                    <div className="col-span-4 pr-3 text-sm text-gray-700 break-words">{PT_FLAT[key]}</div>

                    <div className="col-span-4 pr-3">
                      {isEditing ? (
                        <div>
                          <textarea
                            autoFocus
                            rows={Math.min(8, Math.max(2, Math.ceil(editValue.length / 45)))}
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Escape') setEditingKey(null); }}
                            aria-label={key}
                            aria-invalid={invalid}
                            className={cn('w-full border rounded px-2 py-1 text-sm focus:outline-none focus:ring-2', invalid ? 'border-red-300 focus:ring-red-300' : 'border-blue-300 focus:ring-blue-500')}
                          />
                          {invalid && (
                            <p className="text-xs text-red-700 mt-1">
                              {messageArgs(base)?.length ? t('invalidArgs', { args: messageArgs(base)!.join(' ') }) : t('invalidText')}
                            </p>
                          )}
                          <div className="flex gap-2 mt-1">
                            <button
                              onClick={() => save.mutate({ key, value: editValue })}
                              disabled={invalid || editValue === current || save.isPending}
                              className="flex items-center gap-1 px-2 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 disabled:opacity-50"
                            >
                              <Save className="w-3 h-3" /> {t('save')}
                            </button>
                            <button onClick={() => setEditingKey(null)} className="px-2 py-1 border border-gray-300 rounded text-xs hover:bg-gray-50">
                              {t('cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEdit(key, current)}
                          title={t('edit')}
                          className="w-full text-left text-sm text-gray-800 break-words rounded px-1 -mx-1 py-0.5 min-h-[24px] hover:bg-blue-100"
                        >
                          {savedKey === key
                            ? <span className="text-green-600 flex items-center gap-1"><Check className="w-3 h-3" /> {t('saved')}</span>
                            : current}
                        </button>
                      )}
                    </div>

                    <div className="col-span-1 flex justify-center flex-wrap gap-1">
                      {locale !== 'pt' && (
                        <button
                          onClick={() => suggest.mutate(key)}
                          disabled={suggest.isPending}
                          title={t('translateWithDeepL')}
                          aria-label={t('translateWithDeepL')}
                          className="p-1.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-40"
                        >
                          <Zap className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setHistoryKey(historyKey === key ? null : key)}
                        title={t('history')}
                        aria-label={t('history')}
                        aria-expanded={historyKey === key}
                        className="p-1.5 rounded text-gray-300 hover:text-gray-700 hover:bg-gray-100"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      {correction !== undefined && (
                        <button
                          onClick={() => reset.mutate(key)}
                          title={t('resetTranslation')}
                          aria-label={t('resetTranslation')}
                          className="p-1.5 rounded text-gray-300 hover:text-red-500 hover:bg-red-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {historyKey === key && (
                    <div className="px-4 py-3 bg-gray-50 text-xs text-gray-600 space-y-2">
                      <p>{t('originalText')} <span className="text-gray-900">{base}</span></p>
                      {historyLoading && <Loader2 className="w-4 h-4 animate-spin text-gray-300" />}
                      {history?.length === 0 && <p className="text-gray-400">{t('noHistory')}</p>}
                      {history?.map(h => (
                        <div key={h.at} className="flex items-start gap-3">
                          <span className="whitespace-nowrap">{when.format(new Date(h.at))}</span>
                          <span className="whitespace-nowrap">{h.by ?? '—'}</span>
                          <span className="flex-1 break-words text-gray-900">{h.to ?? t('removed')}</span>
                          {h.to !== null && h.to !== current && (
                            <button onClick={() => startEdit(key, h.to as string)} className="text-blue-600 hover:underline whitespace-nowrap">
                              {t('useAgain')}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
        )}

        {original && keys.length === 0 && <div className="text-center py-12 text-gray-400">{t('noKeysFound', { search })}</div>}
        {keys.length > shown && (
          <button onClick={() => setShown(n => n + PAGE)} className="w-full py-3 text-sm text-blue-600 hover:bg-blue-50 border-t">
            {t('showMore', { count: keys.length - shown })}
          </button>
        )}
      </div>

      <p className="mt-4 text-xs text-gray-400 text-center">
        {t('footer', { total: Object.keys(PT_FLAT).length, overrides: correctionCount, locale: locale.toUpperCase() })}
      </p>
    </div>
  );
}
