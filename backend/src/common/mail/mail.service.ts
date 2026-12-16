import { Injectable, Logger } from '@nestjs/common';
import type { Lang } from '../i18n/language';
import { DSAR_CONFIRMATION } from './dsar-confirmation';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

// SendGrid loaded dynamically to avoid hard crash if package absent
let sgMail: any = null;
try { sgMail = require('@sendgrid/mail'); } catch {}

export const escapeHtml = (s: string): string =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// Words of the email asking for documents, in the language of the person who asks.
const AUDIT_REQUEST_WORDS = {
  pt: {
    subject: 'Pedido de documentação',
    deadline: 'Prazo',
    intro: (org: string, audit: string) => `<b>${org}</b> pede-lhe os documentos abaixo, no âmbito da auditoria <b>${audit}</b>:`,
    reply: (name: string) => `Responda a este email para falar com ${name}.`,
    footer: (org: string) => `iComply, em nome de ${org}`,
  },
  en: {
    subject: 'Document request',
    deadline: 'Deadline',
    intro: (org: string, audit: string) => `<b>${org}</b> asks you for the documents below, for the audit <b>${audit}</b>:`,
    reply: (name: string) => `Reply to this email to talk to ${name}.`,
    footer: (org: string) => `iComply, on behalf of ${org}`,
  },
  es: {
    subject: 'Solicitud de documentación',
    deadline: 'Plazo',
    intro: (org: string, audit: string) => `<b>${org}</b> le solicita los documentos siguientes, en el marco de la auditoría <b>${audit}</b>:`,
    reply: (name: string) => `Responda a este correo para hablar con ${name}.`,
    footer: (org: string) => `iComply, en nombre de ${org}`,
  },
  fr: {
    subject: 'Demande de documents',
    deadline: 'Échéance',
    intro: (org: string, audit: string) => `<b>${org}</b> vous demande les documents ci-dessous, dans le cadre de l’audit <b>${audit}</b> :`,
    reply: (name: string) => `Répondez à cet e-mail pour échanger avec ${name}.`,
    footer: (org: string) => `iComply, au nom de ${org}`,
  },
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private readonly mode: 'sendgrid' | 'smtp' | 'stub';

  constructor(private config: ConfigService) {
    const sgKey  = this.config.get<string>('SENDGRID_API_KEY', '');
    const host   = this.config.get<string>('SMTP_HOST', '');
    const user   = this.config.get<string>('SMTP_USER', '');
    const pass   = this.config.get<string>('SMTP_PASS', '');
    const port   = this.config.get<number>('SMTP_PORT', 587);

    if (sgKey && sgMail) {
      sgMail.setApiKey(sgKey);
      this.mode = 'sendgrid';
      this.logger.log('Mail: SendGrid API mode active');
    } else if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host, port,
        secure: port === 465,
        auth: { user, pass },
      });
      this.mode = 'smtp';
      this.logger.log(`Mail: SMTP mode active (${host}:${port})`);
    } else {
      this.mode = 'stub';
      this.logger.warn(
        'Mail: STUB mode — emails NOT sent. ' +
        'Set SENDGRID_API_KEY or SMTP_HOST+SMTP_USER+SMTP_PASS in .env.production',
      );
    }
  }

  private get from(): string {
    return this.config.get<string>('SMTP_FROM', 'iComply <noreply@app.icomply.pt>');
  }

  private get replyTo(): string {
    return this.config.get<string>('SMTP_REPLY_TO', 'iComply Support <support@icomply.pt>');
  }

  private get appUrl(): string {
    return this.config.get<string>('APP_URL', 'https://app.icomply.pt');
  }

  private get frontendUrl(): string {
    return this.config.get<string>('FRONTEND_URL', 'https://app.icomply.pt');
  }

  getMode(): string { return this.mode; }

  async testConnection(): Promise<{ ok: boolean; mode: string; error?: string }> {
    if (this.mode === 'sendgrid') {
      // SendGrid API — no persistent connection to verify; just confirm key is set
      return { ok: true, mode: 'sendgrid' };
    }
    if (this.mode === 'smtp' && this.transporter) {
      try {
        await this.transporter.verify();
        return { ok: true, mode: 'smtp' };
      } catch (err: any) {
        return { ok: false, mode: 'smtp', error: err.message };
      }
    }
    return { ok: false, mode: 'stub', error: 'No mail provider configured' };
  }

  async sendTestEmail(to: string): Promise<{ ok: boolean; mode: string; error?: string }> {
    try {
      await this.send(to, 'iComply — Teste de Email', `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1a56db;">✅ Configuração de Email OK</h2>
          <p>Este é um email de teste enviado pela plataforma iComply.</p>
          <p style="color: #666; font-size: 13px;">Modo: <strong>${this.mode.toUpperCase()}</strong><br>
          Remetente: <strong>${this.from}</strong><br>
          Data/hora: ${new Date().toISOString()}</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
          <p style="color: #999; font-size: 12px;">iComply Governance Operating System</p>
        </div>
      `);
      return { ok: true, mode: this.mode };
    } catch (err: any) {
      return { ok: false, mode: this.mode, error: err.message };
    }
  }

  private async send(
    to: string,
    subject: string,
    html: string,
    extra: { replyTo?: string; attachments?: Array<{ filename: string; content: Buffer }> } = {},
  ): Promise<void> {
    if (this.mode === 'stub') {
      this.logger.warn(`[EMAIL STUB — NOT SENT] To: ${to} | Subject: ${subject}`);
      return;
    }

    if (this.mode === 'sendgrid' && sgMail) {
      const msg = {
        to, from: this.from, replyTo: extra.replyTo || this.replyTo, subject, html,
        ...(extra.attachments?.length && {
          attachments: extra.attachments.map((a) => ({
            filename: a.filename, content: a.content.toString('base64'), type: 'application/octet-stream', disposition: 'attachment',
          })),
        }),
      };
      const res = await sgMail.send(msg);
      this.logger.log(`[SendGrid] Sent to ${to} | Status: ${res?.[0]?.statusCode} | Subject: ${subject}`);
      return;
    }

    if (this.mode === 'smtp' && this.transporter) {
      const info = await this.transporter.sendMail({
        from: this.from, replyTo: extra.replyTo || this.replyTo, to, subject, html,
        ...(extra.attachments?.length && { attachments: extra.attachments }),
      });
      this.logger.log(`[SMTP] Sent to ${to} | MessageId: ${info.messageId} | Subject: ${subject}`);
      return;
    }

    throw new Error('Mail provider not available');
  }

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const resetUrl = `${this.frontendUrl}/reset-password?token=${token}`;
    await this.send(email, 'Redefinição de password — iComply', `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Redefinição de password</h2>
        <p>Recebemos um pedido de redefinição da sua password. Clique no botão abaixo para continuar:</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Redefinir password
          </a>
        </p>
        <p style="color: #666; font-size: 14px;">Este link é válido durante 1 hora.<br>Se não solicitou esta alteração, pode ignorar este email.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Compliance Operating System</p>
      </div>
    `);
  }

  /** An administrator asks the person to choose a new password: nobody else gets to know it. */
  async sendPasswordLink(email: string, token: string, data: { name: string; by: string; orgName: string; hours: number }): Promise<void> {
    const resetUrl = `${this.frontendUrl}/reset-password?token=${token}`;
    await this.send(email, 'Definir nova palavra-passe — iComply', `
      <div style="font-family: Montserrat, Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Definir nova palavra-passe</h2>
        <p>Olá ${escapeHtml(data.name)},</p>
        <p><b>${escapeHtml(data.by)}</b>, administrador de <b>${escapeHtml(data.orgName)}</b>, enviou-lhe este link para definir uma nova palavra-passe.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Definir palavra-passe
          </a>
        </p>
        <p style="color: #666; font-size: 14px;">O link é válido durante ${data.hours} horas e só funciona uma vez.<br>Enquanto não o usar, a palavra-passe atual continua a funcionar.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Compliance Operating System</p>
      </div>
    `);
  }

  /** Tells the person that an administrator changed how they sign in. */
  async sendCredentialsChanged(
    email: string,
    data: { name: string; by: string; orgName: string; what: 'password' | 'second-factor' },
  ): Promise<void> {
    const [title, text, next] = data.what === 'password'
      ? [
          'A sua palavra-passe foi alterada',
          'definiu uma nova palavra-passe para a sua conta',
          'Peça-lhe a nova palavra-passe ou use «Esqueceu a password?» no ecrã de entrada para escolher a sua.',
        ]
      : [
          'A autenticação de dois fatores foi desativada',
          'desativou a autenticação de dois fatores (2FA) da sua conta',
          'Passa a entrar só com a palavra-passe. Volte a ativar o 2FA em Definições → Segurança.',
        ];
    await this.send(email, `${title} — iComply`, `
      <div style="font-family: Montserrat, Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">${title}</h2>
        <p>Olá ${escapeHtml(data.name)},</p>
        <p><b>${escapeHtml(data.by)}</b>, administrador de <b>${escapeHtml(data.orgName)}</b>, ${text}. As sessões que tinha abertas foram terminadas.</p>
        <p>${next}</p>
        <p style="color: #666; font-size: 14px;">Se não pediu esta alteração, fale já com o administrador da sua organização ou com o suporte (support@icomply.pt).</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Compliance Operating System</p>
      </div>
    `);
  }

  async sendInvite(email: string, token: string, invitedBy: string, orgName: string): Promise<void> {
    const inviteUrl = `${this.frontendUrl}/accept-invite?token=${token}`;
    await this.send(email, `Convite para ${orgName} — iComply`, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Foi convidado para ${escapeHtml(orgName)}</h2>
        <p><strong>${escapeHtml(invitedBy)}</strong> convidou-o para a plataforma iComply.</p>
        <p>Clique no botão abaixo para criar a sua conta e começar:</p>
        <p style="margin: 24px 0;">
          <a href="${inviteUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Aceitar convite
          </a>
        </p>
        <p style="color: #666; font-size: 14px;">Este convite é válido durante 7 dias.<br>Se não esperava este email, pode ignorá-lo com segurança.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Compliance Operating System</p>
      </div>
    `);
  }

  /**
   * Support-desk email: a heading, a few labelled facts, an optional excerpt and a button.
   * Every value is HTML-escaped here — callers pass plain text (ticket text is user input).
   */
  async sendTicketEmail(to: string, subject: string, mail: {
    heading: string;
    facts: Array<[string, string]>;
    excerpt?: string;
    url: string;
    cta: string;
    footer?: string;
    /** A short note with its own link, under the main button (e.g. privacy information). */
    extra?: { text: string; url: string; label: string };
  }): Promise<void> {
    const esc = (s: string) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const rows = mail.facts.map(([k, v]) =>
      `<tr><td style="padding:4px 12px 4px 0;color:#666;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join('');
    const excerpt = mail.excerpt
      ? `<blockquote style="margin:16px 0;padding:8px 16px;border-left:3px solid #1a56db;color:#333;background:#f6f8fc">${esc(mail.excerpt).replace(/\n/g, '<br>')}</blockquote>`
      : '';
    const extra = mail.extra
      ? `<p style="font-size:13px;color:#444">${esc(mail.extra.text)}<br><a href="${esc(mail.extra.url)}">${esc(mail.extra.label)}</a></p>`
      : '';
    await this.send(to, subject, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">${esc(mail.heading)}</h2>
        <table style="font-size:14px;border-collapse:collapse">${rows}</table>
        ${excerpt}
        <p style="margin: 24px 0;">
          <a href="${esc(mail.url)}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">${esc(mail.cta)}</a>
        </p>
        ${extra}
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">${esc(mail.footer ?? 'iComply Support')}</p>
      </div>
    `);
  }

  /** Absolute link into the app, for emails sent from other services. */
  appLink(path: string): string {
    return `${this.frontendUrl}${path}`;
  }

  /** `title` is plain text. `message` is HTML: the caller escapes whatever a person typed. */
  async sendNotification(email: string, title: string, message: string): Promise<void> {
    await this.send(email, `${title} — iComply`, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">${escapeHtml(title)}</h2>
        <p>${message}</p>
        <p style="margin: 24px 0;">
          <a href="${this.frontendUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Ver na plataforma
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Governance Operating System</p>
      </div>
    `);
  }

  /**
   * Asks someone to sign a document. `url` is the person's own link (or the application, for those with an account).
   * Returns false when there is no mail provider, so that nobody reads "sent" about an email that did not leave.
   */
  async sendSignatureRequest(
    email: string,
    data: { name: string; organizationName: string; title: string; version: string; dueDate: Date | null; url: string; personal: boolean },
  ): Promise<boolean> {
    if (this.mode === 'stub') {
      this.logger.warn(`[EMAIL STUB — NOT SENT] signature request to: ${email}`);
      return false;
    }
    const due = data.dueDate ? `<p>Prazo: <b>${data.dueDate.toISOString().slice(0, 10)}</b></p>` : '';
    const how = data.personal
      ? 'A ligação é pessoal: não a reencaminhe. Não precisa de conta nem de palavra-passe.'
      : 'Entre na plataforma com a sua conta para ler e assinar.';
    await this.send(email, `Pedido de assinatura: ${data.title.slice(0, 120)} — ${data.organizationName.slice(0, 80)}`, `
      <div style="font-family: Montserrat, Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Pedido de assinatura</h2>
        <p>Olá ${escapeHtml(data.name)},</p>
        <p><b>${escapeHtml(data.organizationName)}</b> pede-lhe que leia e assine o documento
        <b>${escapeHtml(data.title)}</b> (versão ${escapeHtml(data.version)}).</p>
        ${due}
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(data.url)}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Ler e assinar
          </a>
        </p>
        <p style="color: #666; font-size: 13px;">${how}</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply, em nome de ${escapeHtml(data.organizationName)}</p>
      </div>
    `);
    return true;
  }

  /**
   * Asks someone for documents on behalf of a person of the organisation, who gets the answer (reply-to).
   * Returns false when there is no mail provider, so that nobody reads "sent" about an email that did not leave;
   * throws when the provider refuses it.
   */
  async sendAuditDocumentRequest(
    to: string,
    data: {
      language?: string; auditTitle: string; organizationName: string; requesterName: string; requesterEmail: string;
      documents: string; deadline: Date | null;
    },
  ): Promise<boolean> {
    if (this.mode === 'stub') {
      this.logger.warn(`[EMAIL STUB — NOT SENT] audit document request to: ${to} | Audit: ${data.auditTitle}`);
      return false;
    }
    const words = AUDIT_REQUEST_WORDS[data.language as keyof typeof AUDIT_REQUEST_WORDS] ?? AUDIT_REQUEST_WORDS.pt;
    const docs = escapeHtml(data.documents).replace(/\n/g, '<br>');
    const due = data.deadline ? `<p>${words.deadline}: <b>${data.deadline.toISOString().slice(0, 10)}</b></p>` : '';
    await this.send(to, `${words.subject}: ${data.auditTitle.slice(0, 120)}`, `
      <div style="font-family: Montserrat, Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">${words.subject}</h2>
        <p>${words.intro(escapeHtml(data.organizationName), escapeHtml(data.auditTitle))}</p>
        <blockquote style="margin:16px 0;padding:8px 16px;border-left:3px solid #1a56db;color:#333;background:#f6f8fc">${docs}</blockquote>
        ${due}
        <p style="color: #666; font-size: 13px;">${words.reply(escapeHtml(data.requesterName))}</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">${words.footer(escapeHtml(data.organizationName))}</p>
      </div>
    `, { replyTo: data.requesterEmail });
    return true;
  }

  async sendWeeklyDigest(email: string, firstName: string, orgName: string, stats: { overdueTasks: number; highRisks: number; openCapas: number; expiringEvidence: number }): Promise<void> {
    const items = [
      stats.overdueTasks     > 0 ? `<li>⏰ <b>${stats.overdueTasks}</b> tarefa(s) em atraso</li>`          : '',
      stats.highRisks        > 0 ? `<li>⚠️ <b>${stats.highRisks}</b> risco(s) alto/crítico</li>`           : '',
      stats.openCapas        > 0 ? `<li>🔧 <b>${stats.openCapas}</b> CAPA(s) em aberto</li>`               : '',
      stats.expiringEvidence > 0 ? `<li>📄 <b>${stats.expiringEvidence}</b> evidência(s) a expirar</li>`   : '',
    ].filter(Boolean).join('\n');

    await this.send(email, `[iComply] Resumo semanal de conformidade — ${orgName}`, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Resumo Semanal de Conformidade</h2>
        <p>Olá ${escapeHtml(firstName)},</p>
        <p>Aqui está o resumo semanal de conformidade para <strong>${escapeHtml(orgName)}</strong>:</p>
        <ul style="line-height: 2;">${items || '<li>Sem itens pendentes — boa conformidade! ✅</li>'}</ul>
        <p style="margin: 24px 0;">
          <a href="${this.frontendUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Ver na plataforma
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Governance Operating System · Digest semanal</p>
      </div>
    `);
  }

  /** To whoever filled in the public form, in the language they read it in. */
  async sendDsarConfirmation(email: string, subjectName: string | null, orgName: string, requestId: string, lang: Lang = 'pt'): Promise<void> {
    const text = DSAR_CONFIRMATION[lang];
    const name = subjectName ? escapeHtml(subjectName) : '';
    const org = escapeHtml(orgName);
    await this.send(email, text.subject(orgName), `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">${text.title}</h2>
        <p>${text.greeting(name)}</p>
        <p>${text.received(org)}</p>
        <div style="background: #f8fafc; border-left: 4px solid #1a56db; padding: 12px 16px; margin: 20px 0; border-radius: 4px;">
          <p style="margin: 0; font-size: 14px; color: #64748b;">${text.reference}</p>
          <p style="margin: 4px 0 0; font-weight: bold; font-family: monospace;">${requestId.substring(0, 8).toUpperCase()}</p>
        </div>
        <p>${text.deadline}</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">${text.automatic} iComply Governance Operating System.</p>
      </div>
    `);
  }

  /** The organisation's message to a data subject. Replies go to the person who sent it. */
  async sendDsarMessage(email: string, message: {
    subject: string;
    body: string;
    orgName: string;
    reference: string;
    replyTo?: string;
    attachments?: Array<{ filename: string; content: Buffer }>;
  }): Promise<void> {
    if (this.mode === 'stub') throw new Error('No mail provider configured');
    await this.send(email, `${message.subject} — ${message.orgName}`, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; font-size: 14px; line-height: 1.5;">
        <p style="white-space: pre-wrap;">${escapeHtml(message.body)}</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #666; font-size: 12px;">${escapeHtml(message.orgName)} · Pedido ${escapeHtml(message.reference)}</p>
      </div>
    `, { replyTo: message.replyTo, attachments: message.attachments });
  }

  /** False when no mail provider is configured, so nothing left. */
  async sendAuditorInvite(email: string, auditorName: string, orgName: string, url: string, expiresAt: Date): Promise<boolean> {
    await this.send(email, `Convite para Portal de Auditoria — ${orgName}`, `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Acesso ao Portal de Auditoria</h2>
        <p>Olá <strong>${escapeHtml(auditorName)}</strong>,</p>
        <p>A <strong>${escapeHtml(orgName)}</strong> partilhou consigo acesso ao portal de auditoria iComply.</p>
        <div style="background: #f0f9ff; border-left: 4px solid #1a56db; padding: 12px; margin: 20px 0;">
          <p style="margin:0; color:#1a56db; font-size:14px;">Acesso válido até: <strong>${expiresAt.toLocaleDateString('pt-PT')}</strong></p>
        </div>
        <p style="margin: 24px 0;"><a href="${url}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">Aceder ao Portal</a></p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Governance Operating System</p>
      </div>
    `);
    return this.mode !== 'stub';
  }

  /** An email composed by the module that sends it (which escapes what people typed), with an optional file. */
  async sendDocument(email: string, subject: string, html: string, attachment?: { filename: string; content: Buffer }): Promise<void> {
    await this.send(email, subject, html, attachment ? { attachments: [attachment] } : {});
  }

  async sendVendorQuestionnaire(email: string, vendorName: string, url: string, expiresAt?: Date, requestedBy?: string): Promise<void> {
    const expiry = expiresAt ? expiresAt.toLocaleDateString('pt-PT') : '30 dias';
    await this.send(email, 'Questionário de Segurança — iComply', `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Questionário de Avaliação de Segurança</h2>
        <p>${requestedBy ? `<strong>${requestedBy.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</strong> enviou-lhe` : 'Foi-lhe enviado'} um questionário de segurança e conformidade.</p>
        <p>Por favor, preencha o questionário antes de <strong>${expiry}</strong>.</p>
        <p style="margin: 24px 0;"><a href="${url}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">Preencher Questionário</a></p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Governance Operating System</p>
      </div>
    `);
  }

  async sendWelcome(email: string, firstName: string): Promise<void> {
    await this.send(email, 'Bem-vindo ao iComply!', `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a56db;">Bem-vindo, ${escapeHtml(firstName)}!</h2>
        <p>A sua conta iComply está activa. Pode agora iniciar sessão e começar a gerir a conformidade da sua organização.</p>
        <p style="margin: 24px 0;">
          <a href="${this.frontendUrl}" style="background: #1a56db; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: bold;">
            Entrar na plataforma
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
        <p style="color: #999; font-size: 12px;">iComply Compliance Operating System</p>
      </div>
    `);
  }
}
