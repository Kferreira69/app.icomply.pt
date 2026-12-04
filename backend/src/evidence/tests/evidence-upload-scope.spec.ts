import { BadRequestException } from '@nestjs/common';
import { EvidenceService } from '../evidence.service';

const file = { buffer: Buffer.from('x'), originalname: 'a.txt', mimetype: 'text/plain' } as Express.Multer.File;

/** Records of two organisations; controls are the shared library. The finds honour the filter they receive. */
const rows: Record<string, any[]> = {
  project: [{ id: 'p1', organizationId: 'org1' }, { id: 'p2', organizationId: 'org2' }],
  task: [{ id: 't1', project: { organizationId: 'org1' } }, { id: 't2', project: { organizationId: 'org2' } }],
  risk: [{ id: 'r1', organizationId: 'org1' }, { id: 'r2', organizationId: 'org2' }],
  control: [{ id: 'c1' }],
};
const matches = (row: any, where: any): boolean =>
  Object.entries(where).every(([k, v]) => (v && typeof v === 'object' ? matches(row[k] ?? {}, v) : row[k] === v));

function setup() {
  const find = (model: string) => jest.fn(async ({ where }: any) => rows[model].find((r) => matches(r, where)) ?? null);
  const prisma = {
    project: { findFirst: find('project') },
    task: { findFirst: find('task') },
    risk: { findFirst: find('risk') },
    control: { findUnique: find('control') },
    evidence: { create: jest.fn(async ({ data }: any) => ({ id: 'e1', ...data })) },
  };
  const storage = { uploadFile: jest.fn(async () => ({ key: 'evidence/org1/a.txt', url: null, size: 1 })) };
  const service = new EvidenceService(prisma as any, storage as any);
  const upload = (links: Record<string, unknown>) => service.upload(file, { title: 'T', ...links } as any, 'u1', 'org1');
  return { prisma, storage, upload };
}

describe('EvidenceService.upload: the records it is attached to', () => {
  it('accepts the records of the organisation and a control of the library', async () => {
    const { prisma, upload } = setup();
    await upload({ projectId: 'p1', taskId: 't1', controlId: 'c1', riskId: 'r1' });
    expect(prisma.evidence.create.mock.calls[0][0].data).toMatchObject({ projectId: 'p1', taskId: 't1', controlId: 'c1', riskId: 'r1' });
  });

  it('stores no link when none is sent or the field is empty', async () => {
    const { prisma, upload } = setup();
    await upload({ projectId: '' });
    expect(prisma.evidence.create.mock.calls[0][0].data).toMatchObject({ projectId: null, taskId: null, controlId: null, riskId: null });
  });

  it.each([
    ['project of another organisation', { projectId: 'p2' }, 'Projeto inválido'],
    ['task of another organisation', { taskId: 't2' }, 'Tarefa inválida'],
    ['risk of another organisation', { riskId: 'r2' }, 'Risco inválido'],
    ['control that does not exist', { controlId: 'nada' }, 'Controlo inválido'],
    ['own project with a task of another', { projectId: 'p1', taskId: 't2' }, 'Tarefa inválida'],
    ['field sent twice', { projectId: ['p1', 'p2'] }, 'Projeto inválido'],
    ['field sent as an object', { projectId: { not: 'x' } }, 'Projeto inválido'],
  ])('refuses a %s and stores nothing', async (_, links, message) => {
    const { prisma, storage, upload } = setup();
    await expect(upload(links)).rejects.toThrow(new BadRequestException(message));
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(prisma.evidence.create).not.toHaveBeenCalled();
  });
});
