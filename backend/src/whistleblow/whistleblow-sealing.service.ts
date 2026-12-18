// Encrypts, once, what was stored in the channel before it was encrypted. It runs when the server starts and does
// nothing when there is nothing left to do.
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { SEALED, SEALED_FIELDS, hashToken, isHashedToken, seal, vaultReady } from './channel-vault';

const PAGE = 200;

const unsealed = (value: unknown): value is string => typeof value === 'string' && value !== '' && !value.startsWith(SEALED);

/** What of this row still has to change. */
export function toSeal(organizationId: string, row: any, fields: readonly string[]): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const field of fields) if (unsealed(row[field])) data[field] = seal(organizationId, row[field] as string);
  return data;
}

@Injectable()
export class WhistleblowSealingService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WhistleblowSealingService.name);

  constructor(private prisma: PrismaService) {}

  async onApplicationBootstrap() {
    if (!vaultReady()) {
      this.logger.error('APP_ENCRYPTION_KEY is missing or invalid: the whistleblowing channel cannot store or read content.');
      return;
    }
    try {
      const changed = await this.sealAll();
      if (changed) this.logger.log(`Whistleblowing channel: ${changed} records encrypted.`);
    } catch (e: any) {
      this.logger.error(`Whistleblowing channel encryption failed: ${e?.message}`);
    }
  }

  async sealAll(): Promise<number> {
    const db = this.prisma as any;
    const report = { select: { organizationId: true } };

    return (
      (await this.each(db.whistleblowReport, {}, (row) => {
        const data = toSeal(row.organizationId, row, SEALED_FIELDS.report);
        if (!isHashedToken(row.secureToken)) data.secureToken = hashToken(row.secureToken);
        return data;
      })) +
      (await this.each(db.whistleblowPerson, { include: { report } }, (row) =>
        toSeal(row.report.organizationId, row, SEALED_FIELDS.person))) +
      (await this.each(db.whistleblowTimeline, { include: { report } }, (row) =>
        toSeal(row.report.organizationId, row, SEALED_FIELDS.timeline))) +
      (await this.each(db.whistleblowCaseMember, { include: { report } }, (row) =>
        toSeal(row.report.organizationId, row, SEALED_FIELDS.member))) +
      (await this.each(db.whistleblowThread, { include: { report } }, (row) =>
        toSeal(row.report.organizationId, row, SEALED_FIELDS.thread))) +
      (await this.each(db.whistleblowMessage, { include: { thread: { include: { report } } } }, (row) =>
        toSeal(row.thread.report.organizationId, row, SEALED_FIELDS.message))) +
      (await this.each(db.whistleblowFile, { include: { message: { include: { thread: { include: { report } } } } } }, (row) =>
        toSeal(row.message.thread.report.organizationId, row, SEALED_FIELDS.file))) +
      (await this.each(db.whistleblowAuditEntry, {}, (row) =>
        row.details && !row.details.sealed
          ? { details: { sealed: seal(row.organizationId, JSON.stringify(row.details)) } }
          : {}))
    );
  }

  private async each(table: any, query: object, patch: (row: any) => Record<string, unknown>): Promise<number> {
    let changed = 0;
    let after: string | undefined;
    for (;;) {
      const rows: any[] = await table.findMany({
        ...query,
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(after && { cursor: { id: after }, skip: 1 }),
      });
      for (const row of rows) {
        const data = patch(row);
        if (!Object.keys(data).length) continue;
        await table.update({ where: { id: row.id }, data, select: { id: true } });
        changed++;
      }
      if (rows.length < PAGE) return changed;
      after = rows[rows.length - 1].id;
    }
  }
}
