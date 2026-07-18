import { existsSync } from 'fs';
import { mkdir, readFile, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { safeText, isProtectedPath } from '../safety.js';
import { assessPath } from '../security/security_manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const DOCUMENT_DIR = path.join(ROOT, 'data', 'aester', 'documents');

function safeFilename(name) {
  return safeText(name, 90)
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    || `aester_document_${Date.now()}`;
}

function titleFromPrompt(prompt) {
  const cleaned = safeText(prompt, 180)
    .replace(/\b(crea|crear|genera|generar|redacta|redactar|exporta|exportar|word|docx|documento)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 90) : 'Documento Aester';
}

function resolveLocalPath(input = '') {
  const quoted = String(input).match(/["']([^"']+)["']/);
  const raw = safeText(quoted ? quoted[1] : input, 500).trim();
  if (!raw) return '';
  if (/^[a-zA-Z]:[\\/]/.test(raw) || path.isAbsolute(raw)) return path.resolve(raw);
  const roots = [
    path.join(os.homedir(), 'OneDrive', 'Desktop'),
    path.join(os.homedir(), 'Desktop'),
    path.join(os.homedir(), 'Downloads'),
    path.join(os.homedir(), 'Documents'),
  ];
  for (const root of roots) {
    const candidate = path.join(root, raw);
    if (existsSync(candidate)) return candidate;
  }
  return path.resolve(raw);
}

export async function createWordDocumentFromPrompt(prompt, options = {}) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const title = safeText(options.title || titleFromPrompt(prompt), 120);
  const body = safeText(options.body || prompt, 6000);
  const bullets = Array.isArray(options.bullets) ? options.bullets : [];

  const children = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
    new Paragraph({ text: `Creado por Aester - ${new Date().toLocaleString('es-CL')}` }),
    new Paragraph({ text: '' }),
  ];

  const paragraphs = body
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 30);

  for (const paragraph of paragraphs.length ? paragraphs : ['Borrador inicial listo para editar.']) {
    children.push(new Paragraph({ children: [new TextRun(paragraph)] }));
  }

  for (const bullet of bullets.slice(0, 20)) {
    children.push(new Paragraph({ text: safeText(bullet, 220), bullet: { level: 0 } }));
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  const buffer = await Packer.toBuffer(doc);
  await mkdir(DOCUMENT_DIR, { recursive: true });
  const target = path.join(DOCUMENT_DIR, `${safeFilename(title)}.docx`);
  await writeFile(target, buffer);
  return { ok: true, path: target, title };
}

export async function extractDocumentText(input, maxChars = 4500) {
  const target = resolveLocalPath(input);
  if (!target || !existsSync(target)) {
    return { ok: false, message: 'No encontre el archivo. Indica una ruta local entre comillas.', path: target };
  }
  if (isProtectedPath(target)) {
    return { ok: false, message: 'No leo rutas criticas del sistema.', path: target, blocked: true };
  }
  const pathCheck = assessPath(target, 'read');
  if (pathCheck.decision === 'deny') {
    return { ok: false, message: 'Ruta bloqueada por seguridad.', path: target, blocked: true, security: pathCheck };
  }

  const ext = path.extname(target).toLowerCase();
  try {
    if (['.txt', '.md', '.csv', '.json', '.log'].includes(ext)) {
      const text = await readFile(target, 'utf8');
      return { ok: true, path: target, text: safeText(text, maxChars) };
    }

    if (ext === '.docx') {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ path: target });
      return { ok: true, path: target, text: safeText(result.value || '', maxChars), warnings: result.messages || [] };
    }

    if (ext === '.pdf') {
      const { PDFParse } = await import('pdf-parse');
      const data = await readFile(target);
      const parser = new PDFParse({ data });
      try {
        const result = await parser.getText();
        return { ok: true, path: target, text: safeText(result.text || '', maxChars) };
      } finally {
        await parser.destroy();
      }
    }

    return { ok: false, message: `Formato no soportado todavia: ${ext}`, path: target };
  } catch (err) {
    return { ok: false, message: `No pude leer el documento: ${err.message}`, path: target };
  }
}
