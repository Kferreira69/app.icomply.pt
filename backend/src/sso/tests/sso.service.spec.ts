import { BadRequestException } from '@nestjs/common';
import { SsoService } from '../sso.service';

const ORG = 'org-1';

function make(existing: any = { id: 's1' }) {
  const prisma: any = {
    ssoConfig: {
      findUnique: jest.fn().mockResolvedValue(existing),
      upsert: jest.fn().mockImplementation(async (a: any) => ({ id: 's1', ...a.create })),
    },
  };
  return { service: new SsoService(prisma), prisma };
}

describe('SsoService.upsertConfig', () => {
  it('keys the upsert by the caller organisation and ignores organizationId/id/unknown fields in the body', async () => {
    const { service, prisma } = make();
    await service.upsertConfig(ORG, {
      provider: 'OKTA', clientId: ' abc ', tenantId: 't', domain: 'empresa.com', isActive: true,
      organizationId: 'org-2', id: 'x', clientSecret: 'leak', createdAt: '2000-01-01',
    });
    const call = prisma.ssoConfig.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ organizationId: ORG });
    expect(call.create.organizationId).toBe(ORG);
    expect(call.create).toMatchObject({ provider: 'OKTA', clientId: 'abc', tenantId: 't', domain: 'empresa.com', isActive: true });
    for (const k of ['id', 'clientSecret', 'createdAt']) {
      expect(call.create).not.toHaveProperty(k);
      expect(call.update).not.toHaveProperty(k);
    }
    expect(call.update).not.toHaveProperty('organizationId');
  });

  it('rejects an unknown provider and a non-boolean isActive', async () => {
    const { service } = make();
    await expect(service.upsertConfig(ORG, { provider: 'EVIL' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsertConfig(ORG, { provider: 'OKTA', isActive: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires a provider when creating the first configuration, but not when updating', async () => {
    const first = make(null);
    await expect(first.service.upsertConfig(ORG, { clientId: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    const later = make({ id: 's1' });
    await later.service.upsertConfig(ORG, { clientId: 'x' });
    expect(later.prisma.ssoConfig.upsert.mock.calls[0][0].update).toEqual({ clientId: 'x' });
  });

  it('caps the metadata size', async () => {
    const { service } = make();
    await expect(service.upsertConfig(ORG, { provider: 'SAML', metadata: { a: 'x'.repeat(600_000) } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsertConfig(ORG, { provider: 'SAML', metadata: [1, 2] })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('SsoService domain and answers', () => {
  it('accepts a bare domain in lower case and refuses a URL, a path or garbage', async () => {
    const { service, prisma } = make();
    await service.upsertConfig(ORG, { provider: 'OKTA', domain: ' Empresa.PT. ' });
    expect(prisma.ssoConfig.upsert.mock.calls[0][0].update.domain).toBe('empresa.pt');
    for (const domain of ['https://empresa.pt', 'empresa.pt/login', 'localhost', 'a b.pt', '<script>.pt']) {
      await expect(service.upsertConfig(ORG, { provider: 'OKTA', domain })).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('does not hand the full client id back when saving, as when reading', async () => {
    const { service } = make();
    const saved = await service.upsertConfig(ORG, { provider: 'AZURE_AD', clientId: 'abcd-1234-secret-part' });
    expect(saved.clientId).toBe('abcd****');
  });
});
