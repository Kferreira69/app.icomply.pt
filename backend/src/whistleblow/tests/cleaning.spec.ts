// What is attached to a report loses what it says about who made it.
import { BadRequestException } from '@nestjs/common';
import JSZip = require('jszip');
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { inflateSync } from 'zlib';
import { cleanFile } from '../file-cleaning';

const WHO = 'Maria Segredo';

const zip = async (parts: Record<string, string | Buffer>) => {
  const file = new JSZip();
  for (const [path, content] of Object.entries(parts)) file.file(path, content, { createFolders: false });
  return file.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

/** Every part of a cleaned document, as one text. */
const read = async (data: Buffer) => {
  const file = await JSZip.loadAsync(data);
  const parts: Record<string, string> = {};
  for (const entry of Object.values(file.files)) parts[entry.name] = await entry.async('string');
  return { parts, all: Object.values(parts).join('\n'), names: Object.keys(parts) };
};

const jpegWithExif = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x13]),
  Buffer.from(`Exif\0\0${WHO.slice(0, 11)}`, 'latin1'),
  Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]),
]);

describe('a Word document', () => {
  it('loses its properties, the authors of comments and changes, paths and the data of its pictures', async () => {
    const docx = await zip({
      '[Content_Types].xml': '<Types/>',
      '_rels/.rels': '<Relationships><Relationship Id="t" Target="docProps/thumbnail.jpeg"/><Relationship Id="d" Target="word/document.xml"/></Relationships>',
      'docProps/core.xml': `<cp:coreProperties><dc:creator>${WHO}</dc:creator><cp:lastModifiedBy>${WHO}</cp:lastModifiedBy></cp:coreProperties>`,
      'docProps/app.xml': '<Properties><Company>Empresa Secreta</Company></Properties>',
      'docProps/custom.xml': `<Properties><property name="Owner">${WHO}</property></Properties>`,
      'docProps/thumbnail.jpeg': jpegWithExif,
      'word/document.xml': `<w:document><w:ins w:id="1" w:author="${WHO}" w:date="2026-01-02T03:04:05Z"><w:r w:rsidR="00AB12CD"><w:t>O texto fica.</w:t></w:r></w:ins></w:document>`,
      'word/comments.xml': `<w:comments><w:comment w:id="0" w:author="${WHO}" w:initials="MS"><w:t>nota</w:t></w:comment></w:comments>`,
      'word/people.xml': `<w15:people><w15:person w15:author="${WHO}"/></w15:people>`,
      'word/settings.xml': '<w:settings><w:rsids><w:rsidRoot w:val="1"/></w:rsids></w:settings>',
      'word/_rels/settings.xml.rels': '<Relationships><Relationship Id="rId1" Target="file:///C:\\Users\\msegredo\\modelo.dotx" TargetMode="External"/></Relationships>',
      'word/media/image1.png': jpegWithExif,
    });

    const { data, ext } = await cleanFile({ originalname: 'relato.docx', buffer: docx });
    const cleaned = await read(data);

    expect(ext).toBe('docx');
    expect(cleaned.all).not.toMatch(/Maria|Segredo|msegredo|Exif|2026-01-02|00AB12CD|rsidRoot/);
    expect(cleaned.all).not.toContain('w:initials="MS"');
    expect(cleaned.parts['word/document.xml']).toContain('O texto fica.');
    expect(cleaned.parts['word/comments.xml']).toContain('w:author="Anonimo"');
    expect(cleaned.names).not.toContain('docProps/thumbnail.jpeg');
    expect(cleaned.parts['_rels/.rels']).not.toContain('thumbnail');
  });
});

describe('an Excel file', () => {
  it('loses the authors, also the name Excel writes at the start of a note, and where the file was', async () => {
    const xlsx = await zip({
      'xl/workbook.xml': '<workbook><x15ac:absPath url="C:\\Users\\msegredo\\Desktop\\"/><fileSharing userName="msegredo"/></workbook>',
      'xl/comments1.xml': `<comments><authors><author>${WHO}</author></authors><commentList><comment><text><t>${WHO}: ver isto</t></text></comment></commentList></comments>`,
      'xl/persons/person.xml': `<personList><person displayName="${WHO}" userId="maria@empresa.pt" providerId="AD"/></personList>`,
    });

    const cleaned = await read((await cleanFile({ originalname: 'contas.xlsx', buffer: xlsx })).data);

    expect(cleaned.all).not.toMatch(/Maria|Segredo|msegredo|empresa\.pt/);
    expect(cleaned.all).toContain('ver isto');
  });
});

