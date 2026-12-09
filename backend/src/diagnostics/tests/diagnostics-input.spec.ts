import { BadRequestException } from '@nestjs/common';
import { DiagnosticsService } from '../diagnostics.service';

function setup(known = ['q1', 'q2']) {
  const prisma: any = {
    diagnosticRun: {
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', organizationId: 'o1', sector: null }),
      findUnique: jest.fn().mockResolvedValue({ id: 'r1', answers: [] }),
      create: jest.fn(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    diagnosticQuestion: {
      findMany: jest.fn(async ({ where }: any) => where.id.in.filter((id: string) => known.includes(id)).map((id: string) => ({ id }))),
    },
    diagnosticAnswer: { upsert: jest.fn(async (args: any) => args) },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { prisma, service: new DiagnosticsService(prisma) };
}

describe('DiagnosticsService.submitAnswers', () => {
  it('saves the answers of questions that exist, in one transaction', async () => {
    const { prisma, service } = setup();
    await service.submitAnswers('r1', 'o1', { answers: [{ questionId: 'q1', value: true }, { questionId: 'q2', value: 0 }] } as any);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.diagnosticAnswer.upsert).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a question that does not exist', [{ questionId: 'nada', value: 1 }]],
    ['an answer without a value', [{ questionId: 'q1' }]],
    ['an answer that is null', [{ questionId: 'q1', value: null }]],
    ['an answer that is huge', [{ questionId: 'q1', value: 'x'.repeat(10_001) }]],
    ['too many answers', Array.from({ length: 501 }, () => ({ questionId: 'q1', value: 1 }))],
  ])('refuses %s, and writes nothing', async (_n, answers) => {
    const { prisma, service } = setup();
    await expect(service.submitAnswers('r1', 'o1', { answers } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.diagnosticAnswer.upsert).not.toHaveBeenCalled();
  });
});

describe('DiagnosticsService: the other inputs', () => {
  it('starts a run with the sector as text, and ignores what is not text', async () => {
    const { prisma, service } = setup();
    prisma.diagnosticRun.findFirst.mockResolvedValue(null);
    await service.startRun('o1', '  Banca  ', undefined);
    expect(prisma.diagnosticRun.create.mock.calls[0][0].data).toMatchObject({ sector: 'Banca', country: undefined });
    await expect(service.startRun('o1', 'x'.repeat(101))).rejects.toThrow(BadRequestException);
  });

  it('does not read ?category[not]=x as a filter', async () => {
    const { prisma, service } = setup();
    prisma.diagnosticQuestion.findMany = jest.fn().mockResolvedValue([]);
    await service.getQuestions({ not: 'x' });
    expect(prisma.diagnosticQuestion.findMany.mock.calls[0][0].where).toEqual({ isActive: true });
  });
});
