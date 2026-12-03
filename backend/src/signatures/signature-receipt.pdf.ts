import * as fs from 'fs';
import * as path from 'path';
export interface ReceiptData {
  organizationName: string;
  title: string;
  version: string;
  statement: string;
  documentText: string;
  attachments: { fileName: string; sha256: string }[];
  documentSha256: string;
  controlCodes: string[];
  signerName: string;
  signerEmail: string;
  signerRole: string;
  method: string;
  signedAt: Date;
  ip: string | null;
  userAgent: string | null;
  sequence: number;
  previousHash: string | null;
  hash: string;
  chainOk: boolean;
}

const FONT_DIR = path.join(process.cwd(), 'assets', 'fonts');
const BLUE = '#1E3A8A';
const GREY = '#6B7280';

const when = (d: Date) =>
  `${new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'long', timeStyle: 'medium' }).format(d)} (hora de Lisboa) · ${d.toISOString()}`;

export const METHOD_LABEL: Record<string, string> = {
  ACCOUNT: 'Sessão iniciada na plataforma com a conta pessoal',
  LINK: 'Ligação pessoal enviada para o email indicado',
};

/** One signature, with the frozen document it refers to. */
export async function receiptPdf(data: ReceiptData): Promise<Buffer> {
  const pdfkit = await import('pdfkit');
  const PDFDocument = (pdfkit as any).default ?? pdfkit;
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Comprovativo de assinatura · ${data.title}` } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // Montserrat when the font files are in the image; the PDF is still produced without them
  const regular = path.join(FONT_DIR, 'Montserrat-Regular.ttf');
  const bold = path.join(FONT_DIR, 'Montserrat-Bold.ttf');
  const own = fs.existsSync(regular) && fs.existsSync(bold);
  const R = own ? 'regular' : 'Helvetica';
  const B = own ? 'bold' : 'Helvetica-Bold';
  if (own) {
    doc.registerFont('regular', regular);
    doc.registerFont('bold', bold);
  }

  const heading = (text: string) => {
    doc.moveDown(0.9).font(B).fontSize(11).fillColor(BLUE).text(text);
    doc.moveDown(0.3);
  };
  const field = (label: string, value: string) => {
    doc.font(B).fontSize(8).fillColor(GREY).text(label.toUpperCase());
    doc.font(R).fontSize(9.5).fillColor('#111827').text(value || '—');
    doc.moveDown(0.35);
  };

  doc.font(B).fontSize(17).fillColor(BLUE).text('Comprovativo de assinatura');
  doc.font(R).fontSize(9).fillColor(GREY).text(data.organizationName);

  heading('Documento');
  field('Título', data.title);
  field('Versão', data.version);
  if (data.controlCodes.length) field('Controlos ISO/IEC 42001', data.controlCodes.join(', '));
  field('Impressão digital do documento (SHA-256)', data.documentSha256);

  heading('Declaração');
  doc.font(R).fontSize(10).fillColor('#111827').text(data.statement);

  heading('Quem assinou');
  field('Nome', data.signerName);
  field('Função', data.signerRole);
  field('Email', data.signerEmail);
  field('Como foi identificado', METHOD_LABEL[data.method] ?? data.method);
  field('Data e hora', when(data.signedAt));
  field('Endereço IP', data.ip ?? '');
  field('Navegador', data.userAgent ?? '');

  heading('Registo');
  field('Número na cadeia deste pedido', String(data.sequence));
  field('Impressão digital anterior', data.previousHash ?? 'primeiro registo');
  field('Impressão digital deste registo', data.hash);
  field('Verificação da cadeia na data de emissão', data.chainOk ? 'Sem alterações detetadas' : 'ALTERAÇÃO DETETADA: contacte o suporte');
  doc.font(R).fontSize(8).fillColor(GREY).text(
    'Assinatura eletrónica simples (não qualificada), registada pela plataforma iComply. ' +
    'Guarde este comprovativo: as impressões digitais permitem confirmar mais tarde que o registo e o documento não mudaram.',
  );

  doc.addPage();
  doc.font(B).fontSize(13).fillColor(BLUE).text(`${data.title} · versão ${data.version}`);
  doc.moveDown(0.5);
  doc.font(R).fontSize(9.5).fillColor('#111827').text(data.documentText.replace(/\r\n?/g, '\n'));
  if (data.attachments.length) {
    heading('Anexos (cópias guardadas com o pedido)');
    for (const a of data.attachments) {
      // the file name stays as it was written (a field label would be upper-cased)
      doc.font(B).fontSize(9.5).fillColor('#111827').text(a.fileName);
      doc.font(R).fontSize(8).fillColor(GREY).text(`SHA-256 ${a.sha256}`);
      doc.moveDown(0.35);
    }
  }

  doc.end();
  return done;
}
