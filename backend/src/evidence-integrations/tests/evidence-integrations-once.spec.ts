import { SyncStatus } from '../../generated/prisma/client';
import { eventKey } from '../event-key';
import { EvidenceIntegrationsService } from '../evidence-integrations.service';
import * as github from '../providers/github.provider';

const item = (id: string) => ({
  title: 'GitHub Audit', description: 'd', source: 'github:acme',
  collectedAt: new Date('2026-01-01T00:00:00Z'), metadata: { _document_id: id, action: 'repo.create' },
});

const setup = () => {
  const stored: any[] = [];
  const record = { id: 'i1', organizationId: 'org-1', provider: 'GITHUB', isActive: true, config: { org: 'acme' } };
  const prisma = {
    evidenceIntegration: { findFirst: jest.fn(async () => record), update: jest.fn() },
    integrationSyncLog: { create: jest.fn(async () => ({ id: 'log' })), update: jest.fn(async ({ data }: any) => data) },
    user: { findFirst: jest.fn(async () => ({ id: 'u1' })) },
    evidence: {
      findMany: jest.fn(async ({ where }: any) =>
        stored.filter((e) => (where.dedupKey === null ? !e.dedupKey : where.dedupKey.in.includes(e.dedupKey)))),
      create: jest.fn(async ({ data }: any) => {
        if (stored.some((e) => e.dedupKey === data.dedupKey)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        stored.push(data);
        return data;
      }),
    },
  };
  return { stored, prisma, service: new EvidenceIntegrationsService(prisma as any, { get: () => '' } as any) };
};

describe('an event collected by an integration is one evidence', () => {
  afterEach(() => jest.restoreAllMocks());

  it('a second collection adds only what is new, and is a success', async () => {
    const fetch = jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([item('a'), item('b'), item('a')]);
    const { service, stored } = setup();
    await expect(service.runSync('i1', 'org-1')).resolves.toMatchObject({ evidencesFound: 3, evidencesAdded: 2, status: SyncStatus.SUCCESS });

    fetch.mockResolvedValue([item('a'), item('b'), item('c')]);
    await expect(service.runSync('i1', 'org-1')).resolves.toMatchObject({ evidencesAdded: 1, status: SyncStatus.SUCCESS });
    expect(stored).toHaveLength(3);
  });

  it('recognises evidence collected before the key existed', async () => {
    jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([item('a')]);
    const { service, stored, prisma } = setup();
    stored.push({ metadata: { source: 'github:acme', _document_id: 'a' } });
    await expect(service.runSync('i1', 'org-1')).resolves.toMatchObject({ evidencesAdded: 0, status: SyncStatus.SUCCESS });
    expect(prisma.evidence.create).not.toHaveBeenCalled();
  });

  it('an event stored meanwhile by another collection is not a failure', async () => {
    jest.spyOn(github, 'fetchGitHubAuditLog').mockResolvedValue([item('a')]);
    const { service, stored, prisma } = setup();
    stored.push({ dedupKey: eventKey('org-1', 'GITHUB', item('a').metadata, '') });
    prisma.evidence.findMany.mockResolvedValue([]);
    await expect(service.runSync('i1', 'org-1')).resolves.toMatchObject({ evidencesAdded: 0, status: SyncStatus.SUCCESS });
  });

  it('keys are apart per organisation, provider and event, and do not depend on the order of the details', () => {
    const key = eventKey('o1', 'GITHUB', { _document_id: 'a' }, '');
    expect(eventKey('o2', 'GITHUB', { _document_id: 'a' }, '')).not.toBe(key);
    expect(eventKey('o1', 'AZURE_AD', { id: 'a' }, '')).not.toBe(key);
    expect(eventKey('o1', 'GITHUB', { _document_id: 'b' }, '')).not.toBe(key);
    expect(eventKey('o1', 'GITHUB', { a: 1, b: 2 }, '')).toBe(eventKey('o1', 'GITHUB', { b: 2, a: 1 }, ''));
    expect(eventKey('o1', 'GCP_AUDIT', { insertId: 'x', logName: 'l' }, 't1'))
      .not.toBe(eventKey('o1', 'GCP_AUDIT', { insertId: 'x', logName: 'l' }, 't2'));
  });
});
