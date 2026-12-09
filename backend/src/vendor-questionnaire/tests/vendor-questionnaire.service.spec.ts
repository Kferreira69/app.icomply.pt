import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { VendorQuestionnaireService, QUESTIONNAIRE_SECTIONS, EVIDENCE_MAX_FILES } from '../vendor-questionnaire.service';
import { LINK_UNAVAILABLE } from '../../common/security/public-link';

const OPEN = { id: 'q1', vendorId: 'v1', status: 'PENDING', expiresAt: null, createdById: 'u1', vendor: { name: 'ACME', organizationId: 'org-1' } };

function make(questionnaire: any = OPEN, addon = true) {
  const prisma: any = {
    vendor: {
      findFirst: jest.fn().mockResolvedValue({ id: 'v1', name: 'ACME', contactEmail: 'a@acme.com' }),
      update: jest.fn().mockResolvedValue({}),
    },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Cliente' }) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
    notification: { create: jest.fn().mockResolvedValue({}) },
    vendorQuestionnaire: {
      findUnique: jest.fn().mockResolvedValue(questionnaire),
      findFirst: jest.fn().mockResolvedValue(questionnaire),
      findMany: jest.fn().mockResolvedValue(questionnaire ? [questionnaire] : []),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'q1', token: 'tok', ...data })),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    vendorQuestionnaireResponse: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    vendorQuestionnaireAttachment: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f1', ...data })),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    vendorQuestionnaireTemplate: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const mail: any = { getMode: () => 'smtp', sendVendorQuestionnaire: jest.fn().mockResolvedValue(undefined), appLink: (p: string) => `https://app${p}` };
  const storage: any = { uploadFile: jest.fn().mockResolvedValue({ key: 'vendor-evidence/x.pdf' }), deleteFile: jest.fn() };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  return { service: new VendorQuestionnaireService(prisma, mail, storage, licensing), prisma, mail, storage, licensing };
}

const r = (sectionKey: string, questionKey: string, answer: any = 'Sim') => ({ sectionKey, questionKey, answer });

