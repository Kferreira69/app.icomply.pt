/**
 * Privacy information for the person who is asked to verify their identity (GDPR art. 13/14). The customer organisation
 * is the controller; iComply is its processor and Didit the sub-processor.
 *
 * Off unless KYC_PRIVACY_NOTICE says otherwise, so a promoted build never shows unreviewed legal text by accident:
 *   draft    → shown with a "provisional, under legal review" banner (development)
 *   approved → shown without the banner (only after the text below has been reviewed and updated)
 *
 * The text describes the Didit flow, so it is only attached to Didit verifications.
 */
export type NoticeMode = 'off' | 'draft' | 'approved';

export const NOTICE_PATH = '/verificacao/privacidade';
export const NOTICE_PROVIDER_ID = 'DIDIT';

export const noticeMode = (value: string | undefined = process.env.KYC_PRIVACY_NOTICE): NoticeMode =>
  value === 'draft' || value === 'approved' ? value : 'off';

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

const PT: NoticeText = {
  title: 'Verificação de identidade: informação sobre os seus dados',
  draftBanner:
    'Versão provisória, em revisão jurídica. Os prazos de conservação, o fundamento legal e as verificações adicionais do fornecedor estão em confirmação.',
  intro:
    'Uma organização pediu-lhe que confirme a sua identidade. Vai fotografar o seu documento de identificação e o seu rosto, pelo que são tratados dados biométricos. Leia esta informação antes de começar.',
  sections: [
    {
      heading: 'Quem trata os seus dados',
      items: [
        'Responsável pelo tratamento: a organização que lhe fez o pedido. É ela que decide porque o faz e o que faz com o resultado.',
        'Subcontratante: iComply, unidade de negócio da Contemporary Constellation, Lda (NIPC 516 756 583), Rua Mouzinho da Silveira, 32, 1250-167 Lisboa, dpo@icomply.pt.',
        'Subcontratante ulterior: Didit, que faz a verificação. A Didit declara que atua também como responsável autónomo para fins limitados: segurança, prevenção de abusos, cumprimento de obrigações legais, registos de auditoria e defesa em processos.',
      ],
    },
    {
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
        'A aplicação iComply não copia as imagens do documento, as imagens do rosto nem os dados biométricos: guarda o nome, o país, o estado da verificação, os códigos de aviso, a referência na Didit e a decisão tomada. As imagens e os dados biométricos ficam na Didit, na conta da iComply.',
      ],
    },
    {
      heading: 'Para quê e com que fundamento',
      paragraphs: [
        'Para confirmar a sua identidade a pedido da organização. É essa organização que define o fundamento do tratamento, incluindo o necessário para os dados biométricos (artigo 9.º do RGPD). Pergunte-lhe qual é.',
      ],
    },
    {
      heading: 'Decisões automáticas',
      paragraphs: [
        'A Didit analisa automaticamente a autenticidade do documento, a presença da pessoa, a correspondência do rosto e sinais de fraude. O resultado pode ser aprovado, recusado ou ficar para uma pessoa rever. Pode pedir à organização que uma pessoa reveja uma recusa automática, apresentar o seu ponto de vista e contestar a decisão.',
      ],
    },
    {
      heading: 'Quem recebe os dados e onde estão',
      items: [
        'A organização que fez o pedido recebe o resultado.',
        'A iComply e os seus subcontratantes: Didit (a conta da iComply está configurada com os dados na União Europeia) e Twilio SendGrid, para o envio do email (Estados Unidos).',
        'A Didit informa que os dados podem ser tratados noutros países, com decisão de adequação, cláusulas contratuais-tipo ou outro mecanismo previsto na lei.',
      ],
    },
    {
      heading: 'Durante quanto tempo',
      paragraphs: ['Os prazos de conservação estão em confirmação. Pode pedi-los à organização ou para dpo@icomply.pt.'],
    },
    {
      heading: 'Os seus direitos',
      paragraphs: [
        'Pode pedir acesso, retificação, apagamento, limitação, oposição e portabilidade, e retirar o consentimento a qualquer momento, sem afetar o que foi feito antes. Dirija o pedido à organização que lhe pediu a verificação; a iComply ajuda-a a responder (dpo@icomply.pt). Para os fins em que a Didit é responsável autónomo: privacy@didit.me ou dpo@didit.me.',
        'Pode reclamar para a Comissão Nacional de Proteção de Dados (www.cnpd.pt) ou para a autoridade do seu país. A autoridade principal da Didit é a espanhola (AEPD).',
      ],
    },
    {
      heading: 'Se não quiser verificar a identidade por este meio',
      paragraphs: ['Contacte a organização que lhe fez o pedido para saber que alternativas existem.'],
    },
  ],
};

