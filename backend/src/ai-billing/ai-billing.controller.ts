import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { stripeStatus } from '../licensing/stripe/stripe.config';
import { configProblem, micro, type AiBillingConfig } from './ai-pricing';
import { AiWalletService } from './ai-wallet.service';

const THIRTY_DAYS_MS = 30 * 86_400_000;
const EDITABLE = ['enabled', 'multiplier', 'eurPerUsd', 'packs', 'validityMonths', 'courtesyEur', 'prices'] as const;
const STATE = { 0: 'OK', 80: 'LOW', 95: 'CRITICAL', 100: 'EMPTY' } as const;

@ApiTags('AI Assistant')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller()
export class AiBillingController {
  constructor(
    private readonly wallet: AiWalletService,
    private readonly licensing: LicensingService,
    private readonly prisma: PrismaService,
    private readonly env: ConfigService,
  ) {}

  private get db(): any { return this.prisma; }
  private stripe() { return stripeStatus((k) => this.env.get<string>(k)); }

  /** Everybody learns whether the AI can answer; amounts, credits and packs are for administrators. */
  @Get('ai-usage/balance')
  @ApiOperation({ summary: 'State of the organisation’s prepaid AI balance' })
  async balance(@CurrentUser('organizationId') orgId: string, @CurrentUser('role') role: string) {
    const config = await this.wallet.config();
    if (!(await this.wallet.charges(orgId, config))) return { enabled: false };
    if (await this.db.orgAiCredential.findUnique({ where: { organizationId: orgId }, select: { organizationId: true } })) {
      return { enabled: true, ownKey: true };
    }
    const state = await this.wallet.balance(orgId);
    const open = { enabled: true, ownKey: false, state: STATE[state.level], percentUsed: state.percentUsed };
    if (role !== 'ADMIN') return open;

    const [credits, licence] = await Promise.all([
      this.db.aiCredit.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, kind: true, amount: true, remaining: true, expiresAt: true, cancelledAt: true, createdAt: true },
      }),
      this.db.license.findUnique({ where: { organizationId: orgId }, select: { id: true } }),
    ]);
    return {
      ...open,
      availableEur: state.available,
      nextExpiry: state.nextExpiry,
      packs: [...config.packs].sort((a, b) => a - b),
      validityMonths: config.validityMonths,
      canBuyOnline: this.stripe().ok && !!licence,
      credits: credits.map((c: any) => ({ ...c, amount: Number(c.amount), remaining: Number(c.remaining) })),
    };
  }

  // ── Backoffice ────────────────────────────────────────────────

  @Get('ai-billing/admin')
  async overview(@CurrentUser('userId') userId: string) {
    await this.licensing.assertSuperAdmin(userId);
    const config = await this.wallet.config();
    const now = new Date();
    const [orgs, usage, ownUsage, credits, candidates] = await Promise.all([
      this.db.organization.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, isDemoMode: true, aiCredential: { select: { organizationId: true } } },
      }),
      this.db.aiCreditUsage.groupBy({
        by: ['organizationId'],
        where: { ownKey: false, createdAt: { gte: new Date(now.getTime() - THIRTY_DAYS_MS) } },
        _sum: { costUsd: true, chargedEur: true },
        _count: { _all: true },
      }),
      this.db.aiCreditUsage.groupBy({
        by: ['organizationId'],
        where: { ownKey: true, createdAt: { gte: new Date(now.getTime() - THIRTY_DAYS_MS) } },
        _count: { _all: true },
      }),
      this.db.aiCredit.groupBy({
        by: ['organizationId'],
        where: { expiresAt: { gt: now } },
        _sum: { remaining: true },
      }),
      this.wallet.courtesyCandidates(),
    ]);
    const by = (rows: any[]) => new Map(rows.map((r) => [r.organizationId as string, r]));
    const [used, own, left] = [by(usage), by(ownUsage), by(credits)];
    const stripe = this.stripe();
    return {
      config,
      stripe: 'reason' in stripe ? { ok: false, reason: stripe.reason } : { ok: true, mode: stripe.mode },
      courtesyCandidates: candidates.length,
      clients: orgs.map((o: any) => {
        const u = used.get(o.id);
        const costEur = micro(Number(u?._sum.costUsd ?? 0) * config.eurPerUsd);
        return {
          id: o.id,
          name: o.name,
          demo: o.isDemoMode,
          ownKey: !!o.aiCredential,
          availableEur: Number(left.get(o.id)?._sum.remaining ?? 0),
          requests30d: u?._count._all ?? 0,
          ownKeyRequests30d: own.get(o.id)?._count._all ?? 0,
          costEur30d: costEur,
          chargedEur30d: Number(u?._sum.chargedEur ?? 0),
        };
      }),
    };
  }

  @Put('ai-billing/admin/settings')
  async saveSettings(@Body() body: Partial<AiBillingConfig>, @CurrentUser('userId') userId: string) {
    await this.licensing.assertSuperAdmin(userId);
    const patch: Partial<AiBillingConfig> = {};
    for (const key of EDITABLE) {
      if (body?.[key] !== undefined) (patch as any)[key] = body[key];
    }
    const problem = configProblem(patch);
    if (problem) throw new BadRequestException(problem);
    const before = await this.wallet.config();
    const next: AiBillingConfig = { ...before, ...patch };
    // given before the switch moves: nobody who already uses the AI finds it stopped
    const courtesyGiven = next.enabled && !before.enabled ? await this.wallet.grantCourtesy(next.courtesyEur, userId) : 0;
    await this.wallet.saveConfig(next, userId);
    return { config: next, courtesyGiven };
  }

  /** Balance given by hand: a pack paid by bank transfer, or an offer. */
  @Post('ai-billing/admin/clients/:orgId/credits')
  async addCredit(
    @Param('orgId') orgId: string,
    @Body() body: { amount?: unknown; note?: unknown },
    @CurrentUser('userId') userId: string,
  ) {
    await this.licensing.assertSuperAdmin(userId);
    const amount = body?.amount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 100_000) {
      throw new BadRequestException('Indique um valor em euros maior do que zero.');
    }
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    if (!note) throw new BadRequestException('Escreva uma nota a dizer a que se refere o carregamento.');
    const org = await this.db.organization.findUnique({ where: { id: orgId }, select: { id: true } });
    if (!org) throw new NotFoundException('Organização não encontrada');
    return this.wallet.credit(orgId, { kind: 'MANUAL', amount: micro(amount), note, createdById: userId });
  }

  @Get('ai-billing/admin/clients/:orgId/credits')
  async listCredits(@Param('orgId') orgId: string, @CurrentUser('userId') userId: string) {
    await this.licensing.assertSuperAdmin(userId);
    const rows = await this.db.aiCredit.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 200 });
    return rows.map((c: any) => ({ ...c, amount: Number(c.amount), remaining: Number(c.remaining) }));
  }

  @Post('ai-billing/admin/credits/:creditId/cancel')
  async cancelCredit(@Param('creditId') creditId: string, @CurrentUser('userId') userId: string) {
    await this.licensing.assertSuperAdmin(userId);
    if (!(await this.wallet.cancelCredit(creditId))) throw new NotFoundException('Carregamento não encontrado');
    return { ok: true };
  }
}
