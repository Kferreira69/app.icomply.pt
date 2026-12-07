import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { TranslationsController } from './translations.controller';
import { TranslationsService } from './translations.service';

const PLATFORM = { id: 'u1', organizationId: 'o1', role: 'SUPER_ADMIN', organization: { name: 'Contemporary Constellation, Lda' } };
const CUSTOMER = { id: 'u2', organizationId: 'o2', role: 'SUPER_ADMIN', organization: { name: 'Cliente' } };

function service(existing: { value: string } | null = null) {
  const prisma = {
    user: {
      findUnique: jest.fn(({ where }) => Promise.resolve(where.id === 'u1' ? PLATFORM : CUSTOMER)),
      findMany: jest.fn().mockResolvedValue([{ id: 'u1' }]),
    },
    translationOverride: {
      findUnique: jest.fn().mockResolvedValue(existing),
      findMany: jest.fn().mockResolvedValue([{ key: 'common.save', value: 'Gravar' }]),
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
  };
  return { prisma, translations: new TranslationsService(prisma as any, { get: () => undefined } as any) };
}

describe('DeepL address', () => {
  it.each([['abc', 'api.deepl.com'], ['abc:fx', 'api-free.deepl.com']])('a key %s is sent to %s', async (key, host) => {
    const sent = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ translations: [{ text: 'Save' }] }) } as any);
    const translations = new TranslationsService({} as any, { get: () => key } as any);
    await expect(translations.translate('Guardar', 'en')).resolves.toEqual(['Save']);
    expect(sent.mock.calls[0][0]).toBe(`https://${host}/v2/translate`);
    sent.mockRestore();
  });
});

describe('text corrections', () => {
  it('a customer administrator cannot change or remove a text', async () => {
    const { prisma, translations } = service({ value: 'x' });
    await expect(translations.upsertOverride('pt', 'common.save', 'Outro', 'u2')).rejects.toThrow(ForbiddenException);
    await expect(translations.deleteOverride('pt', 'common.save', 'u2')).rejects.toThrow(ForbiddenException);
    await expect(translations.assertAdmin(undefined)).rejects.toThrow(ForbiddenException);
    expect(prisma.translationOverride.upsert).not.toHaveBeenCalled();
    expect(prisma.translationOverride.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses unknown languages, malformed keys and empty or huge texts', async () => {
    const { prisma, translations } = service();
    for (const [locale, key, value] of [
      ['de', 'common.save', 'x'],
      ['pt', 'common save', 'x'],
      ['pt', '../x', 'x'],
      ['pt', 'common.save', '   '],
      ['pt', 'common.save', 'a'.repeat(5001)],
      ['pt', 'common.save', undefined],
    ]) {
      await expect(translations.upsertOverride(locale as string, key as string, value, 'u1')).rejects.toThrow(BadRequestException);
    }
    expect(prisma.translationOverride.upsert).not.toHaveBeenCalled();
  });

  it('accepts a key with accented letters and keeps the previous text in the history', async () => {
    const { prisma, translations } = service({ value: 'Nível' });
    await translations.upsertOverride('pt', 'boardReports.riskLevel.nível', 'Grau', 'u1');
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'UPDATE',
        entity: 'TranslationOverride',
        entityId: 'pt:boardReports.riskLevel.nível',
        userId: 'u1',
        oldValues: { value: 'Nível' },
        newValues: { value: 'Grau' },
      }),
    });
  });

  it('does not record the removal of a correction that does not exist', async () => {
    const { prisma, translations } = service(null);
    await expect(translations.deleteOverride('pt', 'common.save', 'u1')).resolves.toEqual({ count: 0 });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('gives the corrections of a language as a map, and nothing for an unknown one', async () => {
    const { translations } = service();
    await expect(translations.getOverridesMap('pt')).resolves.toEqual({ 'common.save': 'Gravar' });
    await expect(translations.getOverridesMap('xx')).resolves.toEqual({});
  });

  it('never applies or lists a row saved from outside the platform organisation', async () => {
    const { prisma, translations } = service();
    await translations.getOverridesMap('pt');
    await translations.listOverrides();
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organization: { name: { contains: 'contemporary constellation', mode: 'insensitive' } } },
      select: { id: true },
    });
    for (const [query] of prisma.translationOverride.findMany.mock.calls as any[]) {
      expect(query.where.updatedBy).toEqual({ in: ['u1'] });
    }
  });

  it('only the map of corrections is public', () => {
    const reflector = new Reflector();
    const proto = TranslationsController.prototype;
    expect(reflector.get(IS_PUBLIC_KEY, proto.getOverridesMap)).toBe(true);
    for (const name of ['listOverrides', 'history', 'upsertOverride', 'deleteOverride', 'translate', 'translateBatch'] as const) {
      expect(reflector.get(IS_PUBLIC_KEY, proto[name])).toBeFalsy();
    }
  });
});