const EN: NoticeText = {
  title: 'Identity verification: information about your data',
  draftBanner:
    'Provisional version, under legal review. Retention periods, the legal basis and the additional checks run by the provider are still being confirmed.',
  intro:
    'An organisation has asked you to confirm your identity. You will photograph your identity document and your face, so biometric data is processed. Please read this before you start.',
  sections: [
    {
      heading: 'Who processes your data',
      items: [
        'Controller: the organisation that sent you the request. It decides why it does so and what it does with the result.',
        'Processor: iComply, a business unit of Contemporary Constellation, Lda (company number 516 756 583), Rua Mouzinho da Silveira, 32, 1250-167 Lisbon, Portugal, dpo@icomply.pt.',
        'Sub-processor: Didit, which performs the verification. Didit states that it also acts as an independent controller for limited purposes: security, abuse prevention, legal compliance, audit records and legal claims.',
      ],
    },
    {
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
        'The iComply application does not copy the document images, the face images or the biometric data: it keeps the name, country, verification status, warning codes, the Didit reference and the decision taken. Images and biometric data stay with Didit, in the iComply account.',
      ],
    },
    {
      heading: 'Purpose and legal basis',
      paragraphs: [
        'To confirm your identity at the organisation’s request. That organisation defines the legal basis, including the one required for biometric data (GDPR article 9). Ask it which one applies.',
      ],
    },
    {
      heading: 'Automated decisions',
      paragraphs: [
        'Didit automatically checks document authenticity, liveness, face match and fraud signals. The result may be approved, declined or left for a person to review. You may ask the organisation for a person to review an automated refusal, give your point of view and contest the decision.',
      ],
    },
    {
      heading: 'Who receives the data and where it is',
      items: [
        'The organisation that made the request receives the result.',
        'iComply and its sub-processors: Didit (the iComply account is set to keep data in the European Union) and Twilio SendGrid, to send the email (United States).',
        'Didit states that data may be processed in other countries under an adequacy decision, standard contractual clauses or another lawful mechanism.',
      ],
    },
    {
      heading: 'For how long',
      paragraphs: ['Retention periods are being confirmed. You may ask the organisation or write to dpo@icomply.pt.'],
    },
    {
      heading: 'Your rights',
      paragraphs: [
        'You may request access, rectification, erasure, restriction, objection and portability, and withdraw consent at any time without affecting what was done before. Send the request to the organisation that asked for the verification; iComply helps it respond (dpo@icomply.pt). For the purposes where Didit is an independent controller: privacy@didit.me or dpo@didit.me.',
        'You may complain to the Portuguese data protection authority (www.cnpd.pt) or to the authority of your country. Didit’s lead authority is the Spanish one (AEPD).',
      ],
    },
    {
      heading: 'If you do not want to verify your identity this way',
      paragraphs: ['Contact the organisation that sent the request to find out which alternatives exist.'],
    },
  ],
};

/** What the public page shows; null while the notice is switched off. */
export function publicNotice(mode: NoticeMode = noticeMode()) {
  if (mode === 'off') return null;
  return { draft: mode === 'draft', providerLinks: DIDIT_LINKS, pt: PT, en: EN };
}
