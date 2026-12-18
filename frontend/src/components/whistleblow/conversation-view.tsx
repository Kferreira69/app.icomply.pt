'use client';

// The conversation between the reporter and who handles the case, as both sides see it.
import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Paperclip, Plus } from 'lucide-react';
import { intlLocale } from '@/i18n/format';
import { errorMessage } from '@/lib/download';
import { cn } from '@/lib/utils';

export interface ConversationFile { id: string; name: string; size: number }

export interface ConversationThread {
  id: string;
  subject: string;
  messages: Array<{
    id: string;
    fromReporter: boolean;
    author?: string | null;
    body: string;
    createdAt: string;
    readAt: string | null;
    files: ConversationFile[];
  }>;
}

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.txt,.docx,.xlsx,.odt,.ods';
const FIELD = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm';

const sizeText = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function ConversationView({ threads, canWrite, viewer, onSend, onDownload }: {
  threads: ConversationThread[];
  canWrite: boolean;
  viewer: 'reporter' | 'team';
  onSend: (form: FormData) => Promise<void>;
  onDownload: (file: ConversationFile) => Promise<void>;
}) {
  const t = useTranslations('whistleblow.conversation');
  const intl = intlLocale(useLocale());
  // `null`: writing about a new subject. Until the person chooses, the latest one.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const thread = chosen === null ? undefined : threads.find((x) => x.id === chosen) ?? threads.at(-1);
  const writingNew = canWrite && !thread;

  const clearFiles = () => {
    setFiles([]);
    if (picker.current) picker.current.value = '';
  };

  const pick = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const problem =
      picked.length > MAX_FILES ? t('tooMany') : picked.some((f) => f.size > MAX_BYTES) ? t('tooBig') : '';
    setError(problem);
    if (problem) clearFiles();
    else setFiles(picked);
  };

  const send = async () => {
    const form = new FormData();
    if (thread) form.append('threadId', thread.id);
    else form.append('subject', subject);
    form.append('body', body);
    files.forEach((f) => form.append('files', f));
    setSending(true);
    setError('');
    try {
      await onSend(form);
      setSubject('');
      setBody('');
      clearFiles();
      // A new subject is the last one of the answer.
      setChosen(thread?.id);
    } catch (e) {
      setError((await errorMessage(e)) ?? t('failed'));
    }
    setSending(false);
  };

  const download = async (file: ConversationFile) => {
    setError('');
    try {
      await onDownload(file);
    } catch (e) {
      setError((await errorMessage(e)) ?? t('failed'));
    }
  };

  const mine = (fromReporter: boolean) => fromReporter === (viewer === 'reporter');
  const authorName = (fromReporter: boolean, author?: string | null) => {
    if (fromReporter) return viewer === 'reporter' ? t('you') : t('reporter');
    return viewer === 'reporter' ? t('handler') : author ?? t('handler');
  };

  return (
    <div className="space-y-3">
      {(threads.length > 0 || canWrite) && (
        <div className="flex flex-wrap gap-2">
          {threads.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setChosen(x.id)}
              aria-pressed={x.id === thread?.id}
              className={cn(
                'max-w-full truncate rounded-full border px-3 py-1 text-xs',
                x.id === thread?.id ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-300 text-gray-600',
              )}
            >
              {x.subject}
            </button>
          ))}
          {canWrite && threads.length > 0 && (
            <button
              type="button"
              onClick={() => setChosen(null)}
              aria-pressed={!thread}
              className={cn(
                'flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs',
                !thread ? 'border-blue-600 text-blue-700' : 'border-gray-300 text-gray-600',
              )}
            >
              <Plus className="w-3 h-3" /> {t('newSubject')}
            </button>
          )}
        </div>
      )}

      {!threads.length && <p className="text-sm text-gray-500">{t('empty')}</p>}

      {thread && (
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {thread.messages.map((m) => (
            <li
              key={m.id}
              className={cn('rounded-lg border p-3', mine(m.fromReporter) ? 'ml-6 border-blue-100 bg-blue-50' : 'mr-6 border-gray-200 bg-gray-50')}
            >
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                <span className="font-medium text-gray-700">{authorName(m.fromReporter, m.author)}</span>
                <span>{new Date(m.createdAt).toLocaleString(intl)}</span>
                {mine(m.fromReporter) && m.readAt && (
                  <span className="flex items-center gap-1 text-green-700"><Check className="w-3 h-3" /> {t('read')}</span>
                )}
              </p>
              {m.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-800">{m.body}</p>}
              {m.files.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => download(file)}
                  className="mt-1 flex max-w-full items-center gap-1 text-sm text-blue-700 underline"
                >
                  <Paperclip className="w-3 h-3 flex-shrink-0" />
                  <span className="truncate">{file.name}</span>
                  <span className="flex-shrink-0 text-xs text-gray-500">({sizeText(file.size)})</span>
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}

      {canWrite && (
        <div className="space-y-2 border-t pt-3">
          {writingNew && (
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={200}
              aria-label={t('subject')}
              placeholder={t('subject')}
              className={FIELD}
            />
          )}
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={5000}
            aria-label={t('message')}
            placeholder={t('message')}
            className={FIELD}
          />
          <input
            ref={picker}
            type="file"
            multiple
            accept={ACCEPT}
            aria-label={t('attach')}
            onChange={(e) => pick(e.target.files)}
            className="block w-full text-xs text-gray-600"
          />
          <p className="text-xs text-gray-500">{t('filesHint')}</p>
          {viewer === 'reporter' && <p className="text-xs text-amber-700">{t('metadataWarning')}</p>}
          <button
            type="button"
            onClick={send}
            disabled={sending || (!body.trim() && !files.length) || (writingNew && !subject.trim())}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {t(sending ? 'sending' : 'send')}
          </button>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
