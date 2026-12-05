import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export interface AiCallUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/** What each organisation has consumed from the AI providers: tokens per feature and per model. */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(private prisma: PrismaService) {}

  /** Counts one answered request. It never fails: the answer already obtained is worth more than the count. */
  async record(organizationId: string, endpoint: string, usage: AiCallUsage): Promise<void> {
    try {
      await this.prisma.aiCreditUsage.create({ data: { organizationId, endpoint, ...usage } });
    } catch (err) {
      this.logger.error(`AI usage of organisation ${organizationId} not recorded: ${(err as Error).message}`);
    }
  }

  async summary(organizationId: string) {
    const rows = await this.prisma.aiCreditUsage.groupBy({
      by: ['endpoint', 'model'],
      where: { organizationId },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, costUsd: true },
      _count: { _all: true },
    });

    const total = { totalTokens: 0, inputTokens: 0, outputTokens: 0, requestCount: 0 };
    // no cost is calculated unless a record carries one: unknown is not zero
    let estimatedCostUsd: number | null = null;
    const byEndpoint = new Map<string, { tokens: number; requests: number }>();
    const byModel = new Map<string, { tokens: number; requests: number }>();
    const add = (map: Map<string, { tokens: number; requests: number }>, key: string, tokens: number, requests: number) => {
      const entry = map.get(key) ?? { tokens: 0, requests: 0 };
      map.set(key, { tokens: entry.tokens + tokens, requests: entry.requests + requests });
    };

    for (const row of rows) {
      const tokens = row._sum.totalTokens ?? 0;
      const requests = row._count._all;
      total.totalTokens += tokens;
      total.inputTokens += row._sum.inputTokens ?? 0;
      total.outputTokens += row._sum.outputTokens ?? 0;
      total.requestCount += requests;
      if (row._sum.costUsd != null) estimatedCostUsd = (estimatedCostUsd ?? 0) + Number(row._sum.costUsd);
      add(byEndpoint, row.endpoint ?? 'chat', tokens, requests);
      add(byModel, row.model, tokens, requests);
    }

    const list = (map: Map<string, { tokens: number; requests: number }>) =>
      [...map].sort(([, a], [, b]) => b.tokens - a.tokens);

    return {
      ...total,
      estimatedCostUsd,
      byEndpoint: list(byEndpoint).map(([endpoint, v]) => ({ endpoint, ...v })),
      byModel: list(byModel).map(([model, v]) => ({ model, ...v })),
    };
  }
}
