'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Paperclip } from 'lucide-react';
import { supportAttachmentsApi } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';
import { cn } from '@/lib/utils';

/** A ticket attachment, fetched with the signed-in user's token (a plain link would arrive without it). */
export function AttachmentDownload({ id, fileName, className }: { id: string; fileName: string; className?: string }) {
  const t = useTranslations('common');
  const [failed, setFailed] = useState(false);

  async function download() {
    setFailed(false);
    try {
      saveBlobResponse(await supportAttachmentsApi.download(id), fileName);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={download}
        className={cn('inline-flex items-center gap-1 text-xs text-blue-600 hover:underline bg-blue-50 px-2 rounded', className)}
      >
        <Paperclip className="w-3 h-3" /> {fileName}
      </button>
      {failed && <span role="alert" className="text-xs text-red-600">{t('downloadFailed')}</span>}
    </>
  );
}
