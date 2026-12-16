import { BadGatewayException, BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { APP_VERSION, RELEASES } from '../releases';
import { AiCredentialsService, type OwnAiCredential } from './ai-credentials.service';
import { AiUsageService, type AiCallBilling, type AiCallUsage } from './ai-usage.service';
import { AiWalletService } from '../ai-billing/ai-wallet.service';
import { AI_LABELLING_FACTS, AI_LABELLING_GUIDE } from '../ai-labelling/ai-labelling.assistant';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ProviderReply {
  text: string;
  usage: AiCallUsage;
}

interface AnsweredRequest extends ProviderReply {
  billing: AiCallBilling;
}

const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-4-5';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

/** The AI feature a request came from, as counted in the usage page. */
export type AiFeature = 'chat' | 'generate-policy' | 'gap-analysis' | 'audit-prep';

@Injectable()
export class AiAssistantService {
  private readonly logger = new Logger(AiAssistantService.name);
  private readonly anthropicKey: string | undefined;
  private readonly openaiKey: string | undefined;
  private readonly anthropicUrl = 'https://api.anthropic.com/v1/messages';
  private readonly openaiUrl   = 'https://api.openai.com/v1/chat/completions';

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private credentials: AiCredentialsService,
    private usage: AiUsageService,
    private wallet: AiWalletService,
  ) {
    this.anthropicKey = this.config.get<string>('ANTHROPIC_API_KEY');
    this.openaiKey    = this.config.get<string>('OPENAI_API_KEY');
  }

  // ── Build rich org context for system prompt ─────────────────

  private async buildOrgContext(organizationId: string): Promise<string> {
    const [org, projects, riskCounts, taskCounts, auditCount, evidencePending] =
      await Promise.all([
        this.prisma.organization.findUnique({
          where: { id: organizationId },
          select: { name: true, industry: true, country: true, aiProvider: true, aiModel: true },
        }),
        this.prisma.project.findMany({
          where: { organizationId, status: { not: 'ARCHIVED' } },
          include: { framework: { select: { name: true, code: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.risk.groupBy({
          by: ['status'],
          where: { organizationId },
          _count: { id: true },
        }),
        this.prisma.task.groupBy({
          by: ['status'],
          where: { project: { organizationId } },
          _count: { id: true },
        }),
        this.prisma.audit.count({
          where: { organizationId, status: 'IN_PROGRESS' },
        }),
        this.prisma.evidence.count({
          where: { uploadedBy: { organizationId }, status: 'PENDING' },
        }),
      ]);

    const projectDetails = await Promise.all(
      projects.map(async (p) => {
        const [total, done] = await Promise.all([
          this.prisma.task.count({ where: { projectId: p.id } }),
          this.prisma.task.count({ where: { projectId: p.id, status: 'DONE' } }),
        ]);
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return `  - ${p.name} (${p.framework?.code ?? 'sem framework'}): ${pct}% completo, status: ${p.status}`;
      }),
    );

    const riskSummary = riskCounts.map((r) => `${r.status}: ${r._count.id}`).join(', ');
    const taskSummary = taskCounts.map((t) => `${t.status}: ${t._count.id}`).join(', ');

    return [
      `Organização: ${org?.name ?? 'N/A'} | Setor: ${org?.industry ?? 'N/A'} | País: ${org?.country ?? 'PT'}`,
      ``,
      `Projetos de conformidade ativos (${projects.length}):`,
      ...projectDetails,
      ``,
      `Riscos: ${riskSummary || 'nenhum registado'}`,
      `Tarefas: ${taskSummary || 'nenhuma registada'}`,
      `Auditorias em curso: ${auditCount}`,
      `Evidências pendentes de aprovação: ${evidencePending}`,
    ].join('\n');
  }

  /** What the assistant may say about the application itself: its version and what each release brought. */
  private appFacts(): string {
    const [current, ...older] = RELEASES;
    const items = current.changes.flatMap((c) => c.items).map((i) => `- ${i}`).join('\n');
    return [
      `Estás integrado na aplicação iComply, versão ${APP_VERSION} (${current.date}): ${current.title}.`,
      `Novidades desta versão:\n${items}`,
      `Versões anteriores: ${older.slice(0, 3).map((r) => `${r.version} (${r.title})`).join('; ')}.`,
      'Quando perguntarem pela versão ou pelo que há de novo, responde com estes factos e indica a página "Novidades" (no fundo do menu). Não inventes funcionalidades.',
    ].join('\n');
  }

  private buildSystemPrompt(context: string, currentModule?: string): string {
    const moduleGuidance: Record<string, string> = {
      gdpr:     'O utilizador está no módulo GDPR. Foca em ROPA, DPIA, DSAR, violações de dados e obrigações RGPD.',
      nis2:     'O utilizador está no módulo NIS2. Foca em medidas de segurança NIS2, gestão de incidentes e obrigações de reporte.',
      dora:     'O utilizador está no módulo DORA. Foca em resiliência operacional ICT, gestão de incidentes e testes TLPT.',
      soa:      'O utilizador está no módulo ISO 27001 SoA. Foca em controlos Annex A, implementação e evidências.',
      risks:    'O utilizador está no módulo de Riscos. Foca em avaliação de riscos, planos de tratamento e mitigação.',
      audits:   'O utilizador está no módulo de Auditorias. Foca em planning, findings, CAPAs e encerramento.',
      capa:     'O utilizador está no módulo CAPA. Foca em ações corretivas, verificação e encerramento de não-conformidades.',
      vendors:  'O utilizador está no módulo de Fornecedores. Foca em TPRM, avaliação de risco de terceiros e DPA.',
      policies: 'O utilizador está no módulo de Políticas. Foca em criação, aprovação, revisão e reconhecimento.',
      'ai-governance': 'O utilizador está no módulo de AI Governance. Foca em EU AI Act, ISO 42001, FRIA e inventário de sistemas IA.',
      'ai-labelling': AI_LABELLING_GUIDE,
    };
    // the module comes from the browser: "constructor" or "__proto__" are not modules
    const moduleCtx = typeof currentModule === 'string' && Object.prototype.hasOwnProperty.call(moduleGuidance, currentModule)
      ? moduleGuidance[currentModule] : '';
    return `És um assistente especializado em conformidade regulatória chamado "iComply AI". Ajudas gestores de conformidade a navegar frameworks como ISO 27001, GDPR, NIS2, DORA, ISO 9001, RGPC e EU AI Act.

SOBRE A APLICAÇÃO:
${this.appFacts()}

CONTEXTO ATUAL DA ORGANIZAÇÃO:
${context}

ROTULAGEM DE CONTEÚDOS DE IA (menu Governação de IA → Rotulagem de IA, add-on AI Labelling):
${AI_LABELLING_FACTS}

${moduleCtx ? `CONTEXTO DO MÓDULO ATUAL:\n${moduleCtx}\n` : ''}INSTRUÇÕES:
- Responde sempre em português europeu (não brasileiro)
- Baseia as tuas respostas nos dados reais da organização quando relevante
- Sê direto e prático — fornece passos acionáveis e concretos
- Quando citares requisitos regulatórios, indica o artigo ou cláusula específica
- Se não souberes algo com certeza, diz-o claramente
- Mantém um tom profissional mas acessível
- Formata respostas com títulos e listas quando ajuda à legibilidade
- Identifica proativamente riscos urgentes ou incumprimentos críticos
- Termina respostas longas com "Próximos passos recomendados:" quando relevante

CAPACIDADES:
- Analisar estado de conformidade e identificar gaps prioritários
- Redigir borradores de políticas, procedimentos e cláusulas contratuais
- Explicar requisitos regulatórios com exemplos práticos
- Gerar checklists de auditoria e questionários de avaliação
- Ajudar na preparação de DPIAs, DSAR responses e relatórios de incidentes`;
  }

  // ── Anthropic ────────────────────────────────────────────────

  private async chatWithAnthropic(
    messages: ChatMessage[],
    systemPrompt: string,
    model?: string | null,
    apiKey: string | undefined = this.anthropicKey,
  ): Promise<ProviderReply> {
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY não configurada');

    const requested = model || DEFAULT_ANTHROPIC_MODEL;
    const response = await fetch(this.anthropicUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: requested,
        max_tokens: 2048,
        system: systemPrompt,
        messages,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic ${response.status}: ${err}`);
    }

    const result = await response.json() as {
      content: Array<{ type: string; text: string }>;
      model?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = result.content.find((c) => c.type === 'text')?.text;
    if (!text) throw new Error('Resposta vazia da Anthropic');
    const inputTokens = result.usage?.input_tokens ?? 0;
    const outputTokens = result.usage?.output_tokens ?? 0;
    return {
      text,
      usage: { model: result.model ?? requested, inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
    };
  }

  // ── OpenAI ───────────────────────────────────────────────────

  private async chatWithOpenAI(
    messages: ChatMessage[],
    systemPrompt: string,
    model?: string | null,
    apiKey: string | undefined = this.openaiKey,
  ): Promise<ProviderReply> {
    if (!apiKey) throw new Error('OPENAI_API_KEY não configurada');

    const openaiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages,
    ];

    const requested = model || DEFAULT_OPENAI_MODEL;
    const response = await fetch(this.openaiUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: requested,
        max_tokens: 2048,
        messages: openaiMessages,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI ${response.status}: ${err}`);
    }

    const result = await response.json() as {
      choices: Array<{ message: { content: string } }>;
      model?: string;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const text = result.choices?.[0]?.message?.content;
    if (!text) throw new Error('Resposta vazia da OpenAI');
    const inputTokens = result.usage?.prompt_tokens ?? 0;
    const outputTokens = result.usage?.completion_tokens ?? 0;
    return {
      text,
      usage: { model: result.model ?? requested, inputTokens, outputTokens, totalTokens: result.usage?.total_tokens ?? inputTokens + outputTokens },
    };
  }

  // ── The customer's own key ───────────────────────────────────

  private async chatWithOwnKey(own: OwnAiCredential, messages: ChatMessage[], systemPrompt: string): Promise<ProviderReply> {
    try {
      return own.provider === 'ANTHROPIC'
        ? await this.chatWithAnthropic(messages, systemPrompt, own.model, own.apiKey)
        : await this.chatWithOpenAI(messages, systemPrompt, own.model, own.apiKey);
    } catch (err) {
      // only the status is used: the provider's error text is neither logged nor shown (it may echo the key)
      const status = Number(/^(?:Anthropic|OpenAI) (\d{3})/.exec((err as Error).message)?.[1] ?? 0);
      this.logger.warn(`own AI key call failed (${own.provider}, status ${status || 'sem resposta'})`);
      if (status === 401 || status === 403) throw new BadRequestException('A chave de IA da sua organização foi recusada. Verifique-a em Definições → Utilização de IA.');
      if (status === 429) throw new BadRequestException('A conta de IA da sua organização atingiu um limite ou ficou sem saldo.');
      if (status === 400 || status === 404) throw new BadRequestException('O fornecedor recusou o pedido. Confirme o nome do modelo em Definições → Utilização de IA.');
      throw new BadGatewayException('O fornecedor de IA não respondeu. Tente outra vez.');
    }
  }

  // ── Main chat method ─────────────────────────────────────────

  async chat(
    organizationId: string,
    messages: ChatMessage[],
    currentModule?: string,
    feature: AiFeature = 'chat',
  ): Promise<string> {
    const reply = await this.askProvider(organizationId, messages, currentModule);
    await this.usage.record(organizationId, feature, reply.usage, reply.billing);
    return reply.text;
  }

  private async askProvider(
    organizationId: string,
    messages: ChatMessage[],
    currentModule?: string,
  ): Promise<AnsweredRequest> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { aiProvider: true, aiModel: true },
    });

    const provider = org?.aiProvider || 'AUTO';
    const model    = org?.aiModel || null;

    // the organisation's own key, when it has one, is the only one used: its account, its provider
    const own = await this.credentials.resolve(organizationId);

    const context      = await this.buildOrgContext(organizationId);
    const systemPrompt = this.buildSystemPrompt(context, currentModule);

    if (own) return { ...(await this.chatWithOwnKey(own, messages, systemPrompt)), billing: { ownKey: true } };

    // the organisation's model override belongs to one provider: never send it to the other
    const claudeModel = model?.startsWith('claude') ? model : null;
    const openaiModel = model && !model.startsWith('claude') ? model : null;

    // the models this request may end up on, to know how much balance to set aside for it
    const models: string[] = [];
    if (provider !== 'OPENAI' && this.anthropicKey) models.push(claudeModel || DEFAULT_ANTHROPIC_MODEL);
    if (provider !== 'ANTHROPIC' && this.openaiKey) models.push(openaiModel || DEFAULT_OPENAI_MODEL);
    // no key for the chosen provider: there is no request to pay for, and the error below says so
    if (!models.length) await this.askPlatform(provider, messages, systemPrompt, claudeModel, openaiModel);

    const inputChars = systemPrompt.length + messages.reduce((n, m) => n + m.content.length, 0);
    const metered = await this.wallet.metered(
      organizationId,
      { models, inputChars },
      () => this.askPlatform(provider, messages, systemPrompt, claudeModel, openaiModel),
    );
    return { ...metered.reply, billing: { ownKey: false, costUsd: metered.costUsd, chargedEur: metered.chargedEur } };
  }

  /** A request answered with the platform's own AI keys. */
  private async askPlatform(
    provider: string,
    messages: ChatMessage[],
    systemPrompt: string,
    claudeModel: string | null,
    openaiModel: string | null,
  ): Promise<ProviderReply> {
    // ANTHROPIC only
    if (provider === 'ANTHROPIC') {
      if (!this.anthropicKey) {
        throw new InternalServerErrorException(
          'ANTHROPIC_API_KEY não está configurada. Adicione-a ao ficheiro .env do servidor.',
        );
      }
      return this.chatWithAnthropic(messages, systemPrompt, claudeModel);
    }

    // OPENAI only
    if (provider === 'OPENAI') {
      if (!this.openaiKey) {
        throw new InternalServerErrorException(
          'OPENAI_API_KEY não está configurada. Adicione-a ao ficheiro .env do servidor.',
        );
      }
      return this.chatWithOpenAI(messages, systemPrompt, openaiModel);
    }

    // AUTO — OpenAI is the platform's default; Anthropic is the fallback
    if (this.openaiKey) {
      try {
        return await this.chatWithOpenAI(messages, systemPrompt, openaiModel);
      } catch (e: any) {
        this.logger.warn(`OpenAI falhou: ${e.message}`);
        if (this.anthropicKey) {
          return this.chatWithAnthropic(messages, systemPrompt, claudeModel);
        }
        throw new InternalServerErrorException('O fornecedor de IA não respondeu. Tente outra vez.');
      }
    }

    if (this.anthropicKey) {
      return this.chatWithAnthropic(messages, systemPrompt, claudeModel);
    }

    throw new InternalServerErrorException(
      'Nenhum provider de IA configurado. Adicione OPENAI_API_KEY ou ANTHROPIC_API_KEY ao .env do servidor.',
    );
  }
}