describe('an OpenDocument file', () => {
  it('loses its properties, authors, printer and thumbnail, and stays readable as such', async () => {
    const odt = await zip({
      mimetype: 'application/vnd.oasis.opendocument.text',
      'meta.xml': `<office:document-meta><meta:initial-creator>${WHO}</meta:initial-creator></office:document-meta>`,
      'content.xml': `<office:content><office:annotation><dc:creator>${WHO}</dc:creator><dc:date>2026-01-02T03:04:05</dc:date><text:p>Fica.</text:p></office:annotation></office:content>`,
      'settings.xml': '<s><config:config-item config:name="PrinterName" config:type="string">HP-DE-MARIA</config:config-item></s>',
      'Thumbnails/thumbnail.png': Buffer.from('png'),
    });

    const cleaned = await read((await cleanFile({ originalname: 'nota.odt', buffer: odt })).data);

    expect(cleaned.all).not.toMatch(/Maria|Segredo|HP-DE|2026-01-02/i);
    expect(cleaned.all).toContain('Fica.');
    expect(cleaned.names[0]).toBe('mimetype');
    expect(cleaned.names).not.toContain('Thumbnails/thumbnail.png');
  });
});

describe('a document that cannot be cleaned', () => {
  it('is refused: with macros, damaged, or not what the name says', async () => {
    const macros = await zip({ 'word/vbaProject.bin': 'x' });
    for (const [originalname, buffer] of [
      ['a.docx', macros],
      ['b.docx', Buffer.from('PK\x03\x04 cortado')],
      ['c.pdf', Buffer.from('%PDF-1.7 sem estrutura')],
      ['d.docx', Buffer.from('texto')],
    ] as Array<[string, Buffer]>) {
      await expect(cleanFile({ originalname, buffer })).rejects.toThrow(BadRequestException);
    }
  });
});

describe('a PDF', () => {
  /** The file as written and every compressed part of it, to look for what should be gone. */
  const everything = (data: Buffer) => {
    let text = data.toString('latin1');
    for (const [, packed] of text.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
      try {
        text += inflateSync(Buffer.from(packed, 'latin1')).toString('latin1');
      } catch {
        // not compressed
      }
    }
    return text;
  };
  const hex = (value: string) => Buffer.from(value, 'utf16le').swap16().toString('hex');

  it('loses the document information, XMP, authors of notes and attached files, and keeps its pages', async () => {
    const source = await PDFDocument.create();
    const page = source.addPage([200, 200]);
    page.drawText('O texto fica.');
    source.setAuthor(WHO);
    source.setTitle(`Rascunho de ${WHO}`);
    const { context } = source;
    source.catalog.set(
      PDFName.of('Metadata'),
      context.register(context.stream(`<x:xmpmeta>${WHO}</x:xmpmeta>`, { Type: 'Metadata', Subtype: 'XML' })),
    );
    const note = context.register(
      context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 10, 10], T: PDFString.of(WHO), Contents: PDFString.of('ver') }),
    );
    page.node.set(PDFName.of('Annots'), context.obj([note]));
    await source.attach(Buffer.from(`anexo de ${WHO}`), 'maria.txt');
    const original = Buffer.from(await source.save({ useObjectStreams: false }));
    expect(everything(original)).toContain(WHO);

    const { data } = await cleanFile({ originalname: 'prova.pdf', buffer: original });
    const text = everything(data);

    expect(text).not.toContain(WHO);
    expect(text).not.toContain('maria.txt');
    expect(text.toLowerCase()).not.toContain(hex(WHO));
    const cleaned = await PDFDocument.load(data, { updateMetadata: false });
    expect(cleaned.getPageCount()).toBe(1);
    expect([cleaned.getAuthor(), cleaned.getTitle(), cleaned.getProducer()]).toEqual([undefined, undefined, undefined]);
  });

  it('does not keep what an earlier revision held', async () => {
    const source = await PDFDocument.create();
    source.addPage([100, 100]);
    // Left in the file with nothing pointing at it, as after an edit.
    source.context.register(source.context.obj({ Antigo: PDFString.of(WHO) }));
    const original = Buffer.from(await source.save({ useObjectStreams: false }));
    const { data } = await cleanFile({ originalname: 'v2.pdf', buffer: original });
    expect(everything(data)).not.toContain(WHO);
  });
});
