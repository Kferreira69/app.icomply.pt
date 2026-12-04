'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/format';
import { whistleblowApi } from '@/lib/api';
import {
  Shield, AlertCircle, ChevronDown, ChevronUp, Plus, Trash2,
  CheckCircle, Lock, Eye, EyeOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// codes sent to the API; their names are in the messages
const CATEGORIES = [
  'CORRUPTION', 'FRAUD', 'BRIBERY', 'CONFLICT_OF_INTEREST', 'ABUSE_OF_POWER', 'EMBEZZLEMENT',
  'MISUSE_OF_INFORMATION', 'DATA_BREACH', 'WORKPLACE_HARASSMENT', 'SAFETY_VIOLATION', 'ENVIRONMENTAL_VIOLATION', 'OTHER',
];

const RELATIONS = ['EMPLOYEE', 'CONTRACTOR', 'SUPPLIER', 'FORMER_EMPLOYEE', 'OTHER'];

type Step = 'form' | 'success';

interface Person {
  role: 'ACCUSED' | 'WITNESS';
  name: string;
  jobTitle: string;
  department: string;
}

export default function SubmitWhistleblowPage() {
  const t = useTranslations('whistleblow');
  const locale = useLocale();
  // Which organisation's channel this is comes in the link (?org=). There is no fallback: a report must never
  // reach an organisation the reporter did not choose. null = not read yet.
  const [orgSlug, setOrgSlug] = useState<string | null>(null);
  useEffect(() => {
    setOrgSlug(new URLSearchParams(window.location.search).get('org')?.trim() ?? '');
  }, []);

  const [step, setStep] = useState<Step>('form');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [showPersons, setShowPersons] = useState(false);
  const [persons, setPersons] = useState<Person[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showToken, setShowToken] = useState(false);

  const [form, setForm] = useState({
    category: '',
    subject: '',
    description: '',
    incidentDate: '',
    incidentLocation: '',
    repeatOffense: false,
    witnesses: '',
    // Reporter
    reporterName: '',
    reporterEmail: '',
    reporterPhone: '',
    reporterDept: '',
    reporterRelation: '',
  });

  const update = (field: string, value: any) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const addPerson = (role: 'ACCUSED' | 'WITNESS') => {
    setPersons(prev => [...prev, { role, name: '', jobTitle: '', department: '' }]);
    setShowPersons(true);
  };

  const removePerson = (i: number) =>
    setPersons(prev => prev.filter((_, idx) => idx !== i));

  const updatePerson = (i: number, field: string, value: string) =>
    setPersons(prev => prev.map((p, idx) => (idx === i ? { ...p, [field]: value } : p)));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.category) e.category = t('public.error.category');
    if (!form.subject.trim()) e.subject = t('public.error.subjectRequired');
    if (form.subject.trim().length < 10) e.subject = t('public.error.subjectShort');
    if (!form.description.trim()) e.description = t('public.error.descriptionRequired');
    if (form.description.trim().length < 50)
      e.description = t('public.error.descriptionShort');
    if (!isAnonymous) {
      if (!form.reporterName.trim()) e.reporterName = t('public.error.nameRequired');
      if (!form.reporterRelation) e.reporterRelation = t('public.error.relationRequired');
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!orgSlug || !validate()) return;
    setSubmitting(true);
    try {
      const res = await whistleblowApi.submit(orgSlug, {
        ...form,
        isAnonymous,
        persons: persons.filter(p => p.name.trim()),
        incidentDate: form.incidentDate || undefined,
      });
      // Only an answer with the reporter's token means the report was recorded.
      if (res.data?.secureToken) {
        setResult(res.data);
        setStep('success');
      } else {
        setErrors({ submit: t('public.error.submit') });
      }
    } catch (err: any) {
      const status = err.response?.status;
      setErrors({
        submit: status === 404 ? t('public.error.orgNotFound')
          : status === 429 ? t('public.error.tooMany')
          : err.response?.data?.message || t('public.error.submit'),
      });
    }
    setSubmitting(false);
  };

  if (step === 'success' && result) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-8">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900">{t('public.receivedTitle')}</h1>
            <p className="text-gray-500 mt-2 text-sm">
              {t('public.receivedText')}
            </p>
          </div>

          <div className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <p className="text-xs text-blue-600 font-semibold uppercase tracking-wide mb-1">
                {t('public.referencePublic')}
              </p>
              <p className="text-2xl font-mono font-bold text-blue-900">
                {result.referenceCode}
              </p>
              <p className="text-xs text-blue-500 mt-1">
                {t('public.referenceHint')}
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <p className="text-xs text-amber-600 font-semibold uppercase tracking-wide mb-1 flex items-center gap-1">
                <Lock className="w-3 h-3" /> {t('public.tokenPrivate')}
              </p>
              <div className="flex items-center gap-2">
                <p className="font-mono text-sm break-all text-amber-900 flex-1">
                  {showToken ? result.secureToken : '•'.repeat(32)}
                </p>
                <button
                  onClick={() => setShowToken(!showToken)}
                  aria-label={t(showToken ? 'public.hideToken' : 'public.showToken')}
                  className="text-amber-600 hover:text-amber-800"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-xs text-amber-600 mt-2">
                {t('public.tokenWarning')}
              </p>
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-sm text-gray-600 space-y-1">
              <p>📅 <strong>{t('public.ackDeadlineLabel')}</strong>{' '}
                {new Date(result.ackDeadline).toLocaleDateString(intlLocale(locale))} {t('public.businessDays')}
              </p>
              <p className="text-xs text-gray-400 mt-2">
                {t('public.legalTimeline')}
              </p>
            </div>
          </div>

          <div className="mt-6 text-center">
            <a
              href={`/denuncias/estado?token=${result.secureToken}&org=${encodeURIComponent(orgSlug ?? '')}`}
              className="inline-block px-6 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              {t('public.checkStatusLink')}
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (orgSlug === '') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-8 text-center">
          <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-gray-900">{t('public.noOrgTitle')}</h1>
          <p className="text-gray-500 mt-2 text-sm">{t('public.noOrgText')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800">
      {/* Header */}
      <div className="bg-white/10 backdrop-blur border-b border-white/10 px-4 py-4">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-white font-bold text-lg">{t('title')}</h1>
            <p className="text-white/60 text-xs">
              {t('public.channelSubtitle')}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto p-4 pb-12">
        {/* Legal notice */}
        <div className="mt-6 mb-4 bg-blue-900/40 border border-blue-500/30 rounded-xl p-4 text-blue-100 text-sm">
          <p className="font-semibold mb-1">{t('public.privacyTitle')}</p>
          <p className="text-blue-200 text-xs">
            {t('public.privacyText')}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          {/* Anonymity toggle */}
          <div className="p-6 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700 mb-3">{t('public.howSubmit')}</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setIsAnonymous(true)}
                className={cn(
                  'p-4 rounded-xl border-2 text-left transition-all',
                  isAnonymous
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300',
                )}
              >
                <p className="font-semibold text-sm text-gray-800">🕵️ {t('anonymous')}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {t('public.anonymousHint')}
                </p>
              </button>
              <button
                onClick={() => setIsAnonymous(false)}
                className={cn(
                  'p-4 rounded-xl border-2 text-left transition-all',
                  !isAnonymous
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300',
                )}
              >
                <p className="font-semibold text-sm text-gray-800">👤 {t('identified')}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {t('public.identifiedHint')}
                </p>
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Reporter info (if not anonymous) */}
            {!isAnonymous && (
              <div className="p-4 bg-gray-50 rounded-xl space-y-4">
                <p className="text-sm font-semibold text-gray-700">{t('public.yourData')}</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('public.fullNameRequired')}
                    </label>
                    <input
                      value={form.reporterName}
                      maxLength={200}
                      onChange={e => update('reporterName', e.target.value)}
                      className={cn(
                        'w-full border rounded-lg px-3 py-2 text-sm',
                        errors.reporterName ? 'border-red-400' : 'border-gray-300',
                      )}
                      placeholder={t('public.yourName')}
                    />
                    {errors.reporterName && (
                      <p className="text-xs text-red-500 mt-1">{errors.reporterName}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('public.relationLabel')}
                    </label>
                    <select
                      value={form.reporterRelation}
                      onChange={e => update('reporterRelation', e.target.value)}
                      className={cn(
                        'w-full border rounded-lg px-3 py-2 text-sm',
                        errors.reporterRelation ? 'border-red-400' : 'border-gray-300',
                      )}
                    >
                      <option value="">{t('public.select')}</option>
                      {RELATIONS.map(r => (
                        <option key={r} value={r}>{t(`public.relation.${r}`)}</option>
                      ))}
                    </select>
                    {errors.reporterRelation && (
                      <p className="text-xs text-red-500 mt-1">{errors.reporterRelation}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('public.emailOptional')}
                    </label>
                    <input
                      type="email"
                      value={form.reporterEmail}
                      maxLength={254}
                      onChange={e => update('reporterEmail', e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder={t('public.emailPlaceholder')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      {t('public.departmentOptional')}
                    </label>
                    <input
                      value={form.reporterDept}
                      maxLength={200}
                      onChange={e => update('reporterDept', e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      placeholder={t('public.department')}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Category */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('public.categoryLabel')}
              </label>
              <select
                value={form.category}
                onChange={e => update('category', e.target.value)}
                className={cn(
                  'w-full border rounded-lg px-3 py-2 text-sm',
                  errors.category ? 'border-red-400' : 'border-gray-300',
                )}
              >
                <option value="">{t('public.selectCategory')}</option>
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{t(`category.${c}`)}</option>
                ))}
              </select>
              {errors.category && (
                <p className="text-xs text-red-500 mt-1">{errors.category}</p>
              )}
            </div>

            {/* Subject */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('public.subjectLabel')}
              </label>
              <input
                value={form.subject}
                maxLength={300}
                onChange={e => update('subject', e.target.value)}
                className={cn(
                  'w-full border rounded-lg px-3 py-2 text-sm',
                  errors.subject ? 'border-red-400' : 'border-gray-300',
                )}
                placeholder={t('public.subjectPlaceholder')}
              />
              {errors.subject && (
                <p className="text-xs text-red-500 mt-1">{errors.subject}</p>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('public.descriptionLabel')}
              </label>
              <textarea
                rows={6}
                value={form.description}
                maxLength={20000}
                onChange={e => update('description', e.target.value)}
                className={cn(
                  'w-full border rounded-lg px-3 py-2 text-sm resize-none',
                  errors.description ? 'border-red-400' : 'border-gray-300',
                )}
                placeholder={t('public.descriptionPlaceholder')}
              />
              <div className="flex justify-between mt-1">
                {errors.description ? (
                  <p className="text-xs text-red-500">{errors.description}</p>
                ) : <span />}
                <p className="text-xs text-gray-400">{t('public.characters', { count: form.description.length })}</p>
              </div>
            </div>

            {/* Optional fields */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {t('public.incidentDate')}
                </label>
                <input
                  type="date"
                  value={form.incidentDate}
                  onChange={e => update('incidentDate', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {t('public.incidentLocation')}
                </label>
                <input
                  value={form.incidentLocation}
                  maxLength={300}
                  onChange={e => update('incidentLocation', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  placeholder={t('public.locationPlaceholder')}
                />
              </div>
            </div>

            {/* Repeat offense */}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.repeatOffense}
                onChange={e => update('repeatOffense', e.target.checked)}
                className="w-4 h-4 rounded text-blue-600"
              />
              <span className="text-sm text-gray-700">
                {t('public.recurring')}
              </span>
            </label>

            {/* Persons involved */}
            <div>
              <button
                type="button"
                onClick={() => setShowPersons(!showPersons)}
                className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-800"
              >
                {showPersons ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {t('public.personsInvolved')}
                {persons.length > 0 && (
                  <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full">
                    {persons.length}
                  </span>
                )}
              </button>

              {showPersons && (
                <div className="mt-3 space-y-3">
                  {persons.map((p, i) => (
                    <div key={i} className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className={cn(
                          'text-xs font-semibold px-2 py-0.5 rounded-full',
                          p.role === 'ACCUSED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-gray-100 text-gray-600',
                        )}>
                          {t(p.role === 'ACCUSED' ? 'public.accused' : 'public.witness')}
                        </span>
                        <button onClick={() => removePerson(i)} aria-label={t('public.removePerson')}>
                          <Trash2 className="w-4 h-4 text-gray-400 hover:text-red-500" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          value={p.name}
                          maxLength={200}
                          onChange={e => updatePerson(i, 'name', e.target.value)}
                          placeholder={t('public.personName')}
                          className="border border-gray-300 rounded px-2 py-1 text-xs"
                        />
                        <input
                          value={p.jobTitle}
                          maxLength={200}
                          onChange={e => updatePerson(i, 'jobTitle', e.target.value)}
                          placeholder={t('public.jobTitle')}
                          className="border border-gray-300 rounded px-2 py-1 text-xs"
                        />
                        <input
                          value={p.department}
                          maxLength={200}
                          onChange={e => updatePerson(i, 'department', e.target.value)}
                          placeholder={t('public.department')}
                          className="border border-gray-300 rounded px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <button
                      onClick={() => addPerson('ACCUSED')}
                      className="flex items-center gap-1 text-xs px-3 py-1.5 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                    >
                      <Plus className="w-3 h-3" /> {t('public.addAccused')}
                    </button>
                    <button
                      onClick={() => addPerson('WITNESS')}
                      className="flex items-center gap-1 text-xs px-3 py-1.5 border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50"
                    >
                      <Plus className="w-3 h-3" /> {t('public.addWitness')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {errors.submit && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                <p className="text-sm text-red-700">{errors.submit}</p>
              </div>
            )}

            {/* Submit */}
            <div className="pt-2">
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="w-full py-3 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {submitting ? t('public.submitting') : t('submitReport')}
              </button>
              <p className="text-center text-xs text-gray-400 mt-3">
                {t('public.acceptTerms')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
