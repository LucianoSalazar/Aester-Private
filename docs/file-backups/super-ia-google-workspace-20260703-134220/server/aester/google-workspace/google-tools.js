import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import {
  saveDriveFileReference,
  saveGmailDraftMetadata,
  saveGoogleDocumentMetadata,
  savePendingAction,
  saveToolEvent,
} from '../supabase/supabase-bridge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const PENDING_PATH = path.join(ROOT, 'data', 'aester', 'pending_actions', 'pending_google_actions.json');

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanText(value = '', max = 1200) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function todayLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function googleCredentialsConfigured() {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS
    || process.env.GOOGLE_OAUTH_CLIENT_ID
    || process.env.GMAIL_CLIENT_ID
    || process.env.GOOGLE_CLIENT_ID
  );
}

function hasGmailCredentials() {
  return Boolean(process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID);
}

function inferRoute(rawText = '', explicitRoute = '') {
  const normalized = fold(rawText);
  const route = String(explicitRoute || '').toUpperCase();
  if (route.includes('DRIVE')) return 'google_drive';
  if (route.includes('DOC')) return 'google_docs';
  if (route.includes('GMAIL')) return 'gmail';
  if (route.includes('JOURNALISM')) return 'journalism';
  if (isGmailConfirmation(rawText)) return 'gmail';

  const combined = /(busca .*drive.*(crea|redacta|guarda)|fuentes.*(noticia|reportaje|pauta)|prepara.*pauta.*correo|convierte.*noticia)/.test(normalized);
  if (combined) return 'journalism';
  if (/\b(gmail|correo|email|mail|borrador|envia un correo|manda un correo|responder correo)\b/.test(normalized)) return 'gmail';
  if (/\b(google docs|docs|crea un documento|crea un google docs|guarda en docs|noticia|reportaje|pauta|minuta|borrador periodistico)\b/.test(normalized)) return 'google_docs';
  if (/\b(drive|google drive|archivo|archivos|pdf|documento en drive|carpeta|fuente|fuentes|presentacion|informe)\b/.test(normalized)) return 'google_drive';
  return 'journalism';
}

