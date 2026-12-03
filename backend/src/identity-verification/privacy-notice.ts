/**
 * Privacy information for the person who is asked to verify their identity (GDPR art. 13/14). The customer organisation
 * is the controller; iComply is its processor and Didit the sub-processor.
 *
 * Off unless KYC_PRIVACY_NOTICE says otherwise, so a promoted build never shows unreviewed legal text by accident:
 *   draft    → shown with a "provisional, under legal review" banner (development)
 *   approved → shown without the banner (only after the text below has been reviewed and updated)
 *
 * The organisation's name, the reason for the request and the matching legal basis are filled in from the verification
 * itself. The text describes the Didit flow, so it is only attached to Didit verifications.
 */
export type NoticeMode = 'off' | 'draft' | 'approved';

export const NOTICE_PATH = '/verificacao/privacidade';
export const NOTICE_PROVIDER_ID = 'DIDIT';

export const noticeMode = (value: string | undefined = process.env.KYC_PRIVACY_NOTICE): NoticeMode =>
  value === 'draft' || value === 'approved' ? value : 'off';

/** Why the person is being verified. It decides the legal basis (art. 6) and how long iComply keeps the record. */
export const PURPOSES = ['AML', 'CONTRACT', 'STANDARD', 'LEGAL', 'LEGITIMATE'] as const;
export type Purpose = (typeof PURPOSES)[number];
/** These say nothing without naming the standard, law or interest in question. */
export const PURPOSES_NEEDING_REFERENCE: Purpose[] = ['STANDARD', 'LEGAL', 'LEGITIMATE'];

export interface NoticeContext {
  organisation?: string | null;
  purpose?: string | null;
  reference?: string | null;
  /** 'sanctions' = the person was only searched in lists: no link, no document, no biometrics (art. 14). */
  feature?: string | null;
}

type Lang = 'pt' | 'en';

export function legalBasis(lang: Lang, purpose?: string | null, reference?: string | null): string | null {
  const ref = (reference ?? '').trim().replace(/\.+$/, '');
  const colon = ref ? `: ${ref}` : '';
  const pt = lang === 'pt';
  switch (purpose) {
    case 'AML':
      return pt
        ? 'Cumprimento de uma obrigação legal de identificação para prevenir o branqueamento de capitais e o financiamento do terrorismo: Lei n.º 83/2017 (artigo 6.º, n.º 1, alínea c), do RGPD).'
        : 'Compliance with a legal duty to identify you in order to prevent money laundering and terrorist financing: Portuguese Law 83/2017 (GDPR article 6(1)(c)).';
    case 'CONTRACT':
      return pt
        ? `Celebração ou execução de um contrato em que é parte${colon} (artigo 6.º, n.º 1, alínea b), do RGPD).`
        : `Entering into or performing a contract you are a party to${colon} (GDPR article 6(1)(b)).`;
    case 'STANDARD':
      // a voluntary standard (ISO and the like) is never a legal obligation
      return pt
        ? `Interesse legítimo da organização em confirmar identidades no âmbito do seu sistema de gestão${colon} (artigo 6.º, n.º 1, alínea f), do RGPD).`
        : `The organisation’s legitimate interest in confirming identities as part of its management system${colon} (GDPR article 6(1)(f)).`;
    case 'LEGAL':
      return pt
        ? `Cumprimento de uma obrigação legal da organização${colon} (artigo 6.º, n.º 1, alínea c), do RGPD).`
        : `Compliance with a legal obligation of the organisation${colon} (GDPR article 6(1)(c)).`;
    case 'LEGITIMATE':
      return pt
        ? `Interesse legítimo da organização${colon} (artigo 6.º, n.º 1, alínea f), do RGPD).`
        : `The organisation’s legitimate interest${colon} (GDPR article 6(1)(f)).`;
    default:
      return null;
  }
}

export interface NoticeSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

export interface NoticeText {
  title: string;
  draftBanner: string;
  intro: string;
  sections: NoticeSection[];
}

const DIDIT_LINKS = [
  'https://didit.me/terms/verification-privacy-notice',
  'https://didit.me/terms/identity-verification',
];

