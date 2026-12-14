// What a Word, Excel or OpenDocument file says about who made or marked it, taken out before it is stored: the
// properties, the authors of comments and changes, personal paths, thumbnails and the data inside its pictures.
// What is written in the document is not touched.
import JSZip = require('jszip');

type CleanPicture = (data: Buffer) => Buffer;

/** A small upload can unpack into far more than the server can hold. */
const MAX_ENTRIES = 5000;
const MAX_UNPACKED = 200 * 1024 * 1024;
const FIXED_DATE = new Date('2000-01-01T00:00:00Z');
const NOBODY = 'Anonimo';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export class NotCleanable extends Error {}

// Parts that are only about the document: an empty one takes their place.
const EMPTIED: Array<[RegExp, string]> = [
  [/^docProps\/core\.xml$/, '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"/>'],
  [/^docProps\/app\.xml$/, '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>'],
  [/^docProps\/custom\.xml$/, '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties"/>'],
  [/^docMetadata\/LabelInfo\.xml$/, '<clbl:labelList xmlns:clbl="http://schemas.microsoft.com/office/2020/mipLabelMetadata"/>'],
  [/^word\/people\.xml$/, '<w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"/>'],
  [/^customXml\/item\d*\.xml$/, '<empty/>'],
  // OpenDocument, also the one of each object inside it.
  [/(^|\/)meta\.xml$/, '<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2"/>'],
];

const THUMBNAIL = /^(docProps\/thumbnail\.\w+|Thumbnails\/.*)$/i;

/** Applied to every XML part, in order. */
const EDITS: Array<[RegExp, string]> = [
  // Word: comments and tracked changes.
  [/\b(w\d*:(?:author))="[^"]*"/g, `$1="${NOBODY}"`],
  [/\bw:initials="[^"]*"/g, 'w:initials=""'],
  [/\s(?:w:date|w16du:dateUtc|w16cex:dateUtc)="[^"]*"/g, ''],
  [/\s(?:w|w14):rsid\w*="[^"]*"/g, ''],
  [/<w:rsids>[\s\S]*?<\/w:rsids>/g, ''],
  // Excel: who wrote, who refreshed, where the file was on the author's computer.
  [/<author>[^<]*<\/author>/g, `<author>${NOBODY}</author>`],
  [/\b(displayName|refreshedBy|userName|lastModifiedBy)="[^"]*"/g, `$1="${NOBODY}"`],
  [/\b(userId|providerId)="[^"]*"/g, '$1="None"'],
  [/<x15ac:absPath\b[^>]*\/>/g, ''],
  [/<fileSharing\b[^>]*\/>/g, ''],
  // OpenDocument: comments, changes and author fields.
  [/(<(dc:creator|meta:creator-initials|meta:date-string|text:author-name|text:author-initials|text:initial-creator|text:creator|text:file-name|text:sender-firstname|text:sender-lastname|text:sender-initials|text:sender-email)\b[^>]*>)[^<]*(<\/\2>)/g, `$1${NOBODY}$3`],
  [/(<dc:date>)[^<]*(<\/dc:date>)/g, '$12000-01-01T00:00:00$2'],
  [/<config:config-item config:name="(?:PrinterName|PrinterSetup)"[^>]*?(?:\/>|>[^<]*<\/config:config-item>)/g, ''],
  // A link to a file on the author's computer or network says who and where.
  [/\bTarget="(?:file:|[A-Za-z]:\\|\\\\)[^"]*"/g, 'Target="removed"'],
];

function unpack(entry: JSZip.JSZipObject, room: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const stream = entry.nodeStream('nodebuffer');
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= room) return void chunks.push(chunk);
      stream.pause();
      reject(new NotCleanable('too large once unpacked'));
    });
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Excel notes repeat the name of who wrote them at the start of the text. */
function withoutSignedNotes(xml: string, authors: string[]): string {
  return authors
    .filter((author) => author.trim() && author !== NOBODY)
    .reduce((text, author) => text.replace(new RegExp(`${escape(author)}:`, 'g'), `${NOBODY}:`), xml);
}

function cleanXml(data: Buffer): Buffer {
  // Office writes UTF-8; anything else would slip past the rules above.
  if ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff)) {
    throw new NotCleanable('unexpected encoding');
  }
  const xml = data.toString('utf8');
  const authors = [...xml.matchAll(/<author>([^<]*)<\/author>/g)].map((m) => m[1]);
  const edited = EDITS.reduce((text, [rule, value]) => text.replace(rule, value), xml);
  return Buffer.from(withoutSignedNotes(edited, authors), 'utf8');
}

export async function cleanOffice(data: Buffer, picture: CleanPicture, depth = 0): Promise<Buffer> {
  const zip = await JSZip.loadAsync(data);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ENTRIES) throw new NotCleanable('too many parts');

  const out = new JSZip();
  let room = MAX_UNPACKED;
  for (const entry of entries) {
    const path = entry.name;
    if (/vbaProject\.bin$/i.test(path)) throw new NotCleanable('macros');
    if (THUMBNAIL.test(path)) continue;

    let content = await unpack(entry, room);
    room -= content.length;

    const empty = EMPTIED.find(([rule]) => rule.test(path));
    if (empty) content = Buffer.from(XML + empty[1], 'utf8');
    else if (/\/(embeddings|activeX)\//i.test(path) && !path.endsWith('.xml') && !path.endsWith('.rels')) {
      // A document inside the document: cleaned if we can read it, taken out if we cannot.
      content = depth === 0 && /\.(docx|xlsx)$/i.test(path) ? await cleanOffice(content, picture, depth + 1) : Buffer.alloc(0);
    } else if (/\.(xml|rels|vml|rdf)$/i.test(path)) content = cleanXml(content);
    else if (/\.tiff?$/i.test(path)) content = Buffer.alloc(0);
    else content = picture(content);

    // The entries that pointed at a thumbnail go with it.
    if (path === '_rels/.rels' || path === 'META-INF/manifest.xml') {
      content = Buffer.from(
        content.toString('utf8').replace(/<(?:Relationship|manifest:file-entry)\b[^>]*(?:docProps\/thumbnail|Thumbnails\/)[^>]*\/>/g, ''),
        'utf8',
      );
    }

    out.file(path, content, {
      date: FIXED_DATE,
      createFolders: false,
      compression: path === 'mimetype' ? 'STORE' : 'DEFLATE',
    });
  }
  return out.generateAsync({ type: 'nodebuffer' });
}
