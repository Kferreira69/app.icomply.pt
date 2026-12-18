import 'reflect-metadata';
import { readdirSync, readFileSync } from 'fs';
import { join, relative, sep } from 'path';
import * as ts from 'typescript';
import { ArgumentsHost, BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { getMetadataStorage } from 'class-validator';
import { AllExceptionsFilter } from '../../filters/http-exception.filter';
import { DOC_STANDARDS } from '../../../quality-documents/document-standards';
import { ELEMENT_PT } from '../../../fria/fria-rules';
import { PROBLEM_PT } from '../../../ai-labelling/ai-labelling.rules';
import { LANGS } from '../language';
import { FROM_EN } from './from-en';
import { FROM_PT } from './from-pt';
import { LABELS } from './labels';
import { findTranslation, translateMessage } from './translate';
import { VALIDATION } from './validation';

const SRC = join(__dirname, '..', '..', '..');

function sources(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['generated', 'tests', 'i18n'].includes(entry.name) ? [] : sources(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}
const files = sources().map((path) => ({
  name: relative(SRC, path).split(sep).join('/'),
  tree: ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true),
}));

function each(node: ts.Node, visit: (n: ts.Node) => void) {
  visit(node);
  ts.forEachChild(node, (child) => each(child, visit));
}

/** The messages an expression can produce, with an example in the place of each variable part. */
function messagesOf(node: ts.Node, constants: Map<string, ts.Expression>): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    return [node.head.text + node.templateSpans
      .map((s) => (/^q?label$/i.test(s.expression.getText()) ? 'Título' : '7') + s.literal.text).join('')];
  }
  if (ts.isConditionalExpression(node)) return [...messagesOf(node.whenTrue, constants), ...messagesOf(node.whenFalse, constants)];
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) return messagesOf(node.expression.expression, constants);
  if (ts.isIdentifier(node) && constants.has(node.text)) return messagesOf(constants.get(node.text), constants);
  return [];
}

