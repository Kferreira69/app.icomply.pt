import * as crypto from 'crypto';
import { open, parseEncryptionKey, seal } from '../../common/crypto/secret-box';
import { AiCredentialsService } from '../ai-credentials.service';
import { AiAssistantService } from '../ai-assistant.service';
import { APP_VERSION, RELEASES } from '../../releases';

const ENC = crypto.randomBytes(32).toString('base64');
// made-up values: no real provider key is used anywhere in these tests
const OWN = 'test-own-key-000000000000000000ABCD';
const PLATFORM = 'test-platform-key-0000000000000000';

const config = (values: Record<string, string>) => ({ get: (k: string) => values[k] }) as any;

function store() {
  const rows = new Map<string, any>();
  return {
    rows,
    orgAiCredential: {
      findUnique: async ({ where }: any) => rows.get(where.organizationId) ?? null,
      upsert: async ({ where, create, update }: any) => rows.set(where.organizationId, rows.has(where.organizationId) ? { ...rows.get(where.organizationId), ...update } : create),
      deleteMany: async ({ where }: any) => rows.delete(where.organizationId),
    },
  } as any;
}

const respond = (status: number, body: unknown = {}) =>
  ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) }) as any;

afterEach(() => jest.restoreAllMocks());

describe('secret box', () => {
  const key = parseEncryptionKey(ENC)!;

  it('opens only with the same key and context, and only if untouched', () => {
    const sealed = seal(key, OWN, 'org-1');
    expect(sealed).not.toContain(OWN);
    expect(open(key, sealed, 'org-1')).toBe(OWN);
    expect(() => open(key, sealed, 'org-2')).toThrow();
    expect(() => open(crypto.randomBytes(32), sealed, 'org-1')).toThrow();
    const [v, iv, tag, data] = sealed.split(':');
    const changed = Buffer.from(data, 'base64'); changed[0] ^= 1;
    expect(() => open(key, [v, iv, tag, changed.toString('base64')].join(':'), 'org-1')).toThrow();
    expect(() => open(key, [v, iv, Buffer.from(tag, 'base64').subarray(0, 4).toString('base64'), data].join(':'), 'org-1')).toThrow();
  });

  it('accepts only a 32-byte key', () => {
    expect(parseEncryptionKey(undefined)).toBeNull();
    expect(parseEncryptionKey('short')).toBeNull();
    expect(parseEncryptionKey(ENC)).toHaveLength(32);
  });
});

describe('the organisation’s own AI key', () => {
  it('is checked with the provider, stored encrypted and never given back', async () => {
    const db = store();
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200));
    const service = new AiCredentialsService(db, config({ APP_ENCRYPTION_KEY: ENC }));
    const status = await service.save('org-1', 'user-1', { provider: 'ANTHROPIC', apiKey: OWN });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/models');
    expect(status).toMatchObject({ source: 'OWN', provider: 'ANTHROPIC', last4: 'ABCD' });
    expect(JSON.stringify(status)).not.toContain(OWN);
    expect(JSON.stringify([...db.rows.values()])).not.toContain(OWN);
    expect(await service.resolve('org-1')).toEqual({ provider: 'ANTHROPIC', apiKey: OWN, model: null });
    expect(await service.resolve('org-2')).toBeNull();
    expect((await service.remove('org-1')).source).toBe('NONE');
  });

  it('is not stored when the provider refuses it, or when the server has no encryption key', async () => {
    const db = store();
    jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(401));
    await expect(new AiCredentialsService(db, config({ APP_ENCRYPTION_KEY: ENC })).save('org-1', 'u', { provider: 'OPENAI', apiKey: OWN }))
      .rejects.toThrow(/recusou/);
    await expect(new AiCredentialsService(db, config({})).save('org-1', 'u', { provider: 'OPENAI', apiKey: OWN }))
      .rejects.toThrow(/preparado/);
    expect(db.rows.size).toBe(0);
  });

  it('fails instead of falling back to the platform key when it cannot be read', async () => {
    const db = store();
    db.rows.set('org-1', { organizationId: 'org-1', provider: 'ANTHROPIC', apiKeyEnc: seal(crypto.randomBytes(32), OWN, 'org-1'), keyLast4: 'ABCD' });
    await expect(new AiCredentialsService(db, config({ APP_ENCRYPTION_KEY: ENC, ANTHROPIC_API_KEY: PLATFORM })).resolve('org-1'))
      .rejects.toThrow(/voltar a introduzi-la/);
  });
});

describe('chat with the organisation’s own key', () => {
  function assistant(own: any) {
    const prisma = { organization: { findUnique: async () => ({ aiProvider: 'AUTO', aiModel: null }) } } as any;
    const service = new AiAssistantService(prisma, config({ ANTHROPIC_API_KEY: PLATFORM, OPENAI_API_KEY: PLATFORM }), { resolve: async () => own } as any, { record: async () => {} } as any, {
      // a request with the customer's key never comes near the prepaid balance
      metered: async (_org: string, _estimate: unknown, call: () => Promise<unknown>) => {
        if (own) throw new Error('a chave própria não gasta saldo');
        return { reply: await call(), costUsd: 0, chargedEur: null };
      },
    } as any);
    jest.spyOn(service as any, 'buildOrgContext').mockResolvedValue('contexto');
    return service;
  }
  const ask = [{ role: 'user' as const, content: 'olá' }];

  it('uses only the customer’s key, provider and model', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, { choices: [{ message: { content: 'resposta' } }] }));
    await expect(assistant({ provider: 'OPENAI', apiKey: OWN, model: 'modelo-x' }).chat('org-1', ask)).resolves.toBe('resposta');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, any];
    expect(url).toContain('api.openai.com');
    expect(init.headers.authorization).toBe(`Bearer ${OWN}`);
    expect(JSON.parse(init.body).model).toBe('modelo-x');
  });

  it('never retries on our account, and never repeats the provider’s error text', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(401, { error: `bad key ${OWN}` }));
    const error = await assistant({ provider: 'ANTHROPIC', apiKey: OWN, model: null }).chat('org-1', ask).catch(e => e);
    expect(error.message).toMatch(/foi recusada/);
    expect(JSON.stringify(error.getResponse())).not.toContain(OWN);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is told the version of the application and what is new', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, { choices: [{ message: { content: 'ok' } }] }));
    await assistant(null).chat('org-1', ask);
    const system = JSON.parse((fetchMock.mock.calls[0] as any)[1].body).messages[0].content;
    expect(system).toContain(`versão ${APP_VERSION}`);
    expect(system).toContain(RELEASES[0].changes[0].items[0]);
  });

  it('uses the platform’s OpenAI key by default for organisations without their own', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, { choices: [{ message: { content: 'ok' } }] }));
    await expect(assistant(null).chat('org-1', ask)).resolves.toBe('ok');
    const [url, init] = fetchMock.mock.calls[0] as [string, any];
    expect(url).toContain('api.openai.com');
    expect(init.headers.authorization).toBe(`Bearer ${PLATFORM}`);
    expect(JSON.parse(init.body).model).toBe('gpt-4o-mini');
  });

  it('falls back to Anthropic when OpenAI fails', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any)
      .mockResolvedValueOnce(respond(500))
      .mockResolvedValueOnce(respond(200, { content: [{ type: 'text', text: 'ok' }] }));
    await expect(assistant(null).chat('org-1', ask)).resolves.toBe('ok');
    expect((fetchMock.mock.calls[1] as any)[1].headers['x-api-key']).toBe(PLATFORM);
  });
});
