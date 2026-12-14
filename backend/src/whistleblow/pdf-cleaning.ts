// What a PDF says about who made or marked it, taken out before it is stored: the document information, XMP,
// the authors of notes, signatures, attached files and the data inside its pictures. The pages are not touched.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRawStream, PDFRef, PDFStream } from 'pdf-lib';

type CleanJpeg = (data: Buffer) => Buffer | null;

// Keys that only ever describe the document or who handled it.
const ALWAYS = ['Metadata', 'PieceInfo', 'LastModified', 'AF', 'Perms', 'DSS', 'XFA', 'JS', 'EmbeddedFiles', 'JavaScript'];
const SIGNATURE = ['Name', 'Location', 'ContactInfo', 'Reason', 'Contents', 'M', 'Cert', 'Prop_Build', 'Reference'];
const FILE_SPEC = ['EF', 'F', 'UF', 'Desc'];

const name = (dict: PDFDict, key: string) => {
  const value = dict.get(PDFName.of(key));
  return value instanceof PDFName ? value.decodeText() : null;
};
const has = (dict: PDFDict, key: string) => dict.has(PDFName.of(key));
const drop = (dict: PDFDict, keys: string[]) => keys.forEach((key) => dict.delete(PDFName.of(key)));

function cleanDict(dict: PDFDict) {
  drop(dict, ALWAYS);
  for (const key of dict.keys()) if (key.decodeText().startsWith('PTEX.')) dict.delete(key);

  // An annotation: a note, a highlight, a stamp. `T` is who wrote it, except on a form field, where it is its name.
  if (has(dict, 'Rect') && has(dict, 'Subtype')) {
    drop(dict, ['M', 'CreationDate', 'NM']);
    if (name(dict, 'Subtype') !== 'Widget') drop(dict, ['T']);
    if (name(dict, 'Subtype') === 'FileAttachment') drop(dict, ['FS']);
  }
  if (name(dict, 'Type') === 'Sig' || (has(dict, 'ByteRange') && has(dict, 'Contents'))) drop(dict, SIGNATURE);
  if (name(dict, 'FT') === 'Sig') drop(dict, ['V']);
  if (name(dict, 'Type') === 'Filespec' || has(dict, 'EF')) drop(dict, FILE_SPEC);
}

/** Visits a direct object and what it holds directly; referenced objects are visited on their own. */
function walk(object: PDFObject, visit: (dict: PDFDict) => void) {
  if (object instanceof PDFStream) return walk(object.dict, visit);
  if (object instanceof PDFDict) {
    visit(object);
    for (const value of object.values()) walk(value, visit);
  } else if (object instanceof PDFArray) {
    for (const value of object.asArray()) walk(value, visit);
  }
}

const isJpeg = (dict: PDFDict) => {
  const filter = dict.get(PDFName.of('Filter'));
  const only = filter instanceof PDFArray && filter.size() === 1 ? filter.get(0) : filter;
  return only instanceof PDFName && only.decodeText() === 'DCTDecode';
};

/** Drops what nothing points at any more: earlier revisions of the file keep what was "removed". */
function collectGarbage(doc: PDFDocument) {
  const { context } = doc;
  const reached = new Set<PDFRef>();
  const pending: PDFObject[] = [context.trailerInfo.Root];
  while (pending.length) {
    const object = pending.pop()!;
    if (object instanceof PDFRef) {
      if (reached.has(object)) continue;
      reached.add(object);
      const target = context.lookup(object);
      if (target) pending.push(target);
    } else if (object instanceof PDFStream) pending.push(object.dict);
    else if (object instanceof PDFDict) pending.push(...object.values());
    else if (object instanceof PDFArray) pending.push(...object.asArray());
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!reached.has(ref)) context.delete(ref);
}

/** Throws when the file cannot be read (damaged or protected): it is then not stored. */
export async function cleanPdf(data: Buffer, cleanJpeg: CleanJpeg): Promise<Buffer> {
  // Strict: an object the library cannot read would be written back as it was, with whatever it says.
  const doc = await PDFDocument.load(data, { updateMetadata: false, throwOnInvalidObject: true });
  if (!doc.getPageCount()) throw new Error(); // nothing to show: not a document
  const { context } = doc;
  context.trailerInfo.Info = undefined;
  context.trailerInfo.ID = undefined;

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    walk(object, cleanDict);
    if (object instanceof PDFRawStream && isJpeg(object.dict)) {
      const picture = cleanJpeg(Buffer.from(object.contents));
      if (picture && picture.length !== object.contents.length) {
        object.dict.set(PDFName.of('Length'), context.obj(picture.length));
        context.assign(ref, PDFRawStream.of(object.dict, picture));
      }
    }
  }
  collectGarbage(doc);

  return Buffer.from(await doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false }));
}
