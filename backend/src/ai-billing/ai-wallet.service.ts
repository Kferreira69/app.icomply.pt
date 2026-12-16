import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { escapeHtml, MailService } from '../common/mail/mail.service';
import { inForceWhere } from '../licensing/addon-validity';
import {
  addMonths, chargeEur, costUsd, DEFAULT_CONFIG, EMPTY_BELOW_EUR, levelFor, micro, percentUsed,
  type AiBillingConfig, type BalanceLevel, type ModelPrice,
} from './ai-pricing';

export interface MeteredUsage { model: string; inputTokens: number; outputTokens: number }

export interface Metered<T> {
  reply: T;
  /** What the request cost the platform. */
  costUsd: number;
  /** What was taken from the organisation's balance; null while the charging is off. */
  chargedEur: number | null;
}

export type CreditKind = 'PACK' | 'MANUAL' | 'COURTESY';

export interface NewCredit {
  kind: CreditKind;
  amount: number;
  stripeSessionId?: string;
  note?: string | null;
  createdById?: string | null;
}

const SETTINGS_ID = 'default';
/** A reservation this old belongs to a request that never finished (the server restarted). */
const STALE_HOLD_MS = 10 * 60_000;
/** The most an answer can be: the max_tokens the assistant asks the providers for. */
const MAX_OUTPUT_TOKENS = 2048;

export const EXHAUSTED_MESSAGE = 'O saldo de IA da sua organização terminou. Um administrador pode comprar um pack em Definições → Utilização de IA.';

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

/**
 * The prepaid AI balance of each organisation: credits with an expiry date, spent oldest first as requests
 * are answered with the platform's AI key. Requests made with the organisation's own key never come here.
 */
@Injectable()
export class AiWalletService {
  private readonly logger = new Logger(AiWalletService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private env: ConfigService,
  ) {}

  private get db(): any { return this.prisma; }

  // ── Settings ─────────────────────────────────────────────────

  async config(): Promise<AiBillingConfig> {
    const row = await this.db.aiBillingSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (!row) return { ...DEFAULT_CONFIG };
    return {
      enabled: row.enabled,
      multiplier: Number(row.multiplier),
      eurPerUsd: Number(row.eurPerUsd),
      packs: row.packs as number[],
      validityMonths: row.validityMonths,
      courtesyEur: Number(row.courtesyEur),
      prices: row.prices as ModelPrice[],
    };
  }

  async saveConfig(next: AiBillingConfig, userId: string): Promise<void> {
    const data = {
      enabled: next.enabled, multiplier: next.multiplier, eurPerUsd: next.eurPerUsd, packs: next.packs,
      validityMonths: next.validityMonths, courtesyEur: next.courtesyEur, prices: next.prices, updatedById: userId,
    };
    await this.db.aiBillingSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
  }

  /** Whether this organisation pays for the AI from a balance: the charging is on and it is not a demonstration. */
  async charges(organizationId: string, config: AiBillingConfig): Promise<boolean> {
    if (!config.enabled) return false;
    const org = await this.db.organization.findUnique({ where: { id: organizationId }, select: { isDemoMode: true } });
    return !org?.isDemoMode;
  }

  // ── Balance ──────────────────────────────────────────────────

  /** Runs with the organisation's wallet locked: reservations, debits and credits of one organisation never interleave. */
  private locked<T>(organizationId: string, work: (tx: any, wallet: { held: number; heldAt: Date | null }) => Promise<T>): Promise<T> {
    return this.db.$transaction(async (tx: any) => {
      await tx.$executeRaw`INSERT INTO "ai_wallets" ("organizationId", "updatedAt") VALUES (${organizationId}, NOW()) ON CONFLICT DO NOTHING`;
      const rows: { held: unknown; heldAt: Date | null }[] = await tx.$queryRaw`SELECT "held", "heldAt" FROM "ai_wallets" WHERE "organizationId" = ${organizationId} FOR UPDATE`;
      return work(tx, { held: Number(rows[0]?.held ?? 0), heldAt: rows[0]?.heldAt ?? null });
    });
  }

  private async available(db: any, organizationId: string, now: Date): Promise<number> {
    const sum = await db.aiCredit.aggregate({
      where: { organizationId, expiresAt: { gt: now } },
      _sum: { remaining: true },
    });
    return Number(sum._sum.remaining ?? 0);
  }

  async balance(organizationId: string, now = new Date()) {
    const [available, wallet, next] = await Promise.all([
      this.available(this.db, organizationId, now),
      this.db.aiWallet.findUnique({ where: { organizationId } }),
      this.db.aiCredit.findFirst({
        where: { organizationId, expiresAt: { gt: now }, remaining: { gte: EMPTY_BELOW_EUR } },
        orderBy: { expiresAt: 'asc' },
        select: { expiresAt: true },
      }),
    ]);
    const baseline = Number(wallet?.baseline ?? 0);
    return {
      available,
      percentUsed: percentUsed(available, baseline),
      level: levelFor(available, baseline),
      nextExpiry: (next?.expiresAt as Date | undefined) ?? null,
    };
  }

