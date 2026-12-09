import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { assertPlatformAdmin, PLATFORM_ORG } from '../common/platform-admin';

export const TEXT_LOCALES = ['pt', 'en', 'es', 'fr'];
// same shape as the keys in frontend/messages (some have accented letters)
const TEXT_KEY = /^[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)*$/u;
const MAX_KEY = 200;
const MAX_VALUE = 5000;
const MAX_BATCH = 100;
const ENTITY = 'TranslationOverride';

/**
 * Corrections made in the back office to the texts of the application. The texts themselves live in Git
 * (frontend/messages); a row here replaces one of them, for every customer, until it is removed.
 * The frontend checks that a correction keeps the variables of the text it replaces before using it.
 */
@Injectable()
export class TranslationsService {
  private readonly deeplApiKey: string | undefined;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.deeplApiKey = this.config.get<string>('DEEPL_API_KEY');
  }

  assertAdmin(userId?: string) {
    return assertPlatformAdmin(this.prisma, userId);
  }

  // ── DeepL Translation ──────────────────────────────────────────

  private targetCode(locale: string): string {
    const map: Record<string, string> = { pt: 'PT-PT', en: 'EN-GB', fr: 'FR', es: 'ES' };
    return map[locale.toLowerCase()] ?? locale.toUpperCase();
  }

  /** The body of these routes is typed inline, so it is checked here: what is sent to DeepL is paid for. */
  private checkTexts(text: unknown, targetLang: unknown, sourceLang: unknown): string[] {
    const texts = Array.isArray(text) ? text : [text];
    if (!texts.length || texts.length > MAX_BATCH) {
      throw new BadRequestException(`Indique entre 1 e ${MAX_BATCH} textos para traduzir`);
    }
    if (texts.some(t => typeof t !== 'string' || t.length > MAX_VALUE)) {
      throw new BadRequestException(`Cada texto tem de ser texto e ter no máximo ${MAX_VALUE} caracteres`);
    }
    for (const lang of [targetLang, sourceLang ?? 'PT']) {
      if (typeof lang !== 'string' || !TEXT_LOCALES.includes(lang.slice(0, 2).toLowerCase())) {
        throw new BadRequestException('Idioma não suportado');
      }
    }
    return texts as string[];
  }

  async translate(
    text: string | string[],
    targetLang: string,
    sourceLang = 'PT',
  ): Promise<string[]> {
    const texts = this.checkTexts(text, targetLang, sourceLang);
    if (!this.deeplApiKey) {
      throw new InternalServerErrorException(
        'DEEPL_API_KEY is not configured. Add it to your .env file.',
      );
    }

    const body = new URLSearchParams();
    body.append('target_lang', this.targetCode(targetLang));
    // DeepL takes the source language without a region
    body.append('source_lang', sourceLang.slice(0, 2).toUpperCase());
    texts.forEach(t => body.append('text', t));

    // DeepL's free keys end in ":fx" and only work on their own address
    const host = this.deeplApiKey.endsWith(':fx') ? 'api-free.deepl.com' : 'api.deepl.com';
    const response = await fetch(`https://${host}/v2/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `DeepL-Auth-Key ${this.deeplApiKey}`,
      },
      body: body.toString(),
    });

    if (!response.ok) {
      // What the provider answered is not passed on to the screen
      throw new InternalServerErrorException(`O serviço de tradução respondeu com o erro ${response.status}`);
    }

    const result = await response.json() as { translations: { text: string }[] };
    return result.translations.map(t => t.text);
  }

  async translateOne(text: string, targetLang: string, sourceLang = 'PT'): Promise<string> {
    const [translated] = await this.translate(text, targetLang, sourceLang);
    return translated;
  }

  // ── Corrections ───────────────────────────────────────────────

  private check(locale: string, key: string) {
    if (!TEXT_LOCALES.includes(locale)) throw new BadRequestException('Idioma não suportado');
    if (key.length > MAX_KEY || !TEXT_KEY.test(key)) throw new BadRequestException('Chave de texto inválida');
  }

  /**
   * Only rows written by the platform organisation count. Before corrections were restricted to it, a
   * customer could save rows, which had no effect; they stay in the table and must not start to apply.
   */
  private async fromPlatform() {
    const users = await this.prisma.user.findMany({
      where: { organization: { name: { contains: PLATFORM_ORG, mode: 'insensitive' } } },
      select: { id: true },
    });
    return { updatedBy: { in: users.map(u => u.id) } };
  }

  async listOverrides(locale?: string) {
    return this.prisma.translationOverride.findMany({
      where: { ...(await this.fromPlatform()), ...(locale && { locale }) },
      orderBy: [{ locale: 'asc' }, { key: 'asc' }],
    });
  }

  /** Public: the frontend applies these on top of its own files, also on pages without a session. */
  async getOverridesMap(locale: string): Promise<Record<string, string>> {
    if (!TEXT_LOCALES.includes(locale)) return {};
    const overrides = await this.prisma.translationOverride.findMany({
      where: { locale, ...(await this.fromPlatform()) },
      select: { key: true, value: true },
    });
    return Object.fromEntries(overrides.map(o => [o.key, o.value]));
  }

  async upsertOverride(locale: string, key: string, value: unknown, userId?: string) {
    const actor = await this.assertAdmin(userId);
    this.check(locale, key);
    if (typeof value !== 'string' || !value.trim() || value.length > MAX_VALUE) {
      throw new BadRequestException('O texto não pode ficar vazio nem passar dos 5000 caracteres');
    }
    const where = { locale_key: { locale, key } };
    const before = await this.prisma.translationOverride.findUnique({ where });
    const saved = await this.prisma.translationOverride.upsert({
      where,
      create: { locale, key, value, updatedBy: actor.id },
      update: { value, updatedBy: actor.id },
    });
    await this.record(actor, before ? 'UPDATE' : 'CREATE', locale, key, before?.value, value);
    return saved;
  }

  /** Removes the correction: the text goes back to the one in the application. */
  async deleteOverride(locale: string, key: string, userId?: string) {
    const actor = await this.assertAdmin(userId);
    this.check(locale, key);
    const before = await this.prisma.translationOverride.findUnique({ where: { locale_key: { locale, key } } });
    if (!before) return { count: 0 };
    const result = await this.prisma.translationOverride.deleteMany({ where: { locale, key } });
    await this.record(actor, 'DELETE', locale, key, before.value, undefined);
    return result;
  }

  async history(locale: string, key: string) {
    this.check(locale, key);
    const rows = await this.prisma.auditLog.findMany({
      where: { entity: ENTITY, entityId: `${locale}:${key}` },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { firstName: true, lastName: true } } },
    });
    return rows.map(r => ({
      at: r.createdAt,
      action: r.action,
      by: r.user ? `${r.user.firstName} ${r.user.lastName}`.trim() : null,
      from: (r.oldValues as { value?: string } | null)?.value ?? null,
      to: (r.newValues as { value?: string } | null)?.value ?? null,
    }));
  }

  private async record(
    actor: { id: string; organizationId: string },
    action: string, locale: string, key: string, from?: string, to?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        organizationId: actor.organizationId,
        userId: actor.id,
        action,
        entity: ENTITY,
        entityId: `${locale}:${key}`,
        ...(from !== undefined && { oldValues: { value: from } }),
        ...(to !== undefined && { newValues: { value: to } }),
      },
    });
  }
}
