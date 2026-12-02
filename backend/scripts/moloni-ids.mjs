// Lista os IDs do Moloni de que a faturação automática precisa (só leitura, não altera nada).
//
// Normalmente é chamado por scripts/moloni-secrets.ps1. Sozinho:
//   $env:MOLONI_CLIENT_ID, MOLONI_CLIENT_SECRET, MOLONI_USERNAME, MOLONI_PASSWORD e depois
//   node backend/scripts/moloni-ids.mjs              (tudo)
//   node backend/scripts/moloni-ids.mjs --empresas   (só valida o login e lista as empresas)
//
// Nada é gravado em disco nem escrito no ecrã além dos IDs/nomes.

const BASE = 'https://api.moloni.pt/v1';

const show = (title, rows, cols) => {
  console.log(`\n== ${title} ==`);
  if (!Array.isArray(rows) || !rows.length) { console.log('(nada devolvido)', Array.isArray(rows) ? '' : JSON.stringify(rows)); return; }
  for (const r of rows) console.log(cols.map(c => `${c}=${r[c] ?? ''}`).join('  '));
};

// Sem process.exit(): no Windows, sair a meio de um fetch pode rebentar o Node e dar um código de saída falso.
async function main() {
  const need = ['MOLONI_CLIENT_ID', 'MOLONI_CLIENT_SECRET', 'MOLONI_USERNAME', 'MOLONI_PASSWORD'];
  const missing = need.filter(k => !process.env[k]);
  if (missing.length) { console.error('Faltam variáveis: ' + missing.join(', ')); process.exitCode = 1; return; }

  const g = await (await fetch(`${BASE}/grant/?` + new URLSearchParams({
    grant_type: 'password',
    client_id: process.env.MOLONI_CLIENT_ID,
    client_secret: process.env.MOLONI_CLIENT_SECRET,
    username: process.env.MOLONI_USERNAME,
    password: process.env.MOLONI_PASSWORD,
  }))).json().catch(() => ({}));
  if (!g.access_token) { console.error('Autenticação falhou:', g.error_description || g.error || 'resposta sem token'); process.exitCode = 1; return; }

  const call = async (path, body = {}) => {
    const r = await fetch(`${BASE}/${path}/?access_token=${encodeURIComponent(g.access_token)}&json=true&human_errors=true`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    return r.json().catch(() => null);
  };

  const companies = await call('companies/getAll');
  show('EMPRESAS  →  MOLONI_COMPANY_ID = company_id', companies, ['company_id', 'name', 'vat']);
  if (process.argv.includes('--empresas')) return;

  let companyId = Number(process.env.MOLONI_COMPANY_ID);
  if (!companyId && Array.isArray(companies) && companies.length === 1) companyId = Number(companies[0].company_id);
  if (!companyId) { console.log('\nHá várias empresas: escolha o company_id e repita com MOLONI_COMPANY_ID.'); return; }
  console.log(`\n(a usar company_id=${companyId})`);

  const c = { company_id: companyId };
  show('SÉRIES (confirmar ICY)', await call('documentSets/getAll', c), ['document_set_id', 'name']);
  show('MÉTODOS DE PAGAMENTO  →  MOLONI_DEFAULT_PAYMENT_METHOD_ID (ex.: Transferência) e MOLONI_STRIPE_PAYMENT_METHOD_ID (ex.: Cartão)', await call('paymentMethods/getAll', c), ['payment_method_id', 'name']);
  show('PRAZOS DE PAGAMENTO  →  MOLONI_DEFAULT_MATURITY_DATE_ID', await call('maturityDates/getAll', c), ['maturity_date_id', 'name', 'days']);
  const taxes = await call('taxes/getAll', c);
  show('IMPOSTOS  →  MOLONI_TAX_ID_23 (IVA normal 23 %, zona PT; opcional)', Array.isArray(taxes) ? taxes.filter(t => Number(t.value) === 23) : taxes, ['tax_id', 'name', 'value', 'fiscal_zone']);
  show('ARTIGOS ICY já criados (referência começa por ICY)', await call('products/getByReference', { ...c, reference: 'ICY' }), ['product_id', 'reference', 'name']);
}

await main();
