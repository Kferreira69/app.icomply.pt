import { AiAssistantService } from '../ai-assistant.service';
import { AiUsageService } from '../ai-usage.service';

const respond = (status: number, body: any) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as any;
const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as any;
const ask = [{ role: 'user' as const, content: 'olá' }];

const wallet = { metered: async (_org: string, _estimate: unknown, call: () => Promise<unknown>) => ({ reply: await call(), costUsd: 0.25, chargedEur: null }) } as any;

function assistant(keys: Record<string, string>, create: jest.Mock = jest.fn(async () => ({}))) {
  const prisma = {
    organization: { findUnique: async () => ({ aiProvider: 'AUTO', aiModel: null }) },
    aiCreditUsage: { create },
  } as any;
  const service = new AiAssistantService(prisma, config(keys), { resolve: async () => null } as any, new AiUsageService(prisma), wallet);
  jest.spyOn(service as any, 'buildOrgContext').mockResolvedValue('contexto');
  return { service, create };
}

afterEach(() => jest.restoreAllMocks());

describe('AI usage is counted', () => {
  it('records the tokens an OpenAI answer reports, under the feature that asked', async () => {
    jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, {
      model: 'modelo-a', choices: [{ message: { content: 'resposta' } }],
      usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
    }));
    const { service, create } = assistant({ OPENAI_API_KEY: 'k' });
    await expect(service.chat('org-1', ask, undefined, 'gap-analysis')).resolves.toBe('resposta');
    expect(create).toHaveBeenCalledWith({ data: { organizationId: 'org-1', endpoint: 'gap-analysis', model: 'modelo-a', inputTokens: 120, outputTokens: 30, totalTokens: 150, ownKey: false, costUsd: 0.25, chargedEur: null } });
  });

  it('adds up what Anthropic reports and keeps the model asked for when none comes back', async () => {
    jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, {
      content: [{ type: 'text', text: 'resposta' }], usage: { input_tokens: 10, output_tokens: 5 },
    }));
    const { service, create } = assistant({ ANTHROPIC_API_KEY: 'k' });
    await service.chat('org-1', ask);
    expect(create.mock.calls[0][0].data).toMatchObject({ endpoint: 'chat', inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    expect(create.mock.calls[0][0].data.model).toMatch(/^claude/);
  });

  it('still answers when the count cannot be written, and counts nothing when there is no answer', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValue(respond(200, { choices: [{ message: { content: 'resposta' } }] }));
    const failing = assistant({ OPENAI_API_KEY: 'k' }, jest.fn(async () => { throw new Error('sem base de dados'); }));
    await expect(failing.service.chat('org-1', ask)).resolves.toBe('resposta');

    fetchMock.mockResolvedValue(respond(500, {}));
    const refused = assistant({ OPENAI_API_KEY: 'k' });
    await expect(refused.service.chat('org-1', ask)).rejects.toThrow();
    expect(refused.create).not.toHaveBeenCalled();
  });

  it('summarises by feature and model for one organisation, with what was charged and never what it cost the platform', async () => {
    const row = (endpoint: string, model: string, total: number, requests: number, chargedEur: number | null) => ({
      endpoint, model, _count: { _all: requests },
      _sum: { inputTokens: total - 10, outputTokens: 10, totalTokens: total, chargedEur },
    });
    const groupBy = jest.fn(async (_args: any) => [row('chat', 'a', 100, 2, 0.5), row('chat', 'b', 50, 1, null), row('gap-analysis', 'a', 400, 1, 2)]);
    const summary = await new AiUsageService({ aiCreditUsage: { groupBy } } as any).summary('org-1');

    expect(groupBy.mock.calls[0][0].where).toEqual({ organizationId: 'org-1' });
    expect(summary).toMatchObject({ totalTokens: 550, inputTokens: 520, outputTokens: 30, requestCount: 4, chargedEur: 2.5 });
    expect(JSON.stringify(summary)).not.toMatch(/costUsd/i);
    expect(groupBy.mock.calls[0][0]._sum.costUsd).toBeUndefined();
    expect(summary.byEndpoint).toEqual([{ endpoint: 'gap-analysis', tokens: 400, requests: 1, chargedEur: 2 }, { endpoint: 'chat', tokens: 150, requests: 3, chargedEur: 0.5 }]);
    expect(summary.byModel).toEqual([{ model: 'a', tokens: 500, requests: 3, chargedEur: 2.5 }, { model: 'b', tokens: 50, requests: 1, chargedEur: 0 }]);
  });
});
