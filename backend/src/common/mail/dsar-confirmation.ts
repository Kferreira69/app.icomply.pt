import type { Lang } from '../i18n/language';

interface Texts {
  subject: (org: string) => string;
  title: string;
  /** `name` comes escaped, and empty when the person did not give one. */
  greeting: (name: string) => string;
  /** `org` comes escaped. */
  received: (org: string) => string;
  reference: string;
  deadline: string;
  automatic: string;
}

/** The confirmation of a request made on the public data protection form, in each language of the form. */
export const DSAR_CONFIRMATION: Record<Lang, Texts> = {
  pt: {
    subject: (org) => `Confirmação do seu pedido RGPD — ${org}`,
    title: 'Pedido RGPD registado',
    greeting: (name) => `Caro/a ${name || 'Titular'},`,
    received: (org) => `Confirmamos a receção do seu pedido de exercício de direitos ao abrigo do RGPD submetido à <strong>${org}</strong>.`,
    reference: 'Referência do pedido',
    deadline: 'Nos termos do artigo 12.º do RGPD, a organização tem <strong>30 dias</strong> para responder ao seu pedido.',
    automatic: 'Este email foi gerado automaticamente.',
  },
  en: {
    subject: (org) => `Confirmation of your GDPR request — ${org}`,
    title: 'GDPR request recorded',
    greeting: (name) => (name ? `Dear ${name},` : 'Hello,'),
    received: (org) => `We confirm that we received the request to exercise your rights under the GDPR that you submitted to <strong>${org}</strong>.`,
    reference: 'Request reference',
    deadline: 'Under Article 12 of the GDPR, the organisation has <strong>30 days</strong> to reply to your request.',
    automatic: 'This email was generated automatically.',
  },
  es: {
    subject: (org) => `Confirmación de su solicitud RGPD — ${org}`,
    title: 'Solicitud RGPD registrada',
    greeting: (name) => (name ? `Hola, ${name}:` : 'Hola:'),
    received: (org) => `Confirmamos que hemos recibido la solicitud de ejercicio de derechos conforme al RGPD que ha presentado a <strong>${org}</strong>.`,
    reference: 'Referencia de la solicitud',
    deadline: 'Conforme al artículo 12 del RGPD, la organización tiene <strong>30 días</strong> para responder a su solicitud.',
    automatic: 'Este correo se ha generado automáticamente.',
  },
  fr: {
    subject: (org) => `Confirmation de votre demande RGPD — ${org}`,
    title: 'Demande RGPD enregistrée',
    greeting: (name) => (name ? `Bonjour ${name},` : 'Bonjour,'),
    received: (org) => `Nous confirmons avoir reçu la demande d’exercice de vos droits au titre du RGPD que vous avez adressée à <strong>${org}</strong>.`,
    reference: 'Référence de la demande',
    deadline: 'Conformément à l’article 12 du RGPD, l’organisation dispose de <strong>30 jours</strong> pour répondre à votre demande.',
    automatic: 'Cet e-mail a été généré automatiquement.',
  },
};
