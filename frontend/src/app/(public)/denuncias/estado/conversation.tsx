'use client';

// The reporter's side of the conversation. The code stays in this page and travels in the body of each request.
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MessageSquare } from 'lucide-react';
import { ConversationView, type ConversationThread } from '@/components/whistleblow/conversation-view';
import { whistleblowApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';

interface Conversation { available: boolean; canWrite: boolean; threads: ConversationThread[] }

export function ReporterConversation({ token }: { token: string }) {
  const t = useTranslations('whistleblow.conversation');
  const [data, setData] = useState<Conversation | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    whistleblowApi.conversation(token)
      .then((res) => { if (current) setData(res.data); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [token]);

  if (failed) return <p className="text-sm text-red-600">{t('unavailable')}</p>;
  if (!data?.available) return null;

  return (
    <section className="space-y-2 border-t pt-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
        <MessageSquare className="w-4 h-4 text-gray-400" /> {t('title')}
      </h2>
      <p className="text-xs text-gray-500">{t(data.canWrite ? 'help' : 'archived')}</p>
      <ConversationView
        threads={data.threads}
        canWrite={data.canWrite}
        viewer="reporter"
        onSend={async (form) => {
          form.append('token', token);
          setData((await whistleblowApi.sendMessage(form)).data);
        }}
        onDownload={async (file) => saveBlobResponse(await whistleblowApi.reporterFile(token, file.id), file.name)}
      />
    </section>
  );
}