function portuguese(ctx: NoticeContext): NoticeText {
  const screening = ctx.feature === 'sanctions';
  const org = ctx.organisation?.trim() || null;
  const them = org ?? 'a organização que lhe fez o pedido';
  const basis = legalBasis('pt', ctx.purpose, ctx.reference);

  const basisText = basis
    ? `Fundamento: ${basis}`
    : 'A organização que fez o pedido define o fundamento do tratamento. Pergunte-lhe qual é.';
  const retention = ctx.purpose === 'AML'
    ? 'Na aplicação iComply.pt (registo e resultado): 7 anos após a identificação ou, numa relação de negócio, após o seu termo (Lei n.º 83/2017, artigo 51.º).'
    : 'Na aplicação iComply.pt (registo e resultado): 1 ano após a última utilização dos dados, salvo se a lei obrigar a conservá-los por mais tempo.';

  return {
    title: screening ? 'Consulta do seu nome em listas: informação sobre os seus dados' : 'Verificação de identidade: informação sobre os seus dados',
    draftBanner: 'Versão provisória, em revisão jurídica.',
    intro: screening
      ? `${org ?? 'Uma organização'} consultou o seu nome em listas de sanções e de pessoas politicamente expostas. Não tem de fazer nada; esta é a informação sobre o tratamento dos seus dados.`
      : `${org ?? 'Uma organização'} pede-lhe que confirme a sua identidade. Vai fotografar o seu documento de identificação e o seu rosto, pelo que são tratados dados biométricos. Leia esta informação antes de começar.`,
    sections: [
      {
        heading: 'Quem trata os seus dados',
        items: [
          `Responsável pelo tratamento: ${org ? `${org}, a organização que fez o pedido` : 'a organização que lhe fez o pedido'}. É ela que decide porque o faz e o que faz com o resultado.`,
          'Subcontratante: iComply.pt, unidade de negócio da Contemporary Constellation, Lda (NIPC 516 756 583), Rua Mouzinho da Silveira, 32, 1250-167 Lisboa, dpo@icomply.pt.',
          'Subcontratante ulterior: Didit, que faz a verificação. A Didit declara que atua também como responsável autónomo para fins limitados: segurança, prevenção de abusos, cumprimento de obrigações legais, registos de auditoria e defesa em processos.',
        ],
      },
      screening
        ? {
            heading: 'Que dados são tratados e de onde vêm',
            items: [
              'O nome e, se indicados, o país e a data de nascimento.',
              `A origem destes dados é ${them}.`,
              'O resultado da consulta: sem correspondência, correspondência a rever ou confirmada.',
            ],
          }
        : {
            heading: 'Que dados são tratados',
            items: [
              'Os indicados por quem pede: nome, país e, se for o caso, endereço de email.',
              'Do documento de identificação: as imagens e os dados que dele constam.',
              'Biométricos: fotografia ou vídeo do rosto e medidas faciais, para confirmar que é a pessoa do documento e que está presente.',
              'Técnicos: endereço IP, dispositivo, navegador, data e hora e localização aproximada obtida da rede.',
              'O resultado da verificação e os respetivos códigos de aviso.',
            ],
            paragraphs: [
              'A verificação pode incluir a consulta do seu nome em listas de sanções e de pessoas politicamente expostas.',
              'A aplicação iComply.pt não copia as imagens do documento, as imagens do rosto nem os dados biométricos: guarda o nome, o país, o estado da verificação, os códigos de aviso, a referência na Didit e a decisão tomada. As imagens e os dados biométricos ficam na Didit, na conta da iComply.pt.',
            ],
          },
      {
        heading: 'Para quê e com que fundamento',
        paragraphs: screening
          ? [`Para verificar se há restrições legais ou riscos associados ao seu nome, a pedido da organização. ${basisText}`]
          : [
              `Para confirmar a sua identidade a pedido da organização. ${basisText}`,
              `Os dados biométricos só são tratados com o seu consentimento explícito (artigo 9.º, n.º 2, alínea a), do RGPD), pedido no ecrã de consentimento antes de começar. Pode recusar ou retirar o consentimento; nesse caso, contacte ${them} para saber que alternativas existem.`,
            ],
      },
      {
        heading: 'Decisões automáticas',
        paragraphs: [
          screening
            ? 'A consulta é automática. Uma correspondência deve ser confirmada por uma pessoa. Pode pedir à organização que uma pessoa reveja o resultado, apresentar o seu ponto de vista e contestar a decisão.'
            : 'A Didit analisa automaticamente a autenticidade do documento, a presença da pessoa, a correspondência do rosto e sinais de fraude. O resultado pode ser aprovado, recusado ou ficar para uma pessoa rever. Pode pedir à organização que uma pessoa reveja uma recusa automática, apresentar o seu ponto de vista e contestar a decisão.',
        ],
      },
      {
        heading: 'Quem recebe os dados e onde estão',
        items: [
          `${org ?? 'A organização que fez o pedido'} recebe o resultado.`,
          screening
            ? 'A iComply.pt e o seu subcontratante Didit (a conta da iComply.pt está configurada com os dados na União Europeia).'
            : 'A iComply.pt e os seus subcontratantes: Didit (a conta da iComply.pt está configurada com os dados na União Europeia) e Twilio SendGrid, para o envio do email (Estados Unidos).',
          'A Didit informa que os dados podem ser tratados noutros países, com decisão de adequação, cláusulas contratuais-tipo ou outro mecanismo previsto na lei.',
          'Os dados de verificação não são usados para melhorar os modelos da Didit: a iComply.pt desativou essa opção.',
        ],
      },
      {
        heading: 'Durante quanto tempo',
        items: [screening ? 'Na Didit: 1 ano.' : 'Na Didit, onde ficam as imagens e os dados biométricos: 1 ano.', retention],
      },
      {
        heading: 'Os seus direitos',
        paragraphs: [
          `Pode pedir acesso, retificação, apagamento, limitação, oposição e portabilidade${screening ? '' : ', e retirar o consentimento a qualquer momento, sem afetar o que foi feito antes'}. Dirija o pedido a ${them}; a iComply.pt ajuda-a a responder (dpo@icomply.pt). Para os fins em que a Didit é responsável autónomo: privacy@didit.me ou dpo@didit.me.`,
          'Pode reclamar para a Comissão Nacional de Proteção de Dados (www.cnpd.pt) ou para a autoridade do seu país. A autoridade principal da Didit é a espanhola (AEPD).',
        ],
      },
      ...(screening ? [] : [{
        heading: 'Se não quiser verificar a identidade por este meio',
        paragraphs: [`Contacte ${them} para saber que alternativas existem.`],
      }]),
    ],
  };
}

