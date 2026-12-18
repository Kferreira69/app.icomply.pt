'use client';

// AI Labelling: what the register, the record, the policy and the guide share.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Lock } from 'lucide-react';
import { api } from '@/lib/api';
import { primary, secondary } from '@/components/fria/shared';

export { Badge, dayText, errorText, help, input, label, primary, secondary } from '@/components/fria/shared';

export const FORMATS = ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO'] as const;
export const ROLES = ['DEPLOYER', 'PROVIDER', 'BOTH', 'THIRD_PARTY'] as const;
export const AI_USES = ['NONE', 'ASSISTED_EDITING', 'TRANSLATION', 'MANIPULATED', 'GENERATED'] as const;
export const ICONS = ['NONE', 'AI', 'AI_GENERATED', 'AI_MODIFIED'] as const;
export const LANGUAGES = ['pt', 'en', 'es', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { pt: 'Português', en: 'English', es: 'Español', fr: 'Français' }; // i18n-ignore
export const PLACEMENTS = [
  'IMAGE_OVERLAY', 'CAPTION', 'VIDEO_START', 'VIDEO_INTERVALS', 'VIDEO_PERSISTENT', 'AUDIO_SPOKEN_START',
  'AUDIO_SPOKEN_REPEAT', 'TEXT_TOP', 'TEXT_COLOPHON', 'INTERFACE_NOTICE', 'CREDITS',
] as const;
export const MARKINGS = ['METADATA', 'WATERMARK', 'FINGERPRINT', 'LOG'] as const;
export const CHECK_SOURCES = ['SAMPLE', 'COMPLAINT', 'SUPPLIER', 'OTHER'] as const;
export const CHECK_RESULTS = ['OK', 'NONCONFORMITY'] as const;

export const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-amber-50 text-amber-800',
  APPROVED: 'bg-blue-50 text-blue-700',
  PUBLISHED: 'bg-green-50 text-green-700',
  WITHDRAWN: 'bg-gray-100 text-gray-600',
};

export const EU_LINKS = [
  { key: 'linkAct', href: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj' },
  { key: 'linkGuidelines', href: 'https://data.europa.eu/eli/C/2026/6005/oj' },
  { key: 'linkCode', href: 'https://digital-strategy.ec.europa.eu/en/library/commission-opinion-assessment-code-practice-transparency-ai-generated-content' },
  { key: 'linkIcons', href: 'https://digital-strategy.ec.europa.eu/en/policies/eu-icons-labelling-ai-generated-content' },
] as const;

export interface Wording { generated: string; modified: string; audio: string; text: string }
export interface Policy {
  responsibleName: string | null;
  responsibleRole: string | null;
  responsibleContact: string | null;
  publicUrl: string | null;
  process: string | null;
  examples: string | null;
  resources: string | null;
  training: string | null;
  reportingChannel: string | null;
  checkEveryMonths: number;
  secondPerson: boolean;
  wording: Record<Language, Wording>;
}
export interface PolicyView { policy: Policy; updatedAt: string | null; updatedByName: string | null }

export interface Options {
  owners: { id: string; name: string }[];
  systems: { id: string; name: string; version: string | null; retiredAt: string | null }[];
}

export interface Outcome {
  blocked: boolean;
  duties: string[];
  reasons: string[];
  missing: string[];
  labelSuggested: boolean;
}

export type Assessment = Record<string, any>;
export interface Treatment {
  label: boolean | null;
  rationale: string | null;
  icon: (typeof ICONS)[number];
  language: Language;
  disclosureText: string | null;
  placements: string[];
  firstExposure: boolean;
  clear: boolean;
  accessible: boolean;
  markings: string[];
  markingTested: boolean;
  evidenceUrl: string | null;
  notes: string | null;
}

/** The places a notice can sit, for the formats of the content. */
export const placementsFor = (formats: string[]) => PLACEMENTS.filter((p) => {
  if (p === 'INTERFACE_NOTICE' || p === 'CREDITS') return true;
  if (p === 'CAPTION') return formats.some((f) => f !== 'AUDIO');
  if (p === 'IMAGE_OVERLAY') return formats.includes('IMAGE');
  if (p.startsWith('VIDEO_')) return formats.includes('VIDEO');
  if (p.startsWith('AUDIO_')) return formats.includes('AUDIO') || formats.includes('VIDEO');
  return formats.includes('TEXT');
});

/** Where the code of practice puts the notice, for each format. */
export function recommendedPlacements(formats: string[]): string[] {
  const out: string[] = [];
  if (formats.includes('IMAGE')) out.push('IMAGE_OVERLAY');
  if (formats.includes('VIDEO')) out.push('VIDEO_START', 'VIDEO_INTERVALS');
  if (formats.includes('AUDIO')) out.push('AUDIO_SPOKEN_START');
  if (formats.includes('TEXT')) out.push('TEXT_TOP');
  return out;
}

/** The wording of the policy that fits what was done to the content. */
export function standardText(wording: Wording, formats: string[], aiUse: string | null): string {
  if (formats.length === 1 && formats[0] === 'TEXT') return wording.text;
  if (formats.length === 1 && formats[0] === 'AUDIO') return wording.audio;
  return aiUse === 'MANIPULATED' || aiUse === 'TRANSLATION' ? wording.modified : wording.generated;
}

export function CopyButton({ text }: { text: string }) {
  const t = useTranslations('aiLabelling');
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the text is on screen: it can be selected by hand */ }
  }
  return (
    <button type="button" onClick={copy} className={`${secondary} inline-flex items-center gap-1.5 !py-1 !px-2.5 text-xs`}>
      {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
      <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
    </button>
  );
}

/** Asks for the add-on with one click (a support ticket). */
export function LabellingAddonNotice() {
  const t = useTranslations('aiLabelling');
  const [ticket, setTicket] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    setFailed(false);
    try {
      // written in Portuguese on purpose: it is read by our support team
      const { data } = await api.post('/support-tickets', {
        category: 'ONBOARDING', priority: 'MEDIUM',
        subject: 'Ativar o add-on AI Labelling', // i18n-ignore
        // i18n-ignore
        description: 'Gostaríamos de ativar o add-on AI Labelling (rotulagem de conteúdos de IA ao abrigo do artigo 50.º do Regulamento de IA: registo e classificação de conteúdos, política, kit de rótulos, aprovação, verificações e documentos). Por favor contactem-nos com as condições.',
      });
      setTicket(data?.ticketNumber ?? '—');
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><Lock className="w-5 h-5" /></div>
      <div className="space-y-2">
        <p className="font-semibold text-gray-900">{t('addonTitle')}</p>
        <p className="text-sm text-gray-600">{t('addonIncludes')}</p>
        <p className="text-sm text-gray-500">{t('addonStillOpen')}</p>
        {ticket
          ? <p role="status" className="text-sm text-green-700">{t('addonSent', { ticket })}</p>
          : <button type="button" onClick={request} disabled={busy} className={primary}>{t('addonRequest')}</button>}
        {failed && <p role="alert" className="text-sm text-red-600">{t('actionError')}</p>}
      </div>
    </div>
  );
}
