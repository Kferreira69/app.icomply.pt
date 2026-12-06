'use client';

// Questionnaires of one vendor: send (standard or own template), follow up and read the answers.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Check, Copy, Eye, Paperclip, Send } from 'lucide-react';
import { vendorQuestionnaireApi } from '@/lib/api';
import { AnswersModal } from './AnswersModal';
import { useVendorAddon } from './VendorAddon';
import { usePermissions } from '@/hooks/use-permissions';

export interface Questionnaire {
  id: string;
  /** Only for who can send questionnaires. */
  token?: string;
  title: string;
  status: 'PENDING' | 'COMPLETED' | 'EXPIRED';
  expiresAt?: string;
  completedAt?: string;
  createdAt: string;
  vendorName?: string;
  vendorContact?: string;
  score: number | null;
  legacyScoring: boolean;
  attachments: { id: string; fileName: string; size: number }[];
  evaluation: null | {
    score: number | null;
    riskLevel: string | null;
    answered: number;
    total: number;
    attention: number;
    sections: {
      key: string;
      label: string;
      score: number | null;
      questions: { key: string; label: string; type: string; answer: string | null; status: 'ok' | 'partial' | 'attention' | 'unanswered' | 'info' }[];
    }[];
  };
}

const STATUS_STYLE = {
  PENDING: 'bg-blue-100 text-blue-700',
  COMPLETED: 'bg-green-100 text-green-700',
  EXPIRED: 'bg-gray-100 text-gray-600',
};

const linkFor = (token: string) => `${window.location.origin}/vendor-assessment/${token}`;

export function QuestionnaireSection({ vendor }: { vendor: any }) {
  const t = useTranslations('vendors.q');
  const qc = useQueryClient();
  const canWrite = usePermissions().can('vendors', 2);
  const [templateId, setTemplateId] = useState('standard');
  const [copied, setCopied] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const key = ['vendor-questionnaires', vendor.id];
  const { data: questionnaires = [] } = useQuery<Questionnaire[]>({
    queryKey: key,
    queryFn: () => vendorQuestionnaireApi.list(vendor.id).then((r) => r.data),
  });
  const { data: templates = [] } = useQuery<any[]>({
    queryKey: ['vendor-templates'],
    queryFn: () => vendorQuestionnaireApi.templates().then((r) => r.data),
  });

  // own templates are part of the add-on; the standard questionnaire is always there
  const addon = useVendorAddon();
  const usable = addon ? templates : templates.filter((tpl) => tpl.id === 'standard');

  const send = useMutation({
    mutationFn: () =>
      vendorQuestionnaireApi
        .create(vendor.id, { sendEmail: !!vendor.contactEmail, templateId })
        .then((r) => r.data as { emailSent: boolean }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: key });
      setNotice(
        created.emailSent
          ? { ok: true, text: t('sentTo', { email: vendor.contactEmail }) }
          : { ok: !vendor.contactEmail, text: vendor.contactEmail ? t('emailFailed') : t('copyAndSend') },
      );
    },
    onError: (e: any) => setNotice({ ok: false, text: e?.response?.data?.message ?? t('sendError') }),
  });

  const copy = (q: Questionnaire) => {
    navigator.clipboard.writeText(linkFor(q.token!));
    setCopied(q.id);
    setTimeout(() => setCopied(null), 2000);
  };

  const open = questionnaires.find((q) => q.id === viewing);

  return (
    <div className="border border-gray-100 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-gray-700">{t('title')}</h3>

      {questionnaires.length === 0 && <p className="text-xs text-gray-400">{t('none')}</p>}

      <ul className="space-y-2">
        {questionnaires.map((q) => (
          <li key={q.id} className="p-3 bg-gray-50 rounded-lg text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[q.status]}`}>{t(`status.${q.status}`)}</span>
              <span className="text-xs text-gray-400">{new Date(q.completedAt ?? q.createdAt).toLocaleDateString()}</span>
            </div>
            <p className="mt-1 text-gray-800 truncate" title={q.title}>{q.title}</p>
            {q.status === 'COMPLETED' && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500">
                  {q.score !== null && <strong className="text-gray-900 mr-2">{q.score}/100</strong>}
                  {t('attentionCount', { count: q.evaluation?.attention ?? 0 })}
                  {q.attachments.length > 0 && (
                    <span className="ml-2 inline-flex items-center gap-0.5"><Paperclip className="w-3 h-3" />{q.attachments.length}</span>
                  )}
                </span>
                <button type="button" onClick={() => setViewing(q.id)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
                  <Eye className="w-3.5 h-3.5" /> {t('viewAnswers')}
                </button>
              </div>
            )}
            {q.status === 'PENDING' && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500">
                  {q.expiresAt && t('validUntil', { date: new Date(q.expiresAt).toLocaleDateString() })}
                </span>
                {q.token && (
                  <button type="button" onClick={() => copy(q)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
                    {copied === q.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === q.id ? t('copied') : t('copyLink')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {notice && (
        <p role="status" className={`text-xs rounded-lg px-3 py-2 ${notice.ok ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{notice.text}</p>
      )}

      {canWrite && (
        <div className="flex gap-2">
          {usable.length > 1 && (
            <select aria-label={t('template')} value={templateId} onChange={(e) => setTemplateId(e.target.value)}
              className="min-w-0 flex-1 border border-gray-200 rounded-lg px-2 py-2 text-sm">
              {usable.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
            </select>
          )}
          <button type="button" onClick={() => send.mutate()} disabled={send.isPending}
            className="flex-1 py-2 px-3 border border-blue-200 text-blue-600 text-sm font-medium rounded-lg hover:bg-blue-50 disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap">
            <Send className="w-3.5 h-3.5" /> {send.isPending ? t('sending') : t('send')}
          </button>
        </div>
      )}

      {open && <AnswersModal questionnaire={open} vendor={vendor} onClose={() => setViewing(null)} />}
    </div>
  );
}