function english(ctx: NoticeContext): NoticeText {
  const screening = ctx.feature === 'sanctions';
  const org = ctx.organisation?.trim() || null;
  const them = org ?? 'the organisation that sent you the request';
  const basis = legalBasis('en', ctx.purpose, ctx.reference);

  const basisText = basis
    ? `Legal basis: ${basis}`
    : 'The organisation that made the request defines the legal basis. Ask it which one applies.';
  const retention = ctx.purpose === 'AML'
    ? 'In the iComply.pt application (record and result): 7 years after identification or, in a business relationship, after it ends (Portuguese Law 83/2017, article 51).'
    : 'In the iComply.pt application (record and result): 1 year after the data was last used, unless the law requires it to be kept longer.';

  return {
    title: screening ? 'Screening of your name against lists: information about your data' : 'Identity verification: information about your data',
    draftBanner: 'Provisional version, under legal review.',
    intro: screening
      ? `${org ?? 'An organisation'} searched your name in sanctions and politically exposed persons lists. You do not need to do anything; this explains how your data is processed.`
      : `${org ?? 'An organisation'} asks you to confirm your identity. You will photograph your identity document and your face, so biometric data is processed. Please read this before you start.`,
    sections: [
      {
        heading: 'Who processes your data',
        items: [
          `Controller: ${org ? `${org}, the organisation that made the request` : 'the organisation that sent you the request'}. It decides why it does so and what it does with the result.`,
          'Processor: iComply.pt, a business unit of Contemporary Constellation, Lda (company number 516 756 583), Rua Mouzinho da Silveira, 32, 1250-167 Lisbon, Portugal, dpo@icomply.pt.',
          'Sub-processor: Didit, which performs the verification. Didit states that it also acts as an independent controller for limited purposes: security, abuse prevention, legal compliance, audit records and legal claims.',
        ],
      },
      screening
        ? {
            heading: 'What data is processed and where it comes from',
            items: [
              'Your name and, if given, country and date of birth.',
              `The data comes from ${them}.`,
              'The result of the search: no match, a match to review or a confirmed match.',
            ],
          }
        : {
            heading: 'What data is processed',
            items: [
              'Provided by whoever asks: name, country and, where applicable, email address.',
              'From the identity document: its images and the data shown on it.',
              'Biometric: photo or video of your face and facial measurements, to confirm that you are the person in the document and that you are present.',
              'Technical: IP address, device, browser, date and time, and approximate location derived from the network.',
              'The result of the verification and its warning codes.',
            ],
            paragraphs: [
              'The verification may include checking your name against sanctions and politically exposed persons lists.',
              'The iComply.pt application does not copy the document images, the face images or the biometric data: it keeps the name, country, verification status, warning codes, the Didit reference and the decision taken. Images and biometric data stay with Didit, in the iComply.pt account.',
            ],
          },
      {
        heading: 'Purpose and legal basis',
        paragraphs: screening
          ? [`To check for legal restrictions or risks linked to your name, at the organisation’s request. ${basisText}`]
          : [
              `To confirm your identity at the organisation’s request. ${basisText}`,
              `Biometric data is processed only with your explicit consent (GDPR article 9(2)(a)), asked on the consent screen before you start. You may refuse or withdraw consent; in that case contact ${them} to find out which alternatives exist.`,
            ],
      },
      {
        heading: 'Automated decisions',
        paragraphs: [
          screening
            ? 'The search is automatic. A match should be confirmed by a person. You may ask the organisation for a person to review the result, give your point of view and contest the decision.'
            : 'Didit automatically checks document authenticity, liveness, face match and fraud signals. The result may be approved, declined or left for a person to review. You may ask the organisation for a person to review an automated refusal, give your point of view and contest the decision.',
        ],
      },
      {
        heading: 'Who receives the data and where it is',
        items: [
          `${org ?? 'The organisation that made the request'} receives the result.`,
          screening
            ? 'iComply.pt and its sub-processor Didit (the iComply.pt account is set to keep data in the European Union).'
            : 'iComply.pt and its sub-processors: Didit (the iComply.pt account is set to keep data in the European Union) and Twilio SendGrid, to send the email (United States).',
          'Didit states that data may be processed in other countries under an adequacy decision, standard contractual clauses or another lawful mechanism.',
          'Verification data is not used to improve Didit’s models: iComply.pt has switched that option off.',
        ],
      },
      {
        heading: 'For how long',
        items: [screening ? 'With Didit: 1 year.' : 'With Didit, where images and biometric data are kept: 1 year.', retention],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          `You may request access, rectification, erasure, restriction, objection and portability${screening ? '' : ', and withdraw consent at any time without affecting what was done before'}. Send the request to ${them}; iComply.pt helps it respond (dpo@icomply.pt). For the purposes where Didit is an independent controller: privacy@didit.me or dpo@didit.me.`,
          'You may complain to the Portuguese data protection authority (www.cnpd.pt) or to the authority of your country. Didit’s lead authority is the Spanish one (AEPD).',
        ],
      },
      ...(screening ? [] : [{
        heading: 'If you do not want to verify your identity this way',
        paragraphs: [`Contact ${them} to find out which alternatives exist.`],
      }]),
    ],
  };
}

/** What the public page shows; null while the notice is switched off. Without a context the text stays generic. */
export function publicNotice(mode: NoticeMode = noticeMode(), ctx: NoticeContext = {}) {
  if (mode === 'off') return null;
  return { draft: mode === 'draft', providerLinks: DIDIT_LINKS, pt: portuguese(ctx), en: english(ctx) };
}
