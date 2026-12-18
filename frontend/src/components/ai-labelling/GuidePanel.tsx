'use client';

// The guide: who has to do what, the label kit, the image label tool, the marker inspector and the other
// duties of art. 50 that sit on the AI systems of the inventory.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { AI_LABELLING_COURSE_HREF, getAiLabellingCourse } from '@/lib/content/courses/ai-labelling';
import { Download, ExternalLink } from 'lucide-react';
import { aiLabellingApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  Corner, LabelKind, Marker, Tone, drawLabel, drawOfficialLabel, findMarkers, loadOfficialIcon, officialIconPath, withXmp,
} from './image-label';
import {
  Badge, CopyButton, EU_LINKS, LANGUAGES, LANGUAGE_NAMES, Language, Policy, PolicyView, Wording, help, input, label, primary,
} from './shared';

// the word next to "AI", in the language of the label, whatever the language of the screen
const BADGE_WORDS: Record<Language, Record<LabelKind, string>> = {
  pt: { GENERATED: 'Gerado', MODIFIED: 'Modificado', BASIC: '' }, // i18n-ignore
  en: { GENERATED: 'Generated', MODIFIED: 'Modified', BASIC: '' },
  es: { GENERATED: 'Generado', MODIFIED: 'Modificado', BASIC: '' }, // i18n-ignore
  fr: { GENERATED: 'Généré', MODIFIED: 'Modifié', BASIC: '' }, // i18n-ignore
};
const MAX_IMAGE = 40 * 1024 * 1024;
const MAX_INSPECT = 200 * 1024 * 1024;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const htmlNotice = (lang: Language, text: string) =>
  `<p role="note" lang="${lang}" style="border-left:4px solid #1e40af;padding:8px 12px;background:#f1f5f9;color:#0f172a">\n  <strong>AI</strong> · ${escapeHtml(text)}\n</p>`;

