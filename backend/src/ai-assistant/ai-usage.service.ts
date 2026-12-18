import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export interface AiCallUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/** Who paid the provider for a request, and how. */
export interface AiCallBilling {
  ownKey: boolean;
  /** What it cost the platform; absent with the organisation's own key. */
  costUsd?: number;
  /** What was taken from the organisation's prepaid balance; null while the charging is off. */
  chargedEur?: number | null;
}

/** What each organisation has consumed from the AI providers: tokens per feature and per model. */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(private prisma: PrismaService) {}

  /** Counts one answered request. It never fails: the answer already obtained is worth more than the count. */
  async record(organizationId: string, endpoint: string, usage: AiCallUsage, billing: AiCallBilling): Promise<void> {
    try {
      await this.prisma.aiCreditUsage.create({ data: { organizationId, endpoint, ...usage, ...billing } });
    } catch (err) {
      this.logger.error(`AI usage of organisation ${organizationId} not recorded: ${(err as Error).message}`);
    }
  }

  async summary(organizationId: string) {
    const rows = await this.prisma.aiCreditUsage.groupBy({
      by: ['endpoint', 'model'],
      where: { organizationId },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, chargedEur: true },
      _count: { _all: true },
    });

    const total = { totalTokens: 0, inputTokens: 0, outputTokens: 0, requestCount: 0 };
    // what the requests took from the prepaid balance. What they cost the platform is not the customer's to see.
    let chargedEur = 0;
    type Entry = { tokens: number; requests: number; chargedEur: number };
    const byEndpoint = new Map<string, Entry>();
    const byModel = new Map<string, Entry>();
    const add = (map: Map<string, Entry>, key: string, tokens: number, requests: number, charged: number) => {
      const entry = map.get(key) ?? { tokens: 0, requests: 0, chargedEur: 0 };
      map.set(key, { tokens: entry.tokens + tokens, requests: entry.requests + requests, chargedEur: entry.chargedEur + charged });
    };

    for (const row of rows) {
      const tokens = row._sum.totalTokens ?? 0;
      const requests = row._count._all;
      total.totalTokens += tokens;
      total.inputTokens += row._sum.inputTokens ?? 0;
      total.outputTokens += row._sum.outputTokens ?? 0;
      total.requestCount += requests;
      const charged = Number(row._sum.chargedEur ?? 0);
      chargedEur += charged;
      add(byEndpoint, row.endpoint ?? 'chat', tokens, requests, charged);
      add(byModel, row.model, tokens, requests, charged);
    }

    const list = (map: Map<string, Entry>) =>
      [...map].sort(([, a], [, b]) => b.tokens - a.tokens);

    return {
      ...total,
      chargedEur,
      byEndpoint: list(byEndpoint).map(([endpoint, v]) => ({ endpoint, ...v })),
      byModel: list(byModel).map(([model, v]) => ({ model, ...v })),
    };
  }
}
