'use client';

import { useTranslations } from 'next-intl';
import { FORMATS, Options, help, input, label } from './shared';

export interface ContentForm {
  title: string;
  formats: string[];
  channel: string;
  businessUnit: string;
  audience: string;
  contentVersion: string;
  supplier: string;
  aiSystemId: string;
  systemVersion: string;
  ownerId: string;
  plannedAt: string;
}

export function ContentFields({ form, set, options, disabled }: {
  form: ContentForm;
  set: (key: keyof ContentForm, value: unknown) => void;
  options: Options | undefined;
  disabled: boolean;
}) {
  const t = useTranslations('aiLabelling');

  const field = (key: keyof ContentForm, name: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div>
      <label htmlFor={`ai-l-${key}`} className={label}>{name}</label>
      <input id={`ai-l-${key}`} className={input} disabled={disabled} maxLength={300}
        value={form[key] as string} onChange={(e) => set(key, e.target.value)} {...props} />
      {hint && <p className={help}>{hint}</p>}
    </div>
  );

  const toggle = (format: string) => set('formats', form.formats.includes(format)
    ? form.formats.filter((f) => f !== format)
    : FORMATS.filter((f) => f === format || form.formats.includes(f)));

  const systems = (options?.systems ?? []).filter((s) => !s.retiredAt || s.id === form.aiSystemId);

  return (
    <div className="space-y-4">
      {field('title', t('titleField'))}
      <fieldset>
        <legend className={label}>{t('formats')}</legend>
        <div className="flex flex-wrap gap-4">
          {FORMATS.map((f) => (
            <label key={f} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.formats.includes(f)} disabled={disabled} onChange={() => toggle(f)} />
              {t(`format_${f}`)}
            </label>
          ))}
        </div>
        <p className={help}>{t('formatsHint')}</p>
      </fieldset>
      <div className="grid sm:grid-cols-2 gap-4">
        {field('channel', t('channel'), {}, t('channelHint'))}
        {field('audience', t('audience'))}
        {field('businessUnit', t('businessUnit'))}
        {field('plannedAt', t('plannedAt'), { type: 'date' })}
        <div>
          <label htmlFor="ai-l-system" className={label}>{t('aiSystem')}</label>
          <select id="ai-l-system" className={input} disabled={disabled} value={form.aiSystemId}
            onChange={(e) => set('aiSystemId', e.target.value)}>
            <option value="">{t('none')}</option>
            {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <p className={help}>{t('inventoryHint')}</p>
        </div>
        {field('systemVersion', t('systemVersion'), { maxLength: 100 })}
        <div>
          <label htmlFor="ai-l-owner" className={label}>{t('owner')}</label>
          <select id="ai-l-owner" className={input} disabled={disabled} value={form.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
            <option value="">{t('none')}</option>
            {(options?.owners ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
        {field('contentVersion', t('contentVersion'), { maxLength: 100 })}
        {field('supplier', t('supplier'), {}, t('supplierHint'))}
      </div>
    </div>
  );
}
