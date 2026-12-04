'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/api';
import { integrationGuidePt, type IntegrationGuideContent } from './integration-api-guide.pt';
import { integrationGuideEn } from './integration-api-guide.en';
import { integrationGuideEs } from './integration-api-guide.es';
import { integrationGuideFr } from './integration-api-guide.fr';

const CONTENT: Record<string, IntegrationGuideContent> = {
  pt: integrationGuidePt, en: integrationGuideEn, es: integrationGuideEs, fr: integrationGuideFr,
};

const Code = ({ children }: { children: string }) => (
  <pre className="bg-gray-950 text-gray-300 rounded-xl p-4 text-xs overflow-x-auto"><code>{children}</code></pre>
);

/** Examples for the integration API (add-on API Access): keys and webhooks. */
export function IntegrationApiGuide() {
  const base = api.defaults.baseURL ?? '';
  const c = CONTENT[useLocale()] ?? integrationGuidePt;
  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-violet-600" />
        <h2 className="font-semibold text-gray-900">{c.title}</h2>
      </div>
      <p className="text-sm text-gray-600">
        {c.introBeforeLink} <Link href="/settings/api" className="text-blue-600 hover:underline">{c.introLink}</Link>{' '}
        {c.introAfterLink} <code className="text-xs bg-gray-100 px-1 rounded">X-API-Key</code>{' '}
        {c.introAfterHeader} <code className="text-xs bg-gray-100 px-1 rounded">/integration</code>.
      </p>

      <p className="text-xs font-medium text-gray-500">{c.readHeading}</p>
      {/* i18n-ignore: code sample */}
      <Code>{`curl ${base}/integration -H "X-API-Key: icp_..."

curl "${base}/integration/risks?limit=100&offset=0&updatedSince=2026-01-01" \\
  -H "X-API-Key: icp_..."`}</Code>
      <p className="text-xs text-gray-500">
        {c.responseIs} <code>{'{ data, total, limit, offset }'}</code>{c.responseNotes}
      </p>

      <p className="text-xs font-medium text-gray-500">{c.createHeading}</p>
      {/* i18n-ignore: code sample */}
      <Code>{`curl -X POST ${base}/integration/risks \\
  -H "X-API-Key: icp_..." -H "Content-Type: application/json" \\
  -d '{"title":"Falha do fornecedor de alojamento","likelihood":"POSSIBLE","impact":"MAJOR"}'

curl -X POST ${base}/integration/tasks \\
  -H "X-API-Key: icp_..." -H "Content-Type: application/json" \\
  -d '{"projectId":"<id de /integration/projects>","title":"Rever acessos","priority":"HIGH"}'

curl -X POST ${base}/integration/incidents \\
  -H "X-API-Key: icp_..." -H "Content-Type: application/json" \\
  -d '{"title":"Serviço indisponível","description":"Sem resposta desde as 09:10","priority":"P2"}'`}</Code>
      <p className="text-xs text-gray-500">
        {c.values}
      </p>

      <p className="text-xs font-medium text-gray-500">{c.errorsHeading}</p>
      <p className="text-xs text-gray-500">
        {c.errors}
      </p>

      <p className="text-xs font-medium text-gray-500">{c.signatureHeading}</p>
      {/* i18n-ignore: code sample */}
      <Code>{`const crypto = require('crypto');

// rawBody: o corpo tal como chegou (antes de JSON.parse)
function isFromIComply(headers, rawBody, secret) {
  const time = headers['x-icomply-timestamp'];
  if (Math.abs(Date.now() - Date.parse(time)) > 5 * 60 * 1000) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret)
    .update(time + '.' + rawBody).digest('hex');
  const received = headers['x-icomply-signature'] || '';
  return received.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}`}</Code>
      <p className="text-xs text-gray-500">
        {c.bodySent} <code>{'{ "id", "event", "timestamp", "data" }'}</code>. {c.theWord} <code>id</code> {c.idRepeats}{' '}
        <Link href="/settings/webhooks" className="text-blue-600 hover:underline">{c.webhooksLink}</Link>.
      </p>
    </section>
  );
}