function thrownMessages(): { message: string; at: string }[] {
  const found: { message: string; at: string }[] = [];
  for (const { name, tree } of files) {
    const constants = new Map<string, ts.Expression>();
    each(tree, (n) => {
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isStringLiteralLike(n.initializer)) constants.set(n.name.getText(), n.initializer);
    });
    const add = (node: ts.Node) => messagesOf(node, constants).forEach((message) => found.push({ message, at: name }));
    each(tree, (n) => {
      if (ts.isNewExpression(n) && /(Exception|Error)$/.test(n.expression.getText()) && n.arguments?.[0]) add(n.arguments[0]);
      // reasons that are thrown later through a variable (Stripe, VAT treatment)
      if (/^licensing\/(stripe|moloni)\//.test(name)) {
        // a reason with no spaces is a code kept in the licence history, not a sentence
        if (ts.isPropertyAssignment(n) && n.name.getText() === 'reason' && !/^['"]\w+['"]$/.test(n.initializer.getText())) add(n.initializer);
        if (ts.isMethodDeclaration(n) && n.name.getText() === 'refusal') each(n, (r) => { if (ts.isReturnStatement(r) && r.expression) add(r.expression); });
      }
    });
  }
  return found;
}

/** The field names handed to the helpers that put them inside a message (any function with a `label` parameter). */
function fieldNames(): string[] {
  const own = files.filter((f) => !/-report\.ts$|receipt|\.pdf\.|search|moloni|billing-lines|catalog/.test(f.name));
  const position = new Map<string, number>();
  for (const { tree } of own) {
    each(tree, (n) => {
      if (!ts.isFunctionLike(n)) return;
      const index = n.parameters.findIndex((p) => p.name.getText() === 'label');
      const name = (n as any).name?.getText() ?? (ts.isVariableDeclaration(n.parent) ? n.parent.name.getText() : null);
      // `set` records a line of history, it does not build a message
      if (index >= 0 && name && name !== 'set') position.set(name, index);
    });
  }
  const labels = new Set<string>();
  for (const { tree } of own) {
    each(tree, (n) => {
      if (!ts.isCallExpression(n)) return;
      const callee = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.getText() : n.expression.getText();
      const argument = position.has(callee) ? n.arguments[position.get(callee)] : undefined;
      if (argument && ts.isStringLiteralLike(argument)) labels.add(argument.text);
    });
  }
  return [...labels];
}

const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe('translation of error messages', () => {
  it('translates a Portuguese message and leaves it as written in Portuguese', () => {
    expect(translateMessage('Política não encontrada', 'pt')).toBe('Política não encontrada');
    expect(translateMessage('Política não encontrada', 'en')).toBe('Policy not found');
    expect(translateMessage('Política não encontrada', 'es')).toBe('Política no encontrada');
    expect(translateMessage('Política não encontrada', 'fr')).toBe('Politique introuvable');
  });

  it('translates an English message, Portuguese included', () => {
    expect(translateMessage('Invalid credentials', 'pt')).toBe('Credenciais inválidas');
    expect(translateMessage('Invalid credentials', 'en')).toBe('Invalid credentials');
    expect(translateMessage('Invalid credentials', 'fr')).toBe('Identifiants non valides');
  });

  it('fills templates, translating the field names inside them', () => {
    expect(translateMessage('Título é obrigatório', 'en')).toBe('Title is required');
    expect(translateMessage('Título é obrigatório', 'pt')).toBe('Título é obrigatório');
    expect(translateMessage('Data de início inválida', 'en')).toBe('Start date is invalid');
    expect(translateMessage('Estado inválido. Permitidos: DRAFT, ACTIVE', 'es')).toBe('Valor no válido en «Estado». Permitidos: DRAFT, ACTIVE');
    expect(translateMessage('isActive deve ser verdadeiro ou falso', 'fr')).toBe('isActive doit être vrai ou faux');
    expect(translateMessage('Tipo do campo 3 inválido. Permitidos: text', 'en')).toBe('Type of field 3 is invalid. Allowed: text');
    expect(translateMessage('Riscos: no máximo 50', 'en')).toBe('Risks: at most 50');
    expect(translateMessage('Subcontratantes: no máximo 50 itens', 'en')).toBe('Subcontractors: at most 50 items');
    expect(translateMessage('Task abc-1 not found', 'pt')).toBe('Tarefa abc-1 não encontrada');
    expect(translateMessage('Utilizador tem 3 tarefas criadas — não pode ser eliminado. Considere suspender.', 'en'))
      .toBe('The user has 3 created tasks — they cannot be deleted. Consider suspending them instead.');
    expect(translateMessage('Sem permissão de escrita para partilhar com: ISO 9001 · Qualidade, ISO 14001 · Ambiente', 'en'))
      .toBe('No write permission to share with: ISO 9001 · Quality, ISO 14001 · Environment');
    expect(translateMessage(`Falta preencher: ${ELEMENT_PT.PERIOD}; ${ELEMENT_PT.CONCLUSION}`, 'en'))
      .toBe('Still to be completed: Period and frequency of use — point (b); Conclusion');
  });

  it('uses GDPR in English and RGPD in the other languages', () => {
    const message = 'Sem acesso às avaliações de impacto do RGPD.';
    expect(translateMessage(message, 'en')).toContain('GDPR');
    expect(translateMessage(message, 'es')).toContain('RGPD');
    expect(translateMessage(message, 'fr')).toContain('RGPD');
  });

  it('translates class-validator messages, nested and per item', () => {
    expect(translateMessage('title must be a string', 'pt')).toBe('title tem de ser texto');
    expect(translateMessage('title must be a string', 'en')).toBe('title must be a string');
    expect(translateMessage('externals.0.property role should not exist', 'es')).toBe('el campo externals.0.role no se admite');
    expect(translateMessage('each value in tags must be shorter than or equal to 80 characters', 'fr'))
      .toBe('chaque valeur : tags ne doit pas dépasser 80 caractères');
    expect(translateMessage('status must be one of the following values: A, B', 'pt')).toBe('status tem de ser um destes valores: A, B');
  });

  it('passes through what it does not know, and everything when no language is asked for', () => {
    for (const lang of LANGS) {
      expect(translateMessage('qualquer coisa nova', lang)).toBe('qualquer coisa nova');
      expect(translateMessage('Um texto desconhecido é obrigatório', lang)).toBe('Um texto desconhecido é obrigatório');
    }
    expect(translateMessage('Invalid credentials', null)).toBe('Invalid credentials');
    expect(translateMessage('Cannot read properties of undefined', 'pt')).toBe('Cannot read properties of undefined');
  });
});

describe('the catalogues', () => {
  it.each([['from-pt', FROM_PT], ['from-en', FROM_EN]])('%s: three texts for each message, with the same variable parts', (_, catalogue) => {
    for (const [source, texts] of Object.entries(catalogue)) {
      expect(texts).toHaveLength(3);
      for (const text of texts) {
        expect(text.trim()).toBeTruthy();
        expect({ source, parts: placeholders(text) }).toEqual({ source, parts: placeholders(source) });
      }
    }
  });

  it('class-validator and labels: every language filled', () => {
    for (const [source, texts] of Object.entries(VALIDATION)) {
      for (const text of Object.values(texts)) expect(placeholders(text)).toEqual(placeholders(source));
    }
    for (const texts of Object.values(LABELS)) expect(texts.filter((t) => t.trim())).toHaveLength(3);
  });

  it('has every message the code can throw', () => {
    const thrown = thrownMessages();
    expect(thrown.length).toBeGreaterThan(600);
    const missing = thrown.filter(({ message }) => LANGS.some((lang) => findTranslation(message, lang) === null));
    expect([...new Set(missing.map((m) => `${m.at}: ${m.message}`))]).toEqual([]);
  });

  it('has every field name that goes inside a message', () => {
    const names = fieldNames();
    expect(names.length).toBeGreaterThan(250);
    expect(names.filter((n) => !LABELS[n] && !/^[a-z][A-Za-z0-9]*$/.test(n))).toEqual([]);
  });

  it('has the names of the document standards, of the FRIA elements and of what a label is missing', () => {
    const words = [...DOC_STANDARDS.flatMap((s) => s.label.split(' · ').slice(-1)), ...Object.values(ELEMENT_PT), ...Object.values(PROBLEM_PT)];
    expect(words.filter((w) => !LABELS[w])).toEqual([]);
  });

  it('has what NestJS, Multer and the throttler say', () => {
    const { multerExceptions, busboyExceptions } = require('@nestjs/platform-express/multer/multer/multer.constants');
    const said = [
      ...Object.values<string>(multerExceptions), ...Object.values<string>(busboyExceptions),
      require('@nestjs/throttler/dist/throttler.exception').throttlerMessage,
      new BadRequestException().message, new ForbiddenException().message, new NotFoundException().message,
      'Forbidden resource', 'Unauthorized', 'Cannot GET /api/v1/nada',
      'Validation failed (uuid is expected)', 'Validation failed (numeric string is expected)', 'Validation failed (boolean string is expected)',
    ];
    expect(said.filter((m) => findTranslation(m, 'pt') === null)).toEqual([]);
  });

  it('has every message the DTOs can produce', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } });
    const messages = new Set<string>();
    let classes = 0;
    for (const { name } of files.filter((f) => /\.dto\.ts$/.test(f.name))) {
      for (const dto of Object.values<any>(require(join(SRC, name)))) {
        if (typeof dto !== 'function') continue;
        classes++;
        const properties = [...new Set(getMetadataStorage().getTargetValidationMetadatas(dto, '', true, false).map((m) => m.propertyName))];
        for (const bad of [undefined, null, '', 'x'.repeat(100_001), -1e12, 1e12, [{ nada: 1 }], Array(1000).fill(1), 'nada', false]) {
          const body = { ...Object.fromEntries(properties.map((p) => [p, bad])), nada: 1 };
          await pipe.transform(body, { type: 'body', metatype: dto }).catch((e) => [].concat(e.getResponse().message).forEach((m) => messages.add(m)));
        }
      }
    }
    expect(classes).toBeGreaterThan(30);
    expect(messages.size).toBeGreaterThan(100);
    expect([...messages].filter((m) => findTranslation(m, 'pt') === null)).toEqual([]);
  });
});

