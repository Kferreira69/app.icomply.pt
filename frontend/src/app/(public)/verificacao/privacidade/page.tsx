import type { Metadata } from 'next';
import NoticeClient from './notice-client';
import { serverTranslator } from '@/i18n/server-translator';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await serverTranslator('identityNotice');
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default function IdentityPrivacyNoticePage() {
  return <NoticeClient />;
}
