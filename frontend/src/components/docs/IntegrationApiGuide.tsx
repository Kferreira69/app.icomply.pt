'use client';

import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/api';

const Code = ({ children }: { children: string }) => (
  <pre className="bg-gray-950 text-gray-300 rounded-xl p-4 text-xs overflow-x-auto"><code>{children}</code></pre>
);

/** Examples for the integration API (add-on API Access): keys and webhooks. */
export function IntegrationApiGuide() {
  const base = api.defaults.baseURL ?? '';
  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-violet-600" />
        <h2 className="font-semibold text-gray-900">Ligar outros sistemas: chaves de API e webhooks</h2>
      </div>
      <p className="text-sm text-gray-600">
        Para integrações não use o token de uma pessoa: crie uma <Link href="/settings/api" className="text-blue-600 hover:underline">chave de API</Link> com
        apenas as permissões necessárias (add-on API Access). A chave vai no cabeçalho <code className="text-xs bg-gray-100 px-1 rounded">X-API-Key</code> e
        só dá acesso às rotas <code className="text-xs bg-gray-100 px-1 rounded">/integration</code>.
      </p>

      <p className="text-xs font-medium text-gray-500">Confirmar a chave e ler riscos alterados desde uma data</p>
      <Code>{`curl ${base}/integration -H "X-API-Key: icp_..."

curl "${base}/integration/risks?limit=100&offset=0&updatedSince=2026-01-01" \\
  -H "X-API-Key: icp_..."`}</Code>
      <p className="text-xs text-gray-500">
        A resposta é <code>{'{ data, total, limit, offset }'}</code>, ordenada por data de alteração. Não inclui campos de utilizadores (nomes, emails) nem ficheiros; os textos dos registos vão como foram escritos.
      </p>

      <p className="text-xs font-medium text-gray-500">Criar um risco, uma tarefa e um incidente</p>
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
        Valores: likelihood RARE, UNLIKELY, POSSIBLE, LIKELY, ALMOST_CERTAIN · impact NEGLIGIBLE, MINOR, MODERATE, MAJOR, CATASTROPHIC ·
        priority de tarefa LOW, MEDIUM, HIGH, CRITICAL · priority de incidente P1 a P4.
      </p>

      <p className="text-xs font-medium text-gray-500">Erros</p>
      <p className="text-xs text-gray-500">
        401 chave inválida, revogada ou expirada · 403 sem a permissão ou add-on inativo · 429 limite por minuto da chave · 400 dados inválidos.
      </p>

      <p className="text-xs font-medium text-gray-500">Verificar a assinatura de um webhook (Node.js)</p>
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
        Corpo enviado: <code>{'{ "id", "event", "timestamp", "data" }'}</code>. O <code>id</code> repete-se nas novas tentativas: use-o para ignorar repetidos.
        Configuração em <Link href="/settings/webhooks" className="text-blue-600 hover:underline">Definições → Webhooks</Link>.
      </p>
    </section>
  );
}