  /** Sets money aside for a request about to be made. Refuses when nothing is left. */
  private async reserve(organizationId: string, amount: number, now = new Date()): Promise<void> {
    const reserved = await this.locked(organizationId, async (tx, wallet) => {
      const stale = !wallet.heldAt || now.getTime() - wallet.heldAt.getTime() > STALE_HOLD_MS;
      const held = stale ? 0 : wallet.held;
      if ((await this.available(tx, organizationId, now)) - held < EMPTY_BELOW_EUR) return false;
      await tx.aiWallet.update({ where: { organizationId }, data: { held: micro(held + amount), heldAt: now } });
      return true;
    });
    if (!reserved) {
      // said once to the administrators, when the balance is what stopped the request (not just requests in flight)
      void this.warn(organizationId);
      throw new HttpException(EXHAUSTED_MESSAGE, HttpStatus.PAYMENT_REQUIRED);
    }
  }

  /**
   * Gives the reservation back and takes what the request really cost, from the credit that expires first.
   * A request that cost more than what was left takes what there is: the difference is the platform's.
   */
  private async settle(organizationId: string, reservedAmount: number, amount: number, now = new Date()): Promise<number> {
    return this.locked(organizationId, async (tx, wallet) => {
      const lots: { id: string; remaining: unknown }[] = await tx.aiCredit.findMany({
        where: { organizationId, expiresAt: { gt: now }, remaining: { gt: 0 } },
        orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, remaining: true },
      });
      let left = amount;
      for (const lot of lots) {
        if (left <= 0) break;
        const take = Math.min(left, Number(lot.remaining));
        await tx.aiCredit.update({ where: { id: lot.id }, data: { remaining: micro(Number(lot.remaining) - take) } });
        left = micro(left - take);
      }
      await tx.aiWallet.update({ where: { organizationId }, data: { held: Math.max(0, micro(wallet.held - reservedAmount)) } });
      return micro(amount - Math.max(0, left));
    });
  }

  private async release(organizationId: string, reservedAmount: number): Promise<void> {
    try {
      await this.locked(organizationId, (tx, wallet) =>
        tx.aiWallet.update({ where: { organizationId }, data: { held: Math.max(0, micro(wallet.held - reservedAmount)) } }),
      );
    } catch (err) {
      this.logger.error(`AI reservation of organisation ${organizationId} not released: ${(err as Error).message}`);
    }
  }

  /** Adds money to the balance. A Stripe payment is added once, however many times Stripe tells us about it. */
  async credit(organizationId: string, credit: NewCredit, now = new Date()): Promise<{ id: string; created: boolean }> {
    const config = await this.config();
    return this.locked(organizationId, async (tx) => {
      if (credit.stripeSessionId) {
        const before = await tx.aiCredit.findUnique({ where: { stripeSessionId: credit.stripeSessionId }, select: { id: true } });
        if (before) return { id: before.id as string, created: false };
      }
      const row = await tx.aiCredit.create({
        data: {
          organizationId,
          kind: credit.kind,
          amount: credit.amount,
          remaining: credit.amount,
          expiresAt: addMonths(now, config.validityMonths),
          stripeSessionId: credit.stripeSessionId ?? null,
          note: credit.note ?? null,
          createdById: credit.createdById ?? null,
        },
      });
      // the percentages shown and the two warnings start again from the new balance
      await tx.aiWallet.update({
        where: { organizationId },
        data: { baseline: await this.available(tx, organizationId, now), warnedLevel: 0 },
      });
      return { id: row.id as string, created: true };
    });
  }

  /** Takes back what is left of a credit given by mistake or refunded. */
  async cancelCredit(creditId: string): Promise<boolean> {
    const row = await this.db.aiCredit.findUnique({ where: { id: creditId } });
    if (!row) return false;
    await this.locked(row.organizationId, async (tx) => {
      await tx.aiCredit.update({ where: { id: creditId }, data: { remaining: 0, cancelledAt: new Date() } });
    });
    return true;
  }

  // ── Around each request ──────────────────────────────────────

  /**
   * Runs a request to an AI provider with the platform's key. With the charging on, it needs balance and takes
   * the real cost from it; with it off, the cost is only calculated, so the operator sees it before switching on.
   */
  async metered<T extends { usage: MeteredUsage }>(
    organizationId: string,
    estimate: { models: string[]; inputChars: number },
    call: () => Promise<T>,
  ): Promise<Metered<T>> {
    const config = await this.config();
    const costOf = (u: MeteredUsage) => costUsd(u.model, u.inputTokens, u.outputTokens, config.prices);

    if (!(await this.charges(organizationId, config))) {
      const reply = await call();
      return { reply, costUsd: costOf(reply.usage), chargedEur: null };
    }

    const inputTokens = Math.ceil(estimate.inputChars / 3);
    const reserved = Math.max(
      ...estimate.models.map((m) => chargeEur(costUsd(m, inputTokens, MAX_OUTPUT_TOKENS, config.prices), config)),
    );
    await this.reserve(organizationId, reserved);

    let reply: T;
    try {
      reply = await call();
    } catch (err) {
      await this.release(organizationId, reserved);
      throw err;
    }

    const cost = costOf(reply.usage);
    let charged = 0;
    try {
      charged = await this.settle(organizationId, reserved, chargeEur(cost, config));
    } catch (err) {
      // the answer is already here and paid for: the person gets it, and the failure is seen
      this.logger.error(`AI request of organisation ${organizationId} not charged: ${(err as Error).message}`);
    }
    void this.warn(organizationId);
    return { reply, costUsd: cost, chargedEur: charged };
  }

  // ── Warnings to the administrators ───────────────────────────

  /** Tells the organisation's administrators when the balance reaches 80 %, 95 % or the end. Once per level. */
  async warn(organizationId: string): Promise<void> {
    try {
      const config = await this.config();
      if (!(await this.charges(organizationId, config))) return;
      const state = await this.balance(organizationId);
      if (!state.level) return;
      await this.db.$executeRaw`INSERT INTO "ai_wallets" ("organizationId", "updatedAt") VALUES (${organizationId}, NOW()) ON CONFLICT DO NOTHING`;
      // whoever moves the level up sends the message; a request at the same moment finds it already moved
      const moved = await this.db.aiWallet.updateMany({
        where: { organizationId, warnedLevel: { lt: state.level } },
        data: { warnedLevel: state.level },
      });
      if (!moved.count) return;
      await this.tellAdmins(organizationId, state.level, state.available, config);
    } catch (err) {
      this.logger.error(`AI balance warning of organisation ${organizationId} failed: ${(err as Error).message}`);
    }
  }

  private async tellAdmins(organizationId: string, level: BalanceLevel, available: number, config: AiBillingConfig) {
    const admins: { id: string; email: string }[] = await this.db.user.findMany({
      where: { organizationId, role: 'ADMIN', status: 'ACTIVE' },
      select: { id: true, email: true },
    });
    if (!admins.length) return;

    const title = level === 100 ? 'O saldo de IA terminou' : `O saldo de IA está ${level} % gasto`;
    const first = level === 100
      ? 'O saldo de IA da sua organização terminou. O assistente e as ferramentas de IA ficam parados até ser comprado um pack.'
      : `A sua organização já gastou ${level} % do saldo de IA. Restam ${euros(available)}. Quando o saldo terminar, o assistente e as ferramentas de IA param até ser comprado um pack.`;
    const packs = `Packs disponíveis (sem IVA, válidos ${config.validityMonths} meses): ${[...config.packs].sort((a, b) => a - b).map((p) => `${p} €`).join(', ')}.`;
    const where = 'Para comprar: Definições → Utilização de IA. Em alternativa, ligue no mesmo ecrã a chave de IA da sua organização.';

    await this.db.notification.createMany({
      data: admins.map((a) => ({
        organizationId, userId: a.id, type: 'AI_BALANCE', title, message: `${first} ${packs} ${where}`,
        entityType: 'AiBalance',
      })),
    });

    const url = `${this.env.get<string>('FRONTEND_URL') || 'https://app.icomply.pt'}/settings/ai-usage`;
    const html = [first, packs, where].map(escapeHtml).join('<br><br>') + `<br><br><a href="${escapeHtml(url)}">Abrir Utilização de IA</a>`;
    // sent whatever the summary preferences say: at the end of the balance a feature stops working
    for (const admin of admins) {
      if (!admin.email) continue;
      try {
        await this.mail.sendNotification(admin.email, title, html);
      } catch (err) {
        this.logger.warn(`AI balance email to an administrator of ${organizationId} failed: ${(err as Error).message}`);
      }
    }
  }

  // ── Switching the charging on ────────────────────────────────

  /** Organisations that use or bought the AI, pay with the platform's key and never had the courtesy balance. */
  async courtesyCandidates(): Promise<string[]> {
    const orgs: { id: string }[] = await this.db.organization.findMany({
      where: {
        isDemoMode: false,
        aiCredential: { is: null },
        aiCredits: { none: { kind: 'COURTESY' } },
        OR: [
          { license: { is: { addons: { some: { addonKey: 'ai_copilot', ...inForceWhere() } } } } },
          { license: { is: { modules: { some: { module: 'aiAssistant', enabled: true } } } } },
          { aiCreditUsage: { some: {} } },
        ],
      },
      select: { id: true },
    });
    return orgs.map((o) => o.id);
  }

  async grantCourtesy(amount: number, userId: string): Promise<number> {
    if (!(amount > 0)) return 0;
    const ids = await this.courtesyCandidates();
    for (const id of ids) {
      await this.credit(id, { kind: 'COURTESY', amount, createdById: userId, note: 'Saldo de cortesia no arranque dos packs de IA' });
    }
    return ids.length;
  }
}
