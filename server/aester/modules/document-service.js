import path from 'path';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'fs/promises';
import { moduleConfig } from './module-paths.js';
import { id, readJson, writeJson } from './json-store.js';
import { logModuleEvent, publicError } from './module-logger.js';

const ALLOWED = new Set(['.txt', '.md', '.pdf', '.docx']);

function metadataFile() {
  return path.join(moduleConfig().paths.index, 'documents.json');
}

async function extractText(file, ext) {
  if (ext === '.txt' || ext === '.md') return (await readFile(file, 'utf8')).slice(0, 200000);
  if (ext === '.docx') {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ path: file });
    return String(result.value || '').slice(0, 200000);
  }
  if (ext === '.pdf') {
    const pdfParse = await import('pdf-parse');
    const data = await pdfParse.default(await readFile(file));
    return String(data.text || '').slice(0, 200000);
  }
  return '';
}

export async function listDocuments() {
  const config = moduleConfig();
  await mkdir(config.paths.documents, { recursive: true });
  await mkdir(config.paths.index, { recursive: true });
  const docs = await readJson(metadataFile(), []);
  return { ok: true, state: 'ready', documents: docs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) };
}

export async function getDocumentDetails(documentId) {
  const config = moduleConfig();
  const docs = await readJson(metadataFile(), []);
  const document = docs.find((item) => item.id === documentId);
  if (!document) return { ok: false, state: 'not_found', message: 'Documento no encontrado.' };

  let preview = '';
  if (document.indexState === 'text_extracted') {
    preview = await readFile(path.join(config.paths.index, `${document.id}.txt`), 'utf8').catch(() => '');
  }
  await logModuleEvent('documents.detail', { id: documentId });
  return {
    ok: true,
    state: 'ready',
    document,
    preview: preview.slice(0, 6000),
    previewTruncated: preview.length > 6000,
  };
}

export async function addDocument(uploaded) {
  const config = moduleConfig();
  await mkdir(config.paths.documents, { recursive: true });
  await mkdir(config.paths.index, { recursive: true });
  const ext = path.extname(uploaded.originalname || '').toLowerCase();
  if (!ALLOWED.has(ext)) return { ok: false, state: 'unsupported', message: 'Formato no soportado.' };
  const documentId = id('doc');
  const safeName = `${documentId}${ext}`;
  const destination = path.join(config.paths.documents, safeName);
  await copyFile(uploaded.path, destination);
  const size = (await stat(destination)).size;
  let text = '';
  let indexState = 'pending';
  let extractError = '';
  try {
    text = await extractText(destination, ext);
    await writeFile(path.join(config.paths.index, `${documentId}.txt`), text, 'utf8');
    indexState = text ? 'text_extracted' : 'empty';
  } catch (error) {
    extractError = publicError(error);
    indexState = 'extract_error';
  }
  const docs = await readJson(metadataFile(), []);
  const record = {
    id: documentId,
    name: uploaded.originalname,
    storedAs: safeName,
    ext,
    size,
    createdAt: new Date().toISOString(),
    indexState,
    textChars: text.length,
    error: extractError,
  };
  docs.push(record);
  await writeJson(metadataFile(), docs);
  await logModuleEvent('documents.add', { id: documentId, name: uploaded.originalname, indexState });
  return { ok: true, state: 'stored', document: record };
}

export async function deleteDocument(documentId) {
  const config = moduleConfig();
  const docs = await readJson(metadataFile(), []);
  const doc = docs.find((item) => item.id === documentId);
  if (!doc) return { ok: false, state: 'not_found', message: 'Documento no encontrado.' };
  await rm(path.join(config.paths.documents, doc.storedAs), { force: true });
  await rm(path.join(config.paths.index, `${doc.id}.txt`), { force: true });
  await writeJson(metadataFile(), docs.filter((item) => item.id !== documentId));
  await logModuleEvent('documents.delete', { id: documentId });
  return { ok: true, state: 'deleted' };
}
