'use client';

// The organisation's side of the conversation: shown to who has the case and to who answers for the channel.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { MessageSquare } from 'lucide-react';
import { ConversationView } from '@/components/whistleblow/conversation-view';
import { whistleblowApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';

export function CaseConversation({ report }: { report: any }) {
  const t = useTranslations('whistleblow.conversation');
  const qc = useQueryClient();
  const allowed = !!report.conversation?.read;
  const key = ['whistleblow-messages', report.id];
  const { data, isError } = useQuery({
    queryKey: key,
    queryFn: () => whistleblowApi.messages(report.id).then((r) => r.data),
    enabled: allowed,
  });
  if (!allowed) return null;

  return (
    <div className="bg-white border rounded-xl p-5 space-y-3">
      <h3 className="font-semibold text-gray-900 flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-gray-400" /> {t('title')}
      </h3>
      <p className="text-xs text-gray-500">
        {t(report.conversation.write ? 'teamHelp' : report.team?.handler ? 'readOnly' : 'unassigned')}
      </p>
      {isError && <p className="text-sm text-red-600">{t('unavailable')}</p>}
      {data && (
        <ConversationView
          // Another case starts with an empty message.
          key={report.id}
          threads={data.threads}
          canWrite={data.canWrite}
          viewer="team"
          onSend={async (form) => {
            qc.setQueryData(key, (await whistleblowApi.addMessage(report.id, form)).data);
          }}
          onDownload={async (file) => saveBlobResponse(await whistleblowApi.messageFile(report.id, file.id), file.name)}
        />
      )}
    </div>
  );
}
