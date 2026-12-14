// The conversation between the reporter and who handles the case, by subject. Messages and files are only added:
// nothing is edited or deleted. The reporter comes in with their code, and nothing about their request is kept.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { assertNoVirus } from '../common/scan/virus-scan';
import { safeFileName } from '../common/storage/upload-rules';
import { required, text } from '../common/utils/input';
import { CHANNEL_POLICY, conversationAccess } from './channel-policy';
import { cleanFile } from './file-cleaning';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';
import { SEALED_FIELDS, hashToken, isHashedToken, openFields, openFile, seal, sealFile } from './channel-vault';

export const CONVERSATION_LIMITS = {
  threads: 10,
  filesPerMessage: 5,
  fileBytes: 10 * 1024 * 1024,
  bodyLength: 5000,
  // What one reporter's code can add to a case
  reporterMessages: 200,
  reporterFiles: 30,
  reporterBytes: 100 * 1024 * 1024,
};

export interface Upload {
  originalname: string;
  buffer: Buffer;
}

interface Case {
  id: string;
  organizationId: string;
  referenceCode: string;
  status: string;
  isAnonymous: boolean;
}

const CASE = { id: true, organizationId: true, referenceCode: true, status: true, isAnonymous: true } as const;

// The storage key never leaves the server.
const THREADS = {
  id: true,
  subject: true,
  createdAt: true,
  messages: {
    select: {
      id: true,
      fromReporter: true,
      authorId: true,
      body: true,
      createdAt: true,
      readAt: true,
      files: { select: { id: true, name: true, size: true }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const;

const NOT_FOUND = 'Denúncia não encontrada.';
const UNAVAILABLE = 'A conversa não está disponível para esta denúncia.';

@Injectable()
export class WhistleblowConversationService {
  constructor(
    private prisma: PrismaService,
    private channel: WhistleblowChannelService,
    private alerts: WhistleblowAlertsService,
    private storage: StorageService,
  ) {}

  // ── Reporter ──────────────────────────────────────────────────

  /** Not available until the organisation has designated its people: there is no one it would be private with. */
  async forReporter(token: unknown) {
    const report = await this.byToken(token);
    if (!(await this.channel.load(report.organizationId))) return { available: false, canWrite: false, threads: [] };
    const threads = await this.threads(report);
    await this.markRead(report.id, false);
    return {
      available: true,
      canWrite: report.status !== 'ARCHIVED',
      // Who writes for the organisation is not named to the reporter.
      threads: threads.map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ authorId: _, ...message }) => message),
      })),
    };
  }

  async reporterPost(token: unknown, dto: any, files: Upload[] = []) {
    const report = await this.byToken(token);
    if (!(await this.channel.load(report.organizationId))) throw new BadRequestException(UNAVAILABLE);
    // One alert until it is read, however many messages follow.
    const waiting = await this.prisma.whistleblowMessage.count({
      where: { fromReporter: true, readAt: null, thread: { reportId: report.id } },
    });
    await this.post(report, null, dto, files);
    if (!waiting) void this.tellTeam(report);
    return this.forReporter(token);
  }

  async reporterFile(token: unknown, fileId: unknown) {
    const report = await this.byToken(token);
    if (!(await this.channel.load(report.organizationId))) throw new BadRequestException(UNAVAILABLE);
    return this.file(report, fileId);
  }

  // ── Organisation ──────────────────────────────────────────────

  async forTeam(organizationId: string, reportId: string, userId: string) {
    const { report, access } = await this.allowed(organizationId, reportId, userId);
    const threads = await this.threads(report);
    await this.channel.recordRead(organizationId, reportId, userId, 'CONVERSATION');
    // Read is read by who answers: the officer looking does not tell the reporter that the handler saw it.
    if (access.write) await this.markRead(reportId, true);

    const authors = await this.prisma.user.findMany({
      where: {
        organizationId,
        id: { in: [...new Set(threads.flatMap((t) => t.messages.map((m) => m.authorId ?? '')).filter(Boolean))] },
      },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(authors.map((a) => [a.id, `${a.firstName} ${a.lastName}`.trim()]));
    return {
      canWrite: access.write && report.status !== 'ARCHIVED',
      threads: threads.map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ authorId, ...message }) => ({
          ...message,
          author: (authorId && names.get(authorId)) || null,
        })),
      })),
    };
  }

  async teamPost(organizationId: string, reportId: string, userId: string, dto: any, files: Upload[] = []) {
    const { report, access } = await this.allowed(organizationId, reportId, userId);
    if (!access.write) throw new ForbiddenException('Só quem está com o caso escreve ao denunciante.');
    await this.post(report, userId, dto, files);
    await this.channel.record(organizationId, reportId, userId, 'MESSAGE');
    return this.forTeam(organizationId, reportId, userId);
  }

  async teamFile(organizationId: string, reportId: string, userId: string, fileId: string) {
    const { report } = await this.allowed(organizationId, reportId, userId);
    const file = await this.file(report, fileId);
    await this.channel.record(organizationId, reportId, userId, 'DOWNLOAD');
    return file;
  }

  private async allowed(organizationId: string, reportId: string, userId: string) {
    const { channel, facts } = await this.channel.open(organizationId, reportId, userId);
    if (!channel || !facts) throw new BadRequestException(UNAVAILABLE);
    const access = conversationAccess(channel, userId, facts);
    if (!access.read) {
      throw new ForbiddenException('A conversa é de quem está com o caso e de quem responde pelo canal.');
    }
    const report = await this.prisma.whistleblowReport.findFirst({
      where: { id: reportId, organizationId },
      select: CASE,
    });
    if (!report) throw new NotFoundException(NOT_FOUND);
    return { report, access };
  }

  // ── Both sides ────────────────────────────────────────────────

  private async byToken(token: unknown): Promise<Case> {
    // Only a plain text value ever reaches the query.
    if (typeof token !== 'string' || !token || isHashedToken(token)) throw new NotFoundException(NOT_FOUND);
    const find = (secureToken: string) => this.prisma.whistleblowReport.findUnique({ where: { secureToken }, select: CASE });
    const report = (await find(hashToken(token))) ?? (await find(token));
    if (!report) throw new NotFoundException(NOT_FOUND);
    return report;
  }

  private async threads(report: Case) {
    const threads = await this.prisma.whistleblowThread.findMany({
      where: { reportId: report.id },
      select: THREADS,
      orderBy: { createdAt: 'asc' },
    });
    const org = report.organizationId;
    return threads.map((thread) => ({
      ...openFields(org, thread, SEALED_FIELDS.thread),
      messages: thread.messages.map((message) => ({
        ...openFields(org, message, SEALED_FIELDS.message),
        files: message.files.map((file) => openFields(org, file, SEALED_FIELDS.file)),
      })),
    }));
  }

  private markRead(reportId: string, fromReporter: boolean) {
    return this.prisma.whistleblowMessage.updateMany({
      where: { fromReporter, readAt: null, thread: { reportId } },
      data: { readAt: new Date() },
    });
  }

  /** `authorId` null: the reporter. Everything is checked before anything is stored. */
  private async post(report: Case, authorId: string | null, dto: any, files: Upload[]) {
    if (report.status === 'ARCHIVED') {
      throw new BadRequestException('Este caso está arquivado: já não recebe mensagens.');
    }
    const body = text(dto?.body, CONVERSATION_LIMITS.bodyLength) ?? '';
    if (!body && !files.length) throw new BadRequestException('Escreva uma mensagem ou junte um ficheiro.');
    if (files.length > CONVERSATION_LIMITS.filesPerMessage) {
      throw new BadRequestException('Demasiados ficheiros numa só mensagem.');
    }

    const threadId = text(dto?.threadId, 100);
    if (threadId) {
      const found = await this.prisma.whistleblowThread.findFirst({
        where: { id: threadId, reportId: report.id },
        select: { id: true },
      });
      if (!found) throw new NotFoundException('Assunto não encontrado.');
    }
    const subject = threadId ? null : required(dto?.subject, 'Assunto', 200);
    if (!threadId && (await this.prisma.whistleblowThread.count({ where: { reportId: report.id } })) >= CONVERSATION_LIMITS.threads) {
      throw new BadRequestException('Este caso já atingiu o limite de assuntos.');
    }
    if (!authorId) await this.assertRoom(report.id, files);

    const keepNames = !!authorId || !report.isAnonymous || CHANNEL_POLICY.keepAnonymousFileNames;
    const before = keepNames || !files.length
      ? 0
      : await this.prisma.whistleblowFile.count({ where: { message: { thread: { reportId: report.id } } } });
    // One at a time: unpacking several documents at once would multiply the memory a message can take.
    const cleaned: Array<{ ext: string; data: Buffer; name: string }> = [];
    for (const [i, file] of files.entries()) {
      await assertNoVirus(file.buffer);
      const { ext, data } = await cleanFile(file);
      cleaned.push({ ext, data, name: keepNames ? safeFileName(file.originalname) : `anexo-${before + i + 1}.${ext}` });
    }

    const stored: Array<{ name: string; storageKey: string; size: number }> = [];
    try {
      for (const file of cleaned) {
        // The storage only ever learns a neutral name.
        const sealed = sealFile(report.organizationId, file.data);
        const { key } = await this.storage.uploadFile(sealed, `anexo.${file.ext}`, 'application/octet-stream', 'whistleblow');
        stored.push({ name: seal(report.organizationId, file.name), storageKey: key, size: file.data.length });
      }
      const message = { fromReporter: !authorId, authorId, body: seal(report.organizationId, body), files: { create: stored } };
      if (threadId) {
        await this.prisma.whistleblowMessage.create({ data: { ...message, threadId } });
      } else {
        await this.prisma.whistleblowThread.create({
          data: { reportId: report.id, subject: seal(report.organizationId, subject!), messages: { create: message } },
        });
      }
    } catch (e) {
      await Promise.all(stored.map((f) => this.storage.deleteFile(f.storageKey).catch(() => undefined)));
      throw e;
    }
  }

  private async assertRoom(reportId: string, files: Upload[]) {
    const mine = { fromReporter: true, thread: { reportId } };
    if ((await this.prisma.whistleblowMessage.count({ where: mine })) >= CONVERSATION_LIMITS.reporterMessages) {
      throw new BadRequestException('Este caso já atingiu o limite de mensagens.');
    }
    if (!files.length) return;
    const used = await this.prisma.whistleblowFile.aggregate({
      where: { message: mine },
      _count: true,
      _sum: { size: true },
    });
    const bytes = files.reduce((sum, f) => sum + f.buffer.length, used._sum.size ?? 0);
    if (used._count + files.length > CONVERSATION_LIMITS.reporterFiles || bytes > CONVERSATION_LIMITS.reporterBytes) {
      throw new BadRequestException('Este caso já atingiu o limite de ficheiros.');
    }
  }

  private async file(report: Case, fileId: unknown) {
    const file = typeof fileId === 'string' && fileId
      ? await this.prisma.whistleblowFile.findFirst({
          where: { id: fileId, message: { thread: { reportId: report.id } } },
          select: { name: true, storageKey: true },
        })
      : null;
    const data = file ? await this.storage.readFile(file.storageKey) : null;
    if (!file || !data) throw new NotFoundException('Ficheiro não encontrado.');
    const org = report.organizationId;
    return { name: openFields(org, file, SEALED_FIELDS.file).name, data: openFile(org, data) };
  }

  /** Never throws: the message is stored. */
  private async tellTeam(report: Case): Promise<void> {
    try {
      await this.alerts.send(report.organizationId, await this.channel.watchers(report.organizationId, report.id, true), {
        title: 'Nova mensagem num caso do canal de denúncias',
        message: `Referência ${report.referenceCode}.`,
        facts: [['Referência', report.referenceCode]],
        reportId: report.id,
      });
    } catch (e: any) {
      this.alerts.failed(report.organizationId, e);
    }
  }
}
