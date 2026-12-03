import type { Metadata } from 'next';
import NoticeClient from './notice-client';

export const metadata: Metadata = {
  title: 'Verificação de identidade: os seus dados',
  robots: { index: false, follow: false },
};

export default function IdentityPrivacyNoticePage() {
  return <NoticeClient />;
}