describe('VendorQuestionnaireService', () => {
  describe('create', () => {
    it('is scoped to the organisation through the vendor', async () => {
      const { service, prisma } = make();
      prisma.vendor.findFirst.mockResolvedValue(null);
      await expect(service.create('v1', 'org-1', 'u1', {})).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendor.findFirst.mock.calls[0][0].where).toEqual({ id: 'v1', organizationId: 'org-1' });
    });

    it('whitelists title/instructions/expiry and validates the date', async () => {
      const { service, prisma } = make();
      await service.create('v1', 'org-1', 'u1', { title: ' T ', token: 'chosen', status: 'COMPLETED', vendorId: 'other', sendEmail: false });
      const data = prisma.vendorQuestionnaire.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ vendorId: 'v1', createdById: 'u1', title: 'T' });
      expect(data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(data).not.toHaveProperty('status');
      expect(data).not.toHaveProperty('sections');
      await expect(service.create('v1', 'org-1', 'u1', { expiresAt: 'garbage' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a validity that has already passed (it would reach the vendor as expired)', async () => {
      const { service, prisma } = make();
      await expect(service.create('v1', 'org-1', 'u1', { expiresAt: '2000-01-01' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.vendorQuestionnaire.create).not.toHaveBeenCalled();
    });

    it('says whether the email actually left', async () => {
      const { service, mail } = make();
      await expect(service.create('v1', 'org-1', 'u1', {})).resolves.toMatchObject({ emailSent: true });
      mail.sendVendorQuestionnaire.mockRejectedValue(new Error('smtp down'));
      await expect(service.create('v1', 'org-1', 'u1', {})).resolves.toMatchObject({ emailSent: false, token: expect.any(String) });
    });

    it('does not claim the email left when there is no mail provider', async () => {
      const { service, mail } = make();
      mail.getMode = () => 'stub';
      await expect(service.create('v1', 'org-1', 'u1', {})).resolves.toMatchObject({ emailSent: false, token: expect.any(String) });
      expect(mail.sendVendorQuestionnaire).not.toHaveBeenCalled();
    });

    it('copies the questions of an own template and refuses templates of others', async () => {
      const { service, prisma } = make();
      await expect(service.create('v1', 'org-1', 'u1', { templateId: 'x', sendEmail: false })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendorQuestionnaireTemplate.findFirst.mock.calls[0][0].where).toEqual({ id: 'x', organizationId: 'org-1' });
      const sections = [{ key: 's1', label: 'A', questions: [] }];
      prisma.vendorQuestionnaireTemplate.findFirst.mockResolvedValue({ id: 't1', sections });
      await service.create('v1', 'org-1', 'u1', { templateId: 't1', sendEmail: false });
      expect(prisma.vendorQuestionnaire.create.mock.calls[0][0].data).toMatchObject({ templateId: 't1', sections });
    });
  });

  describe('public form', () => {
    it('does not reveal which answers score well', async () => {
      const form = await make().service.getPublicForm('tok');
      const json = JSON.stringify(form.sections);
      expect(json).not.toContain('favourable');
      expect(json).not.toContain('points');
      expect(json).not.toContain('weight');
      expect(form.sections).toHaveLength(QUESTIONNAIRE_SECTIONS.length);
    });
  });

  describe('submit (public)', () => {
    it('stores only answers to questions of the questionnaire and scores them one by one', async () => {
      const { service, prisma } = make();
      const result = await service.submit('tok', {
        responses: [r('data_security', 'mfa_enabled'), r('organization', 'has_dpo', 'Não')],
        vendorName: ' Fornecedor ', status: 'EXPIRED', vendorId: 'other',
      });
      expect(prisma.vendorQuestionnaireResponse.createMany.mock.calls[0][0].data).toEqual([
        { questionnaireId: 'q1', sectionKey: 'data_security', questionKey: 'mfa_enabled', answer: 'Sim' },
        { questionnaireId: 'q1', sectionKey: 'organization', questionKey: 'has_dpo', answer: 'Não' },
      ]);
      expect(prisma.vendorQuestionnaire.updateMany.mock.calls[0][0].data)
        .toMatchObject({ status: 'COMPLETED', vendorName: 'Fornecedor', scoringVersion: 2, score: result.score });
      // one "yes" must not be worth 50% any more: the blank questions count against the vendor
      expect(result.score).toBeLessThan(20);
      expect(prisma.vendor.update.mock.calls[0][0]).toMatchObject({ where: { id: 'v1' }, data: { riskScore: result.score, riskLevel: 'CRITICAL' } });
      expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 'u1', type: 'VENDOR_ASSESSMENT_COMPLETED' });
    });

    it('schedules the next reassessment', async () => {
      const { service, prisma } = make({ ...OPEN, vendor: { ...OPEN.vendor, reviewIntervalMonths: 12 } });
      await service.submit('tok', { responses: [r('data_security', 'mfa_enabled')] });
      const data = prisma.vendor.update.mock.calls[0][0].data;
      expect(data.nextReviewAt.getUTCFullYear()).toBe(data.lastAssessedAt.getUTCFullYear() + 1);
      expect(data.reviewRemindedAt).toBeNull();
    });

    it('rejects unknown questions, duplicates, values outside the options and non-list bodies', async () => {
      const { service, prisma } = make();
      const bad = (responses: any) => expect(service.submit('tok', { responses })).rejects.toBeInstanceOf(BadRequestException);
      await bad([r('data_security', 'nope')]);
      await bad([r('x', 'mfa_enabled')]);
      await bad([r('data_security', 'mfa_enabled'), r('data_security', 'mfa_enabled')]);
      await bad([r('data_security', 'mfa_enabled', 'Talvez')]);
      await bad([r('organization', 'certifications', 'ISO 27001,Inventada')]);
      const total = QUESTIONNAIRE_SECTIONS.reduce((n, s) => n + s.questions.length, 0);
      await bad(Array(total + 1).fill(r('data_security', 'mfa_enabled')));
      await bad('x');
      await bad(undefined);
      expect(prisma.vendorQuestionnaireResponse.createMany).not.toHaveBeenCalled();
    });

    it('refuses completed, expired or unknown questionnaires, and a second simultaneous submission', async () => {
      await expect(make({ ...OPEN, status: 'COMPLETED' }).service.submit('tok', { responses: [] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(make({ ...OPEN, expiresAt: new Date(0) }).service.submit('tok', { responses: [] })).rejects.toBeInstanceOf(NotFoundException);
      await expect(make(null).service.submit('tok', { responses: [] })).rejects.toBeInstanceOf(NotFoundException);
      const race = make();
      race.prisma.vendorQuestionnaire.updateMany.mockResolvedValue({ count: 0 });
      await expect(race.service.submit('tok', { responses: [] })).rejects.toBeInstanceOf(BadRequestException);
      expect(race.prisma.vendor.update).not.toHaveBeenCalled();
    });
  });

  describe('evidence', () => {
    const file = (name: string, size = 10) => ({ originalname: name, mimetype: 'application/pdf', size, buffer: Buffer.alloc(1) }) as any;

    it('accepts documents and refuses other types, big files and too many files', async () => {
      const { service, prisma, storage } = make();
      await service.addAttachment('tok', file('Certificado.pdf'));
      expect(storage.uploadFile.mock.calls[0][3]).toBe('vendor-evidence');
      await expect(service.addAttachment('tok', file('x.html'))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.addAttachment('tok', file('x.pdf', 11 * 1024 * 1024))).rejects.toBeInstanceOf(BadRequestException);
      prisma.vendorQuestionnaireAttachment.count.mockResolvedValue(EVIDENCE_MAX_FILES);
      await expect(service.addAttachment('tok', file('x.pdf'))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is closed once the questionnaire is submitted', async () => {
      const { service, storage } = make({ ...OPEN, status: 'COMPLETED' });
      await expect(service.addAttachment('tok', file('x.pdf'))).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('is downloaded only through the organisation of the vendor', async () => {
      const { service, prisma } = make();
      prisma.vendorQuestionnaire.findFirst.mockResolvedValue(null);
      await expect(service.getAttachment('q1', 'f1', 'org-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.vendorQuestionnaire.findFirst.mock.calls[0][0].where).toEqual({ id: 'q1', vendor: { organizationId: 'org-2' } });
    });
  });

  describe('without the Vendor Security add-on', () => {
    const file = { originalname: 'a.pdf', mimetype: 'application/pdf', size: 1, buffer: Buffer.alloc(1) } as any;

    it('still sends the standard questionnaire, takes answers and scores them', async () => {
      const { service } = make(OPEN, false);
      await expect(service.create('v1', 'org-1', 'u1', { sendEmail: false })).resolves.toMatchObject({ vendorId: 'v1' });
      await expect(service.create('v1', 'org-1', 'u1', { templateId: 'standard', sendEmail: false })).resolves.toBeDefined();
      await expect(service.submit('tok', { responses: [r('data_security', 'mfa_enabled')] })).resolves.toMatchObject({ success: true });
      await expect(service.features('org-1')).resolves.toEqual({ addonActive: false });
    });

    it('refuses own templates, before looking anything up', async () => {
      const { service, prisma } = make(OPEN, false);
      const forbidden = (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(ForbiddenException);
      await forbidden(service.createTemplate('org-1', 'u1', { name: 'x', sections: [] }));
      await forbidden(service.updateTemplate('t1', 'org-1', { name: 'x' }));
      await forbidden(service.create('v1', 'org-1', 'u1', { templateId: 't1' }));
      expect(prisma.vendorQuestionnaire.create).not.toHaveBeenCalled();
      expect(prisma.vendorQuestionnaireTemplate.findFirst).not.toHaveBeenCalled();
    });

    it('offers no uploads on the public form and says nothing about the subscription', async () => {
      const { service, storage, licensing } = make(OPEN, false);
      await expect(service.getPublicForm('tok')).resolves.toMatchObject({ evidence: null });
      await expect(service.addAttachment('tok', file)).rejects.toThrow('Este questionário não aceita anexos');
      expect(storage.uploadFile).not.toHaveBeenCalled();
      expect(licensing.hasActiveAddon).toHaveBeenCalledWith('org-1', 'vendor_security');
    });
  });

  describe('answers and old scores', () => {
    const answered = {
      ...OPEN, status: 'COMPLETED', scoringVersion: null, attachments: [], completedAt: new Date('2026-05-01'),
      responses: [{ sectionKey: 'compliance', questionKey: 'incident_history', answer: 'Sim' }],
    };

    it('recalculates old answers without punishing the questions the old form never showed', async () => {
      const [q] = await make(answered).service.list('v1', 'org-1');
      expect(q).toMatchObject({ legacyScoring: true, score: 0 }); // "yes, we had incidents" used to score 100
      expect(q.evaluation!.attention).toBe(1);
    });

    it('changes the vendor only when asked to', async () => {
      const { service, prisma } = make(answered);
      await service.list('v1', 'org-1');
      expect(prisma.vendor.update).not.toHaveBeenCalled();
      await service.applyScore('q1', 'org-1');
      expect(prisma.vendor.update.mock.calls[0][0].data).toMatchObject({ riskScore: 0, riskLevel: 'CRITICAL' });
    });
  });
});

describe('the link sent to the vendor', () => {
  const withTrail = (questionnaire: any = { ...OPEN, title: 'Q', token: 'old-token' }) => {
    const t = make(questionnaire);
    t.prisma.auditLog = { create: jest.fn().mockResolvedValue({}) };
    t.prisma.$transaction = jest.fn((operations: Promise<unknown>[]) => Promise.all(operations));
    return t;
  };

  it('gives the same answer to an unknown, switched off or expired link', async () => {
    const closed = [
      make(null),
      make({ ...OPEN, linkDisabledAt: new Date() }),
      make({ ...OPEN, expiresAt: new Date(0) }),
      make({ ...OPEN, vendor: { ...OPEN.vendor, organization: { isActive: false } } }),
    ];
    for (const { service, storage } of closed) {
      for (const call of [
        () => service.getPublicForm('tok'),
        () => service.submit('tok', { responses: [] }),
        () => service.addAttachment('tok', undefined),
        () => service.removeAttachment('tok', 'f1'),
      ]) {
        await expect(call()).rejects.toBeInstanceOf(NotFoundException);
        await expect(call()).rejects.toThrow(LINK_UNAVAILABLE);
      }
      expect(storage.uploadFile).not.toHaveBeenCalled();
    }
  });

  it('is replaced, switched off and on and given an end, each written in the trail', async () => {
    const { service, prisma } = withTrail({ ...OPEN, title: 'Q', token: 'old-token', linkDisabledAt: null });
    const { token } = await service.rotateLink('q1', 'org-1', 'u1');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await service.setLink('q1', 'org-1', 'u1', { enabled: false });
    await service.setLink('q1', 'org-1', 'u1', { enabled: true }); // already on: nothing to write
    const end = new Date(Date.now() + 86_400_000).toISOString();
    await service.setLink('q1', 'org-1', 'u1', { expiresAt: end });
    const trail = prisma.auditLog.create.mock.calls.map((c: any) => c[0].data);
    expect(trail.map((d: any) => d.action)).toEqual(['LINK_ROTATED', 'LINK_DISABLED', 'LINK_EXPIRY_CHANGED']);
    expect(trail[0]).toMatchObject({ organizationId: 'org-1', userId: 'u1', entity: 'vendor-questionnaires', entityId: 'q1' });
    expect(JSON.stringify(trail)).not.toContain(token);
    expect(prisma.vendorQuestionnaire.update.mock.calls[2][0].data).toEqual({ expiresAt: new Date(end), status: 'PENDING' });
  });

  it('cannot be managed once answered, nor by another organisation, nor with a past end', async () => {
    const done = withTrail({ ...OPEN, status: 'COMPLETED' });
    await expect(done.service.rotateLink('q1', 'org-1', 'u1')).rejects.toBeInstanceOf(BadRequestException);
    const other = withTrail(null);
    await expect(other.service.setLink('q1', 'org-2', 'u1', { enabled: false })).rejects.toBeInstanceOf(NotFoundException);
    expect(other.prisma.vendorQuestionnaire.findFirst.mock.calls[0][0].where).toEqual({ id: 'q1', vendor: { organizationId: 'org-2' } });
    const open = withTrail();
    await expect(open.service.setLink('q1', 'org-1', 'u1', { expiresAt: '2000-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    for (const t of [done, other, open]) expect(t.prisma.vendorQuestionnaire.update).not.toHaveBeenCalled();
  });

  it('is listed only to who can send questionnaires', async () => {
    const { service } = make({ ...OPEN, token: 'secret-link', responses: [] });
    expect((await service.list('v1', 'org-1', false))[0].token).toBeUndefined();
    expect((await service.list('v1', 'org-1', true))[0].token).toBe('secret-link');
  });
});
