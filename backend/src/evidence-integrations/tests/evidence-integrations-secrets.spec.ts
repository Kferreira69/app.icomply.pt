import { EvidenceIntegrationsService, SECRET_MASK } from '../evidence-integrations.service';

const stored = {
  id: 'i1', organizationId: 'org-1', provider: 'AWS_CLOUDTRAIL', isActive: true,
  config: { region: 'eu-west-1', accessKeyId: 'AKIA-EXAMPLE', secretAccessKey: 'stored-secret', extra: 'also-secret' },
};

const setup = () => {
  const prisma = {
    evidenceIntegration: {
      findMany: jest.fn().mockResolvedValue([stored]),
      findFirst: jest.fn().mockResolvedValue(stored),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...stored, ...data })),
    },
  };
  const env = { get: () => Buffer.alloc(32, 7).toString('base64') };
  const service = new EvidenceIntegrationsService(prisma as any, env as any);
  const reveal = (config: any) => (service as any).reveal(config, 'org-1');
  return { prisma, service, reveal };
};

const shown = { region: 'eu-west-1', accessKeyId: 'AKIA-EXAMPLE', secretAccessKey: SECRET_MASK, extra: SECRET_MASK };

describe('Stored credentials never leave the service', () => {
  it('masks them in every response', async () => {
    const { service } = setup();
    const answers = [
      (await service.findAll('org-1'))[0],
      await service.findOne('i1', 'org-1'),
      await service.update('i1', 'org-1', { name: 'n' }),
      await service.toggleActive('i1', 'org-1'),
    ];
    for (const answer of answers) expect(answer.config).toEqual(shown);
    const created = await service.create('org-1', { name: 'n', provider: 'GITHUB' as any, config: { org: 'o', token: 't' } });
    expect(created.config).toEqual({ org: 'o', token: SECRET_MASK });
  });

  it('keeps the stored secret when the form sends the mask back', async () => {
    const { prisma, service, reveal } = setup();
    await service.update('i1', 'org-1', { config: { ...shown, region: 'eu-central-1' } });
    expect(reveal(prisma.evidenceIntegration.update.mock.calls[0][0].data.config)).toEqual({
      region: 'eu-central-1', accessKeyId: 'AKIA-EXAMPLE', secretAccessKey: 'stored-secret', extra: 'also-secret',
    });
  });

  it('replaces it when a new one is typed', async () => {
    const { prisma, service, reveal } = setup();
    await service.update('i1', 'org-1', { config: { ...shown, secretAccessKey: 'new-secret' } });
    expect(reveal(prisma.evidenceIntegration.update.mock.calls[0][0].data.config).secretAccessKey).toBe('new-secret');
  });

  it('does not carry a secret over to another provider', async () => {
    const { prisma, service } = setup();
    await service.update('i1', 'org-1', { provider: 'GITHUB' as any, config: { org: 'o', secretAccessKey: SECRET_MASK } });
    expect(prisma.evidenceIntegration.update.mock.calls[0][0].data.config).toEqual({ org: 'o' });
  });
});
