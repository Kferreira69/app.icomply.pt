import { GdprController } from '../gdpr.controller';
import { GdprService } from '../gdpr.service';
import { DSAR_TYPES } from '../dsar-common';
import { MailService } from '../../common/mail/mail.service';
import { LANGS } from '../../common/i18n/language';
import { translateMessage } from '../../common/i18n/errors/translate';

describe('public data protection form: languages', () => {
  it.each([
    ['fr', 'fr'],
    ['es-ES,es;q=0.9,en;q=0.8', 'es'],
    ['en', 'en'],
    ['pt', 'pt'],
    ['de', 'pt'],
    [undefined, 'pt'],
  ])('a form sent with Accept-Language %s is answered in %s', async (header, lang) => {
    const service: any = { submitPublicDsar: jest.fn() };
    await new GdprController(service).submitPublicDsar('acme', {}, header);
    expect(service.submitPublicDsar).toHaveBeenCalledWith('acme', {}, lang);
  });

  it('the confirmation e-mail is asked for in that language', async () => {
    const prisma: any = {
      organization: { findUnique: jest.fn(async () => ({ id: 'o1', name: 'Acme' })) },
      dataSubjectRequest: { create: jest.fn(async ({ data }: any) => ({ id: 'abcdef12-0000', ...data })) },
      dsarEvent: { create: jest.fn() },
    };
    const mail: any = { getMode: () => 'smtp', sendDsarConfirmation: jest.fn() };
    const service = new GdprService(prisma, mail, {} as any);
    await service.submitPublicDsar('acme', { type: 'ACCESS', subjectEmail: 'ana@example.test' }, 'fr');
    expect(mail.sendDsarConfirmation).toHaveBeenCalledWith('ana@example.test', null, 'Acme', 'abcdef12-0000', 'fr');
  });

  const sent = async (lang: (typeof LANGS)[number], name: string | null) => {
    const mail = new MailService({ get: (_k: string, fallback?: unknown) => fallback } as any);
    const send = jest.spyOn(mail as any, 'send').mockResolvedValue(undefined);
    await mail.sendDsarConfirmation('ana@example.test', name, 'Acme <Lda>', 'abcdef12-0000', lang);
    const [, subject, html] = send.mock.calls[0] as string[];
    return { subject, html };
  };

  it.each([
    ['pt', 'Confirmação do seu pedido RGPD', 'Caro/a Ana,', 'Caro/a Titular,', '30 dias'],
    ['en', 'Confirmation of your GDPR request', 'Dear Ana,', 'Hello,', '30 days'],
    ['es', 'Confirmación de su solicitud RGPD', 'Hola, Ana:', 'Hola:', '30 días'],
    ['fr', 'Confirmation de votre demande RGPD', 'Bonjour Ana,', 'Bonjour,', '30 jours'],
  ] as const)('the e-mail in %s', async (lang, subject, named, unnamed, days) => {
    const withName = await sent(lang, 'Ana');
    expect(withName.subject).toBe(`${subject} — Acme <Lda>`);
    expect(withName.html).toContain(named);
    expect(withName.html).toContain(days);
    expect(withName.html).toContain('ABCDEF12');
    expect(withName.html).toContain('Acme &lt;Lda&gt;');
    expect((await sent(lang, null)).html).toContain(`<p>${unnamed}</p>`);
  });

  it('what a person types is escaped in the greeting', async () => {
    expect((await sent('en', '<img src=x>')).html).not.toContain('<img');
  });

  it.each(['en', 'es', 'fr'] as const)('the refusals of the form have words in %s', (lang) => {
    // two of them are written in English where they are thrown: in English they are already said
    const english = lang === 'en' ? [] : ['Organisation not found', 'ThrottlerException: Too Many Requests'];
    for (const message of ['Email e tipo de pedido são obrigatórios', 'Email inválido', ...english]) {
      expect(translateMessage(message, lang)).not.toBe(message);
    }
  });

  it.each(LANGS)('every type of request has a name and a description in %s', (lang) => {
    const types = require(`../../../../frontend/messages/${lang}.json`).dsarPublic.types;
    expect(Object.keys(types).sort()).toEqual([...DSAR_TYPES].sort());
    for (const type of DSAR_TYPES) {
      expect(types[type].label).toBeTruthy();
      expect(types[type].description).toBeTruthy();
    }
  });
});
