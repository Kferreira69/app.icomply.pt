// Every file a person uploads goes past the antivirus here, on its way to the handler: any route that reads it with
// @UploadedFile() or @UploadedFiles() is covered, so a new upload needs nothing of its own.
// CLAMAV_REQUIRED=true refuses what cannot be checked; otherwise it is accepted and the log says so. The files of the
// whistleblowing channel are refused either way (see its service).
import { ArgumentMetadata, Injectable, Logger, PipeTransform, ServiceUnavailableException } from '@nestjs/common';
import { isClean } from './virus-scan';

export const UNCHECKED_UPLOAD = 'De momento não é possível verificar ficheiros. Tente mais tarde.';

type Upload = { fieldname: string; originalname: string; buffer?: Buffer };

const isUpload = (value: any): value is Upload =>
  !!value && typeof value.fieldname === 'string' && typeof value.originalname === 'string';

/** One file, a list of them, or lists by field name. */
function uploadsIn(value: unknown): Upload[] {
  if (!value || typeof value !== 'object' || Buffer.isBuffer(value)) return [];
  if (isUpload(value)) return [value];
  return (Array.isArray(value) ? value : Object.values(value).flat()).filter(isUpload);
}

@Injectable()
export class UploadScanPipe implements PipeTransform {
  private readonly logger = new Logger(UploadScanPipe.name);

  async transform(value: unknown, { type }: ArgumentMetadata) {
    // Uploaded files arrive as "custom" parameters; a body that merely looks like one is not a file.
    if (type !== 'custom') return value;
    // One at a time: the scanner has one processor.
    for (const file of uploadsIn(value)) {
      // Uploads are held in memory. One that is not cannot be checked, whatever the setting.
      if (!Buffer.isBuffer(file.buffer)) throw new ServiceUnavailableException(UNCHECKED_UPLOAD);
      if (await isClean(file.buffer)) continue;
      if (process.env.CLAMAV_REQUIRED === 'true') throw new ServiceUnavailableException(UNCHECKED_UPLOAD);
      this.logger.warn('A file was accepted without an antivirus check.');
    }
    return value;
  }
}
