// Real multipart requests against a Nest application, with a stand-in that speaks the protocol of the scanner.
import { Body, Controller, INestApplication, Post, UploadedFile, UploadedFiles, UseInterceptors, ValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { FileFieldsInterceptor, FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { AppModule } from '../../../app.module';
import { UploadScanPipe } from '../upload-scan.pipe';
import { assertNoVirus } from '../virus-scan';

let handled = 0;

@Controller('probe')
class ProbeController {
  @Post('one')
  @UseInterceptors(FileInterceptor('file'))
  one(@UploadedFile() file: any) {
    handled++;
    return { size: file?.size ?? null };
  }

  @Post('many')
  @UseInterceptors(FilesInterceptor('files'))
  many(@UploadedFiles() files: any[]) {
    handled++;
    return { count: files?.length ?? 0 };
  }

  @Post('fields')
  @UseInterceptors(FileFieldsInterceptor([{ name: 'a' }, { name: 'b' }]))
  fields(@UploadedFiles() files: any) {
    handled++;
    return { fields: Object.keys(files ?? {}) };
  }

  // A service that insists, after the pipe.
  @Post('strict')
  @UseInterceptors(FileInterceptor('file'))
  async strict(@UploadedFile() file: any) {
    await assertNoVirus(file.buffer);
    handled++;
    return {};
  }

  @Post('body')
  body(@Body() body: any) {
    handled++;
    return body;
  }
}

describe('every uploaded file goes past the antivirus', () => {
  let app: INestApplication;
  let url: string;
  let scanner: net.Server;
  let port: string;
  let seen: string[] = [];

  beforeAll(async () => {
    scanner = net.createServer((socket) => {
      let buffer = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        let at = 'zINSTREAM\0'.length;
        const parts: Buffer[] = [];
        while (at + 4 <= buffer.length) {
          const size = buffer.readUInt32BE(at);
          if (!size) {
            const content = Buffer.concat(parts).toString();
            seen.push(content);
            return void socket.end(content.includes('virus') ? 'stream: Test-Signature FOUND\0' : 'stream: OK\0');
          }
          if (at + 4 + size > buffer.length) return;
          parts.push(buffer.subarray(at + 4, at + 4 + size));
          at += 4 + size;
        }
      });
    });
    await new Promise<void>((done) => scanner.listen(0, '127.0.0.1', done));
    port = String((scanner.address() as net.AddressInfo).port);

    const module = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [{ provide: APP_PIPE, useClass: UploadScanPipe }],
    }).compile();
    app = module.createNestApplication({ logger: false });
    // As in main.ts: it runs on the same parameters and must leave the file alone.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/probe`;
  });

  afterAll(async () => {
    delete process.env.CLAMAV_HOST;
    delete process.env.CLAMAV_PORT;
    await app.close();
    await new Promise((done) => scanner.close(done));
  });

  beforeEach(() => {
    process.env.CLAMAV_HOST = '127.0.0.1';
    process.env.CLAMAV_PORT = port;
    delete process.env.CLAMAV_REQUIRED;
    handled = 0;
    seen = [];
  });

  const send = async (route: string, files: Array<[field: string, content: string]>) => {
    const form = new FormData();
    for (const [field, content] of files) form.append(field, new Blob([content]), 'a.txt');
    const res = await fetch(`${url}/${route}`, { method: 'POST', body: form });
    return { status: res.status, body: (await res.json()) as any };
  };
  // Nothing listens on port 1.
  const scannerDown = () => { process.env.CLAMAV_PORT = '1'; };

  it('lets a clean file through, once scanned', async () => {
    await expect(send('one', [['file', 'clean']])).resolves.toMatchObject({ status: 201, body: { size: 5 } });
    expect(seen).toEqual(['clean']);
  });

  it.each([
    ['one', [['file', 'virus']]],
    ['many', [['files', 'clean'], ['files', 'virus']]],
    ['fields', [['a', 'clean'], ['b', 'virus']]],
  ] as Array<[string, Array<[string, string]>]>)('refuses an infected file on "%s", before the handler', async (route, files) => {
    const res = await send(route, files);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('O ficheiro contém software malicioso e não foi aceite.');
    expect(handled).toBe(0);
  });

  it('accepts what it cannot check, unless the environment requires the check', async () => {
    scannerDown();
    await expect(send('one', [['file', 'clean']])).resolves.toMatchObject({ status: 201 });

    process.env.CLAMAV_REQUIRED = 'true';
    handled = 0;
    const res = await send('one', [['file', 'clean']]);
    expect(res).toMatchObject({ status: 503, body: { message: 'De momento não é possível verificar ficheiros. Tente mais tarde.' } });
    expect(handled).toBe(0);
  });

  it('lets a request without files through while the scanner is down', async () => {
    scannerDown();
    process.env.CLAMAV_REQUIRED = 'true';
    await expect(send('many', [])).resolves.toMatchObject({ status: 201, body: { count: 0 } });
  });

  it('does not take a body that looks like a file for one', async () => {
    const body = { fieldname: 'file', originalname: 'a.txt' };
    const res = await fetch(`${url}/body`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(body);
    expect(seen).toEqual([]);
  });

  it('sends a file to the scanner once, even when a service asks again', async () => {
    await expect(send('strict', [['file', 'clean']])).resolves.toMatchObject({ status: 201 });
    expect(seen).toEqual(['clean']);
  });

  it('keeps refusing where a service insists on the check', async () => {
    scannerDown();
    await expect(send('strict', [['file', 'clean']])).resolves.toMatchObject({ status: 503 });
    expect(handled).toBe(0);
  });
});

describe('no upload goes around it', () => {
  const src = path.resolve(__dirname, '../../..');
  const sources = (fs.readdirSync(src, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
    .map((f) => ({ file: f.replace(/\\/g, '/'), text: fs.readFileSync(path.join(src, f), 'utf8') }));

  it('is registered in the application', () => {
    expect(Reflect.getMetadata('providers', AppModule)).toContainEqual({ provide: APP_PIPE, useClass: UploadScanPipe });
  });

  // The pipe only sees what a handler asks for as a parameter.
  it('every route that takes files reads them with @UploadedFile() or @UploadedFiles()', () => {
    const routes = sources.flatMap(({ file, text }) =>
      // From one route decorator to the next.
      text.split(/(?=@(?:Post|Put|Patch|Get|Delete)\()/)
        .filter((route) => /@UseInterceptors\([^\n]*(?:upload|Upload|FileInterceptor|FilesInterceptor)/.test(route))
        .map((route) => ({ file, reads: /@UploadedFiles?\(/.test(route) })),
    );
    expect(routes.length).toBeGreaterThanOrEqual(15);
    expect(routes.filter((r) => !r.reads)).toEqual([]);
  });

  it('nothing reads a file off the request or keeps an upload on disk', () => {
    const around = sources.filter(({ text }) => /\breq(?:uest)?\.files?\b|\bdiskStorage\b|\bdest:\s*['"`]/.test(text));
    expect(around.map((s) => s.file)).toEqual([]);
  });
});