export function GuidePanel() {
  const t = useTranslations('aiLabelling');
  const course = getAiLabellingCourse(useLocale());
  const view = useQuery({ queryKey: ['ai-labelling', 'policy'], queryFn: () => aiLabellingApi.policy().then((r) => r.data as PolicyView) });

  return (
    <div className="space-y-5 max-w-4xl">
      <section className="rounded-xl border bg-white p-5 space-y-3">
        <h2 className="font-semibold text-gray-900">{t('guideTitle')}</h2>
        <dl className="space-y-2.5 text-sm">
          {['Provider', 'Deepfake', 'Text', 'Systems', 'Not'].map((k) => (
            <div key={k}>
              <dt className="font-medium text-gray-900">{t(`guide${k}Title`)}</dt>
              <dd className="text-gray-600">{t(`guide${k}`)}</dd>
            </div>
          ))}
        </dl>
        <Link href={AI_LABELLING_COURSE_HREF} className="inline-block text-sm font-medium text-blue-700 hover:underline">
          {course.ui.card}: {course.title}
        </Link>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm">
          {EU_LINKS.map((l) => (
            <li key={l.key}>
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                {t(l.key)} <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      {view.data && <Kit policy={view.data.policy} />}
      <ImageLabel />
      <EuIcons />
      <Inspector />
      <Systems />
    </div>
  );
}

function Kit({ policy }: { policy: Policy }) {
  const t = useTranslations('aiLabelling');
  const [lang, setLang] = useState<Language>('pt');
  const w: Wording = policy.wording[lang];

  const block = (title: string, hint: string, value: string, code = false) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-gray-900">{title}</h3>
        <CopyButton text={value} />
      </div>
      <p className={help}>{hint}</p>
      {code
        ? <pre className="overflow-x-auto rounded-lg bg-gray-900 text-gray-100 text-xs p-3">{value}</pre>
        : <p lang={lang} className="rounded-lg border bg-gray-50 px-3 py-2 text-sm whitespace-pre-wrap">{value}</p>}
    </div>
  );

  return (
    <section className="rounded-xl border bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-gray-900">{t('kitTitle')}</h2>
        <label className="inline-flex items-center gap-2 text-sm">
          {t('language')}
          <select className={cn(input, 'w-auto')} value={lang} onChange={(e) => setLang(e.target.value as Language)}>
            {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
          </select>
        </label>
      </div>
      <p className={help}>{t('kitIntro')}</p>
      {block(t('wording_generated'), t('kitCaptionHint'), `AI · ${w.generated}`)}
      {block(t('wording_modified'), t('kitCaptionHint'), `AI · ${w.modified}`)}
      {block(t('kitText'), t('kitTextHint'), w.text)}
      {block(t('kitHtml'), t('kitHtmlHint'), htmlNotice(lang, w.text), true)}
      {block(t('kitAudio'), t('kitAudioHint'), w.audio)}
      {block(t('kitVideo'), t('kitVideoHint'), `AI · ${w.generated}\n${w.audio}`)}
    </section>
  );
}

function ImageLabel() {
  const t = useTranslations('aiLabelling');
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<LabelKind>('GENERATED');
  const [lang, setLang] = useState<Language>('pt');
  const [corner, setCorner] = useState<Corner>('TR');
  const [tone, setTone] = useState<Tone>('DARK');
  const [style, setStyle] = useState<'OFFICIAL' | 'WORDS'>('OFFICIAL');
  const [icon, setIcon] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (style !== 'OFFICIAL') return;
    let current = true;
    setIcon(null);
    loadOfficialIcon(officialIconPath(kind, tone))
      .then((loaded) => { if (current) setIcon(loaded); })
      .catch(() => { if (current) setError(t('stampIconError')); });
    return () => { current = false; };
  }, [style, kind, tone, t]);

  useEffect(() => {
    if (!canvas.current || !image) return;
    if (style === 'WORDS') drawLabel(canvas.current, image, { words: BADGE_WORDS[lang][kind], corner, tone });
    else if (icon) drawOfficialLabel(canvas.current, image, icon, corner);
  }, [image, style, icon, kind, lang, corner, tone]);

  async function open(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_IMAGE) throw new Error('size');
      setImage(await createImageBitmap(file));
      setName(file.name.replace(/\.[^.]+$/, ''));
    } catch {
      setImage(null);
      setError(t('stampError'));
    }
  }

  function download() {
    canvas.current?.toBlob(async (blob) => {
      if (!blob) return setError(t('stampError'));
      const bytes = withXmp(new Uint8Array(await blob.arrayBuffer()), kind);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name || 'imagem'}-AI.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  const select = <V extends string>(id: string, text: string, value: V, onChange: (v: V) => void, options: [V, string][]) => (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <select id={id} className={input} value={value} onChange={(e) => onChange(e.target.value as V)}>
        {options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </div>
  );

  return (
    <section className="rounded-xl border bg-white p-5 space-y-4">
      <h2 className="font-semibold text-gray-900">{t('stampTitle')}</h2>
      <p className={help}>{t('stampIntro')}</p>
      <div>
        <label htmlFor="ai-s-file" className={label}>{t('stampFile')}</label>
        <input id="ai-s-file" type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={(e) => open(e.target.files?.[0])} />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
        {select('ai-s-style', t('stampStyle'), style, setStyle, [['OFFICIAL', t('style_OFFICIAL')], ['WORDS', t('style_WORDS')]])}
        {select('ai-s-kind', t('stampKind'), kind, setKind, [['GENERATED', t('icon_AI_GENERATED')], ['MODIFIED', t('icon_AI_MODIFIED')], ['BASIC', t('icon_AI')]])}
        {style === 'WORDS' && select('ai-s-lang', t('language'), lang, setLang, LANGUAGES.map((l): [Language, string] => [l, LANGUAGE_NAMES[l]]))}
        {select('ai-s-corner', t('stampPosition'), corner, setCorner, (['TR', 'TL', 'BR', 'BL'] as const).map((c): [Corner, string] => [c, t(`corner_${c}`)]))}
        {select('ai-s-tone', t('stampColor'), tone, setTone, [['DARK', t('tone_DARK')], ['LIGHT', t('tone_LIGHT')]])}
      </div>
      {style === 'OFFICIAL' && kind !== 'BASIC' && <p className={help}>{t('officialWordsHint')}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <canvas ref={canvas} role="img" aria-label={t('stampPreview')} className={cn('max-w-full max-h-96 rounded-lg border', !image && 'hidden')} />
      {image && (style === 'WORDS' || icon) && (
        <button type="button" onClick={download} className={cn(primary, 'inline-flex items-center gap-1.5')}>
          <Download className="w-4 h-4" /> {t('stampDownload')}
        </button>
      )}
      <p className={help}>{t('stampWarning')}</p>
    </section>
  );
}

function EuIcons() {
  const t = useTranslations('aiLabelling');
  const page = EU_LINKS.find((l) => l.key === 'linkIcons')!;
  return (
    <section className="rounded-xl border bg-white p-5 space-y-3">
      <h2 className="font-semibold text-gray-900">{t('euIconsTitle')}</h2>
      <p className={help}>{t('euIconsText')}</p>
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {(['BASIC', 'GENERATED', 'MODIFIED'] as const).flatMap((kind) => (['DARK', 'LIGHT'] as const).map((tone) => {
          const path = officialIconPath(kind, tone);
          const name = `${t(kind === 'BASIC' ? 'icon_AI' : `icon_AI_${kind}`)} · ${t(`tone_${tone}`)}`;
          return (
            <li key={path} className="space-y-1.5">
              {/* a white icon needs a dark background to be seen */}
              <div className={cn('flex h-20 items-center justify-center rounded-lg border p-3', tone === 'LIGHT' ? 'bg-gray-800' : 'bg-gray-100')}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={path} alt={name} className="max-h-full max-w-full" />
              </div>
              <a href={path} download className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">
                <Download className="w-3.5 h-3.5" /> {name}
              </a>
            </li>
          );
        }))}
      </ul>
      <a href={page.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">
        {t(page.key)} <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </section>
  );
}

function Inspector() {
  const t = useTranslations('aiLabelling');
  const [result, setResult] = useState<{ name: string; found: Marker[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function inspect(file: File | undefined) {
    setResult(null);
    setError(null);
    if (!file) return;
    try {
      if (file.size > MAX_INSPECT) throw new Error('size');
      setResult({ name: file.name, found: findMarkers(new Uint8Array(await file.arrayBuffer())) });
    } catch {
      setError(t('inspectError'));
    }
  }

  return (
    <section className="rounded-xl border bg-white p-5 space-y-3">
      <h2 className="font-semibold text-gray-900">{t('inspectTitle')}</h2>
      <p className={help}>{t('inspectIntro')}</p>
      <div>
        <label htmlFor="ai-i-file" className={label}>{t('inspectFile')}</label>
        <input id="ai-i-file" type="file" className="text-sm" onChange={(e) => inspect(e.target.files?.[0])} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {result && (
        <div role="status" className="rounded-lg border bg-gray-50 p-3 text-sm space-y-1">
          <p className="font-medium break-all">{result.name}</p>
          {result.found.length
            ? <ul className="list-disc pl-5">{result.found.map((m) => <li key={m}>{t(`marker_${m}`)}</li>)}</ul>
            : <p>{t('inspectNothing')}</p>}
          <p className={help}>{t('inspectLimit')}</p>
        </div>
      )}
    </section>
  );
}

function Systems() {
  const t = useTranslations('aiLabelling');
  const list = useQuery({ queryKey: ['ai-labelling', 'systems'], queryFn: () => aiLabellingApi.systems().then((r) => r.data as any[]) });

  return (
    <section className="rounded-xl border bg-white p-5 space-y-3">
      <h2 className="font-semibold text-gray-900">{t('systemsTitle')}</h2>
      <p className={help}>{t('systemsIntro')}</p>
      {list.data?.length === 0 && <p className="text-sm text-gray-500">{t('systemsNone')}</p>}
      <ul className="divide-y">
        {(list.data ?? []).map((s) => (
          <li key={s.id} className="py-3 space-y-1.5">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-900">
              {s.name}
              {!s.classified && <Badge className="bg-amber-50 text-amber-800">{t('sysUnclassified')}</Badge>}
              {s.generates && <Badge className="bg-blue-50 text-blue-700">{t('sysGenerates')}</Badge>}
            </p>
            {s.chatbot && <Notice title={t('sysChatbot')} text={t('sysChatbotNotice')} />}
            {s.emotionOrBiometric && <Notice title={t('sysEmotion')} text={t('sysEmotionNotice')} />}
          </li>
        ))}
      </ul>
      <Link href="/ai-governance" className="text-sm text-blue-700 hover:underline">{t('openInventory')}</Link>
    </section>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border bg-gray-50 px-3 py-2 text-sm space-y-1">
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium text-gray-700">{title}</p>
        <CopyButton text={text} />
      </div>
      <p className="text-gray-600">{text}</p>
    </div>
  );
}