function stripCommands(rawText = '') {
  return cleanText(rawText, 1000)
    .replace(/\b(aester|por favor|buscame|busca|encuentra|crea|crear|redacta|redactar|escribe|prepara|preparar|en drive|en google drive|en google docs|en docs|en gmail|google docs|gmail|drive|un|una|sobre|para)\b/gi, ' ')
    .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTopic(rawText = '') {
  const text = cleanText(rawText, 1000);
  const sobre = text.match(/\bsobre\s+(.+)$/i);
  if (sobre) return stripCommands(sobre[1]);
  const acerca = text.match(/\bacerca\s+de\s+(.+)$/i);
  if (acerca) return stripCommands(acerca[1]);
  return stripCommands(text);
}

function titleCase(text = '') {
  return cleanText(text, 80)
    .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function extractEmail(text = '') {
  const match = String(text || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : '';
}

function extractRecipientName(text = '') {
  const match = String(text || '').match(/\bpara\s+(.+?)(?:\s+sobre|\s+por|\s+acerca|$)/i);
  if (!match) return '';
  return cleanText(match[1].replace(extractEmail(match[1]), ''), 120);
}

function deriveTitle(intent, query) {
  const topic = titleCase(query || 'Tema Pendiente') || 'Tema Pendiente';
  const date = todayLabel();
  if (intent === 'create_news_draft') return `Noticia - ${topic} - ${date}`;
  if (intent === 'create_report_draft') return `Reportaje - ${topic} - ${date}`;
  if (intent === 'create_outline') return `Pauta - ${topic} - ${date}`;
  if (intent === 'create_minutes') return `Minuta - ${topic} - ${date}`;
  return `Documento Aester - ${topic} - ${date}`;
}

function inferDocsIntent(rawText = '') {
  const normalized = fold(rawText);
  if (/\b(reportaje|cronica)\b/.test(normalized)) return 'create_report_draft';
  if (/\b(pauta|outline|estructura)\b/.test(normalized)) return 'create_outline';
  if (/\b(minuta|acta)\b/.test(normalized)) return 'create_minutes';
  if (/\b(noticia|nota|borrador periodistico)\b/.test(normalized)) return 'create_news_draft';
  if (/\b(crea|crear|google docs|docs|documento)\b/.test(normalized)) return 'create_doc';
  return 'unknown';
}

function journalismStructure(topic = 'tema por definir') {
  return [
    `Titulo tentativo: ${titleCase(topic) || 'Tema por definir'}`,
    'Bajada:',
    'Lead:',
    'Contexto:',
    'Datos clave:',
    'Fuentes disponibles:',
    'Fuentes pendientes:',
    'Preguntas para entrevista:',
    'Proximos pasos:',
  ].join('\n');
}

export function isGoogleWorkspaceIntentLikely(message = '') {
  const text = fold(message);
  if (!text) return false;
  if (isGmailConfirmation(message)) return true;
  if (/\b(busca noticias|noticias de chile hoy|busca en internet|web search)\b/.test(text)) return false;
  return /\b(google drive|drive|google docs|docs|gmail|correo|email|mail|borrador|documento en drive|guarda en docs|fuentes y crea|pauta y un correo|redacta nota para rdn)\b/.test(text);
}

export function isGmailConfirmation(message = '') {
  const text = fold(message);
  return /^(si,? envialo|envialo|mandalo ahora|confirma envio|manda ese correo|si,? manda el correo|manda el correo)$/.test(text);
}

export function prepareGoogleToolIntent(input = {}) {
  const rawText = cleanText(input.rawText || input.message || input.text || input.query || '', 1500);
  const route = inferRoute(rawText, input.route);
  const query = extractTopic(rawText) || rawText;
  const docsIntent = inferDocsIntent(rawText);
  const recipientEmail = extractEmail(rawText);
  const recipientName = extractRecipientName(rawText);
  const subjectTopic = query.replace(recipientEmail, '').replace(recipientName, '').trim() || 'documentacion pendiente';

  return {
    chatId: input.chatId ?? input.message?.chat?.id ?? 5938605126,
    rawText,
    source: input.source || 'telegram',
    user: input.user || 'Luciano',
    route,
    intent: route === 'google_docs' ? docsIntent : route,
    query,
    title: input.title || deriveTitle(docsIntent, query),
    body: input.body || journalismStructure(query),
    recipientName,
    recipientEmail,
    subject: input.subject || `Sobre ${titleCase(subjectTopic) || 'documentacion pendiente'}`,
    needsConfirmation: route === 'gmail',
    status: 'prepared',
  };
}

async function readPendingStore() {
  try {
    const parsed = JSON.parse(await readFile(PENDING_PATH, 'utf8'));
    return { pendingActions: Array.isArray(parsed.pendingActions) ? parsed.pendingActions : [] };
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return { pendingActions: [] };
  }
}

async function writePendingStore(store) {
  await mkdir(path.dirname(PENDING_PATH), { recursive: true });
  const temp = `${PENDING_PATH}.tmp`;
  await writeFile(temp, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  await rename(temp, PENDING_PATH);
  return store;
}

export async function ensureGooglePendingStore() {
  const store = await readPendingStore();
  await writePendingStore(store);
  return { ok: true, path: PENDING_PATH, count: store.pendingActions.length };
}

async function getValidPendingAction(chatId) {
  const now = Date.now();
  const store = await readPendingStore();
  const valid = store.pendingActions.filter((action) => {
    if (String(action.chatId || '') !== String(chatId || '')) return false;
    if (action.status !== 'pending') return false;
    return Date.parse(action.expiresAt || 0) > now;
  });
  return valid.length === 1 ? valid[0] : null;
}

async function savePendingGoogleAction(action) {
  const store = await readPendingStore();
  const next = {
    id: action.id || randomUUID(),
    chatId: action.chatId ?? 5938605126,
    pendingAction: action.pendingAction || 'send_email_draft',
    draftId: action.draftId || '',
    recipient: action.recipient || '',
    subject: action.subject || '',
    createdAt: action.createdAt || new Date().toISOString(),
    expiresAt: action.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    status: 'pending',
  };
  store.pendingActions = store.pendingActions
    .filter((entry) => !(String(entry.chatId) === String(next.chatId) && entry.status === 'pending'))
    .concat(next);
  await writePendingStore(store);
  await savePendingAction({ ...next, actionType: next.pendingAction, payload: next }, { fallbackLocal: true }).catch(() => null);
  return next;
}

function response(payload = {}, text = '') {
  const telegramText = cleanText(text || payload.telegramText || payload.text || '', 4000);
  return {
    ok: payload.ok !== false,
    chatId: payload.chatId ?? 5938605126,
    route: payload.route || 'google_workspace',
    telegramText,
    text: telegramText,
    ...payload,
  };
}

async function handleDrive(intent) {
  await saveToolEvent({ route: 'google_drive', intent: 'search_files', payload: intent }, { fallbackLocal: true }).catch(() => null);
  if (!googleCredentialsConfigured()) {
    return response(intent, 'Mi rey, la rama de Google Drive ya esta lista, pero falta conectar la credencial de Google Drive en n8n.');
  }
  await saveDriveFileReference({ name: intent.query, metadata: { preparedOnly: true } }).catch(() => null);
  return response(intent, 'Google Drive esta configurado, pero la busqueda real debe quedar conectada con el nodo oficial de Google Drive en n8n.');
}

async function handleDocs(intent) {
  await saveToolEvent({ route: 'google_docs', intent: intent.intent, payload: intent }, { fallbackLocal: true }).catch(() => null);
  if (!googleCredentialsConfigured()) {
    return response(intent, [
      'Mi rey, Google Docs esta preparado, pero falta conectar la credencial de Google en n8n.',
      '',
      `Titulo preparado: ${intent.title}`,
      '',
      'Estructura:',
      intent.body,
    ].join('\n'));
  }
  await saveGoogleDocumentMetadata({ title: intent.title, purpose: intent.intent, metadata: { preparedOnly: true } }).catch(() => null);
  return response(intent, `Google Docs esta configurado, pero la creacion real debe quedar conectada con el nodo oficial de Google Docs en n8n.\n\nTitulo preparado: ${intent.title}`);
}

async function handleJournalism(intent) {
  await saveToolEvent({ route: 'journalism', intent: 'journalism_workflow', payload: intent }, { fallbackLocal: true }).catch(() => null);
  const wantsDocs = /\b(guarda|guardalo|google docs|docs)\b/.test(fold(intent.rawText));
  if (wantsDocs && !googleCredentialsConfigured()) {
    return response(intent, [
      'Prepare la estructura periodistica, mi rey, pero para guardarla en Google Docs falta conectar la credencial de Google en n8n.',
      '',
      intent.body,
    ].join('\n'));
  }
  return response(intent, [
    'Listo, mi rey. Te dejo una base periodistica para trabajar:',
    '',
    intent.body,
  ].join('\n'));
}

async function handleGmail(intent) {
  await saveToolEvent({ route: 'gmail', intent: 'draft_or_send', payload: intent }, { fallbackLocal: true }).catch(() => null);

  if (isGmailConfirmation(intent.rawText)) {
    const pending = await getValidPendingAction(intent.chatId);
    if (!pending) {
      return response(intent, 'Mi rey, no tengo un borrador pendiente valido para enviar. Prepara el correo primero y despues lo confirmamos.');
    }
    if (!hasGmailCredentials()) {
      return response(intent, 'Mi rey, encontre la confirmacion, pero Gmail esta preparado sin credencial conectada en n8n. No envie nada.');
    }
    return response(intent, 'Confirmacion recibida, pero el envio real debe pasar por el nodo oficial de Gmail en n8n. No envie nada desde el backend local.');
  }

  if (!intent.recipientEmail) {
    return response(intent, `Mi rey, puedo redactarlo, pero me falta el correo exacto de ${intent.recipientName || 'la persona destinataria'}. Dime el email para crear el borrador.`);
  }

  if (!hasGmailCredentials()) {
    return response(intent, [
      'Mi rey, Gmail esta preparado, pero falta conectar la credencial de Gmail en n8n.',
      '',
      'Borrador preparado:',
      `Para: ${intent.recipientEmail}`,
      `Asunto: ${intent.subject}`,
      `Vista previa: ${intent.query}`,
      '',
      'No envie nada.',
    ].join('\n'));
  }

  const pending = await savePendingGoogleAction({
    chatId: intent.chatId,
    recipient: intent.recipientEmail,
    subject: intent.subject,
    draftId: `prepared-${randomUUID()}`,
  });
  await saveGmailDraftMetadata({ draftId: pending.draftId, recipient: intent.recipientEmail, subject: intent.subject, status: 'prepared' }).catch(() => null);
  return response(intent, [
    'Listo, mi rey. Prepare el borrador:',
    '',
    `Para: ${intent.recipientEmail}`,
    `Asunto: ${intent.subject}`,
    `Vista previa: ${intent.query}`,
    '',
    'Quieres que lo envie?',
  ].join('\n'));
}

export async function handleGoogleWorkspaceMessage(input = {}) {
  await ensureGooglePendingStore();
  const intent = input.intent && input.route && input.query ? input : prepareGoogleToolIntent(input);
  if (intent.route === 'google_drive') return handleDrive(intent);
  if (intent.route === 'google_docs') return handleDocs(intent);
  if (intent.route === 'gmail') return handleGmail(intent);
  return handleJournalism(intent);
}
