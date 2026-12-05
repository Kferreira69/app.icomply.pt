import { SyncStatus } from '../../generated/prisma/client';
import { EvidenceIntegrationsService } from '../evidence-integrations.service';
import * as github from '../providers/github.provider';

const KEY = Buffer.alloc(32, 1).toString('base64');

const setup = (config: Record<string, unknown> = {}, key: string | undefined = KEY) => {
  const record = { id: 'i1', organizationId: 'org-1', provider: 'GITHUB', isActive: true, config };
  const prisma = {
    evidenceIntegration: {
      findFirst: jest.fn(async () => record),
      create: jest.fn(async ({ data }: any) => Object.assign(record, data)),
      update: jest.fn(async ({ data }: any) => Object.assign(record, data)),
    },
    integrationSyncLog: {
      create: jest.fn(async () => ({ id: 'log' })),
      update: jest.fn(async ({ data }: any) => data),
    },
  };
  const env = { get: () => key };
  return { record, prisma, service: new EvidenceIntegrationsService(prisma as any, env as any) };
};

const dto = { name: 'n', provider: 'GITHUB' as any, config: { org: 'acme', token: 'very-secret-token' } };

describe('Integration credentials at rest', () => {
  afterEach(() => jest.restoreAllMocks());

  it('are written encrypted, the rest as typed', async () => {
    const { service, record } = setup();

    await service.create('org-1', dto);

    expect((record.config as any).org).toBe('acme');
    expect((record.config as any).token).toMatch(/^enc:v1:/);
    expect(JSON.stringify(record.config)).not.toContain('very-secret-token');
  });

  it('reach the provider as typed', async () => {
    const fetch = jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([]);
    const { service } = setup();
    await service.create('org-1', dto);

    await service.runSync('i1', 'org-1');

    expect(fetch).toHaveBeenCalledWith({ org: 'acme', token: 'very-secret-token' });
  });

  it('saved before encryption are still used, and encrypted at the next save', async () => {
    const fetch = jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([]);
    const { service, record } = setup({ org: 'acme', token: 'old-plain-token' });

    await service.runSync('i1', 'org-1');
    expect(fetch).toHaveBeenCalledWith({ org: 'acme', token: 'old-plain-token' });

    await service.update('i1', 'org-1', { config: { org: 'acme', token: '••••••••' } });
    expect((record.config as any).token).toMatch(/^enc:v1:/);
    await service.runSync('i1', 'org-1');
    expect(fetch).toHaveBeenLastCalledWith({ org: 'acme', token: 'old-plain-token' });
  });

  it('do not open for another organisation', async () => {
    const fetch = jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([]);
    const first = setup();
    await first.service.create('org-1', dto);
    const copied = setup(first.record.config as Record<string, unknown>);

    const log = await copied.service.runSync('i1', 'org-2');

    expect(fetch).not.toHaveBeenCalled();
    expect(log.status).toBe(SyncStatus.FAILED);
  });

  it('are not stored when the server has no key', async () => {
    const { service, prisma } = setup({}, '');

    await expect(service.create('org-1', dto)).rejects.toThrow('APP_ENCRYPTION_KEY em falta');
    expect(prisma.evidenceIntegration.create).not.toHaveBeenCalled();
  });
});