describe('AllExceptionsFilter', () => {
  const answer = (exception: unknown, header?: string) => {
    let body: any;
    const response = { status: () => ({ json: (b: unknown) => (body = b) }) };
    const request = { url: '/x', headers: header ? { 'accept-language': header } : {} };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }) } as unknown as ArgumentsHost;
    new AllExceptionsFilter().catch(exception, host);
    return body;
  };

  it('answers in the language of Accept-Language', () => {
    expect(answer(new NotFoundException('Política não encontrada'), 'en-GB,en;q=0.9').message).toBe('Policy not found');
    expect(answer(new NotFoundException('Policy not found'), 'pt').message).toBe('Política não encontrada');
    expect(answer(new NotFoundException('Policy not found'), 'de').message).toBe('Política não encontrada');
  });

  it('translates the validation errors', () => {
    const body = answer(new BadRequestException(['title must be a string', 'Nome de modelo inválido.']), 'fr');
    expect(body.statusCode).toBe(400);
    expect(body.message).toBe('Certaines données ne sont pas valides');
    expect(body.errors).toEqual(['title doit être un texte', 'Nom de modèle non valide.']);
  });

  it('changes nothing without Accept-Language', () => {
    expect(answer(new NotFoundException('Policy not found')).message).toBe('Policy not found');
    expect(answer(new NotFoundException('Policy not found'), '*').message).toBe('Policy not found');
    expect(answer(new BadRequestException(['a must be a string'])).message).toBe('Validation failed');
  });
});
