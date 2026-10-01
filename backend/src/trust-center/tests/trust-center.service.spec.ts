import { BadRequestException } from '@nestjs/common';
import { TrustCenterService } from '../trust-center.service';

const ORG = 'org-1';

function make() {
  const prisma: any = {
    trustCenterSettings: {
      upsert: jest.fn().mockImplementation(async (a: any) => ({ id: 't1', ...a.create })),
    },
  };
  return { service: new TrustCenterService(prisma, {} as any), prisma };
}

describe('TrustCenterService.updateSettings', () => {
  it('is keyed by the caller organisation and writes only the whitelisted settings', async () => {
    const { service, prisma } = make();
    await service.updateSettings(ORG, {
      isPublic: true, showFrameworks: false, customTitle: ' Título ', contactEmail: 'sec@empresa.pt',
      accentColor: '#112233', logoUrl: 'https://cdn.empresa.pt/logo.png',
      organizationId: 'org-2', id: 'x', createdAt: 'x',
    });
    const call = prisma.trustCenterSettings.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ organizationId: ORG });
    expect(call.create.organizationId).toBe(ORG);
    expect(call.create).toMatchObject({ isPublic: true, showFrameworks: false, customTitle: 'Título', accentColor: '#112233' });
    for (const k of ['id', 'createdAt']) {
      expect(call.create).not.toHaveProperty(k);
      expect(call.update).not.toHaveProperty(k);
    }
    expect(call.update).not.toHaveProperty('organizationId');
  });

  it('validates the values shown on the public page', async () => {
    const { service } = make();
    await expect(service.updateSettings(ORG, { accentColor: 'red;} body{display:none' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { logoUrl: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { contactEmail: 'not an email' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateSettings(ORG, { isPublic: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('turns blank optional values into null and a blank colour into the default', async () => {
    const { service, prisma } = make();
    await service.updateSettings(ORG, { customMessage: '', contactEmail: '', accentColor: '' });
    expect(prisma.trustCenterSettings.upsert.mock.calls[0][0].update).toEqual({
      customMessage: null, contactEmail: null, accentColor: '#2563eb',
    });
  });
});
