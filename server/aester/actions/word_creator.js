import { constants } from 'fs';
import { access, mkdir, stat, writeFile } from 'fs/promises';
import path from 'path';
import { defaultSafeBase, resolveSafePath, sanitizeFileName } from './file_guard.js';
import { openExternalTarget } from './app_launcher.js';

const WORD_DIR = defaultSafeBase('documents');

async function exists(target) {
  try {
    await access(target, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function docxBaseName(filename, title) {
  const source = String(filename || title || 'Documento Aester').replace(/\.docx$/i, '');
  return sanitizeFileName(source || 'Documento Aester');
}

async function uniqueDocxPath(title, filename = '', options = {}) {
  if (options.createDirectory === true) await mkdir(WORD_DIR, { recursive: true });
  const baseName = docxBaseName(filename, title);
  let target = path.join(WORD_DIR, `${baseName}.docx`);
  if (!(await exists(target))) return target;
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  target = path.join(WORD_DIR, `${baseName}-${stamp}.docx`);
  if (!(await exists(target))) return target;
  return path.join(WORD_DIR, `${baseName}-${stamp}-${Date.now()}.docx`);
}

function cleanText(text = '', max = 6000) {
  return String(text || '')
    .replace(/\x00/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

function bodyParagraphs(body = '') {
  const text = cleanText(body, 12000);
  if (!text) return ['Borrador inicial listo para editar.'];
  return text.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean).slice(0, 40);
}

export async function createWordDocument(payload = {}) {
  const title = cleanText(payload.title || payload.name || 'Documento Aester', 120) || 'Documento Aester';
  const body = cleanText(payload.body || payload.content || payload.text || '', 12000);
  const target = await uniqueDocxPath(title, payload.filename || payload.file_name || '', {
    createDirectory: payload.dry_run !== true,
  });
  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      action: 'create_word_document',
      title,
      path: target,
      message: 'Documento Word validado en modo simulacion.',
    };
  }

  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const paragraphs = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
    new Paragraph({ text: `Creado por Aester - ${new Date().toLocaleString('es-CL')}` }),
    new Paragraph({ text: '' }),
    ...bodyParagraphs(body).map((paragraph) => new Paragraph({ children: [new TextRun(paragraph)] })),
  ];

  const doc = new Document({ sections: [{ properties: {}, children: paragraphs }] });
  const buffer = await Packer.toBuffer(doc);
  await writeFile(target, buffer);

  if (payload.open === true) await openExternalTarget(target);

  return {
    ok: true,
    success: true,
    state: 'created',
    action: 'create_word_document',
    title,
    path: target,
    message: 'Documento Word creado en Documentos/Aester.',
  };
}

export async function openWordDocument(payload = {}) {
  const target = resolveSafePath(payload.path || payload.target || '', { base: 'documents' });
  const info = await stat(target);
  if (!info.isFile() || path.extname(target).toLowerCase() !== '.docx') {
    const error = new Error('Solo puedo abrir documentos .docx en carpetas seguras.');
    error.code = 'INVALID_WORD_DOCUMENT';
    throw error;
  }
  const result = await openExternalTarget(target, { dry_run: payload.dry_run === true });
  return {
    ...result,
    success: result.ok !== false,
    action: 'open_word_document',
    path: target,
    message: result.opened ? 'Documento Word abierto.' : 'Documento Word listo para abrir.',
  };
}
