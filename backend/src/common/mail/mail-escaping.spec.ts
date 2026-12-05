import { MailService } from './mail.service';

const TYPED = '<a href="https://example.test">clique</a>';
const ESCAPED = '&lt;a href=&quot;https://example.test&quot;&gt;clique&lt;/a&gt;';

const setup = () => {
  const mail = new MailService({ get: (_: string, def?: unknown) => def } as any);
  const send = jest.spyOn(mail as any, 'send').mockResolvedValue(undefined);
  return { mail, html: () => send.mock.calls[0][2] as string };
};

describe('What people type is shown as text in platform emails', () => {
  it.each([
    ['invite', (m: MailService) => m.sendInvite('a@example.test', 't', TYPED, TYPED)],
    ['auditor invite', (m: MailService) => m.sendAuditorInvite('a@example.test', TYPED, TYPED, 'https://app.example.test/auditor/t', new Date())],
    ['weekly digest', (m: MailService) => m.sendWeeklyDigest('a@example.test', TYPED, TYPED, { overdueTasks: 1, highRisks: 0, openCapas: 0, expiringEvidence: 0 })],
    ['welcome', (m: MailService) => m.sendWelcome('a@example.test', TYPED)],
    ['notification title', (m: MailService) => m.sendNotification('a@example.test', TYPED, 'texto')],
  ])('%s', async (_name, call) => {
    const { mail, html } = setup();

    await call(mail);

    expect(html()).toContain(ESCAPED);
    expect(html()).not.toContain(TYPED);
  });
});
