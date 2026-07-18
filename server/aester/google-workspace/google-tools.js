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
import {
  createLiveDoc,
  ensureKnowledgeRoot,
  handleCalendarIntent,
  knowledgeCenterStatus,
  saveKnowledgeNote,
  saveMemoryToDrive,
  saveSourceToDrive,
  searchKnowledgeCenter,
} from '../knowledge/drive-knowledge-center.js';
import {
  createGmailDraftCloud,
  createGoogleCalendarEvent,
  createLiveDocInCloud,
  googleBridgeCircuitStatus,
  listGoogleCalendar,
  pendingCloudSyncStatus,
  readDriveCloudMapping,
  sendGmailMessageCloud,
  syncKnowledgeEntryToCloud,
} from './google-cloud-sync.js';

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

function n8nGoogleCredentialsAudited() {
  return String(process.env.AESTER_N8N_GOOGLE_CREDENTIALS_VERIFIED || '').toLowerCase() === 'true';
}

function hasGmailCredentials() {
  return Boolean(process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || process.env.AESTER_GATEWAY_SECRET);
}

function inferRoute(rawText = '', explicitRoute = '') {
  const normalized = fold(rawText);
  const route = String(explicitRoute || '').toUpperCase();
  if (route.includes('DRIVE')) return 'google_drive';
  if (route.includes('DOC')) return 'google_docs';
  if (route.includes('GMAIL')) return 'gmail';
  if (route.includes('CALENDAR') || route.includes('AGENDA')) return 'google_calendar';
  if (route.includes('JOURNALISM')) return 'journalism';
  if (isGmailConfirmation(rawText)) return 'gmail';

  const combined = /(busca .*drive.*(crea|redacta|guarda)|fuentes.*(noticia|reportaje|pauta)|prepara.*pauta.*correo|convierte.*noticia)/.test(normalized);
  if (combined) return 'journalism';
  if (/\b(calendario|calendar|agenda|agendar|evento|reunion|recordatorio|recuerdame|deadline|plan semanal|bloque de estudio|organiza.*semana|organizame)\b/.test(normalized)) return 'google_calendar';
  if (/\b(gmail|correo|email|mail|borrador|envia un correo|manda un correo|responder correo)\b/.test(normalized)) return 'gmail';
  if (/\b(drive|google drive|knowledge center|centro de conocimiento|conocimiento|memoria de drive|guarda esto|guardar esto|archivo|archivos|pdf|documento en drive|carpeta|fuente|fuentes|presentacion|informe)\b/.test(normalized)) return 'google_drive';
  if (/\b(google docs|docs|crea un documento|crea un google docs|guarda en docs|escribe.*mientras|paso a paso|noticia|reportaje|pauta|minuta|borrador periodistico)\b/.test(normalized)) return 'google_docs';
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
  return /\b(google drive|drive|knowledge center|centro de conocimiento|memoria de drive|guarda esto|google docs|docs|gmail|correo|email|mail|borrador|calendario|calendar|agenda|agendar|evento|reunion|recordatorio|deadline|bloque de estudio|documento en drive|guarda en docs|fuentes y crea|pauta y un correo|redacta nota para rdn)\b/.test(text);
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
    user: input.user || 'local-user',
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
    message: action.message || '',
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
  const normalized = fold(intent.rawText || intent.query || '');
  const wantsMemory = /\b(memoria de drive|tu memoria|mi memoria|recuerda|guarda esto en tu memoria)\b/.test(normalized);
  const wantsSearch = /\b(busca|buscar|encuentra|consulta|conocimiento|knowledge)\b/.test(normalized) && !/\b(guarda|guardar)\b/.test(normalized);
  const wantsSources = /\b(fuente|fuentes|links|referencias|evidencia)\b/.test(normalized) && /\b(guarda|guardar)\b/.test(normalized);
  const wantsSave = /\b(guarda|guardar|anota|registra)\b/.test(normalized);

  await saveToolEvent({ route: 'google_drive', intent: 'search_files', payload: intent }, { fallbackLocal: true }).catch(() => null);
  await ensureKnowledgeRoot();

  if (wantsMemory) {
    const saved = await saveMemoryToDrive(intent.rawText || intent.query, intent.source || 'telegram');
    if (!saved.ok) return response({ ...intent, ok: false }, saved.message);
    const cloud = await syncKnowledgeEntryToCloud(saved.entry, { localPath: saved.path, folder: '01_Memory', type: 'memory' });
    await saveDriveFileReference({ name: saved.entry.title, path: saved.path, metadata: saved.entry }, { fallbackLocal: true }).catch(() => null);
    return response({ ...intent, knowledgeEntry: saved.entry, path: saved.path, cloud }, cloud.ok
      ? [
          'Listo, mi rey. Guarde esa memoria en tu Knowledge Center.',
          '',
          'Local: OK',
          'Google Drive: OK',
          `Link: ${cloud.uploaded?.webViewLink || cloud.uploaded?.link || ''}`,
        ].join('\n')
      : [
          'Lo guarde localmente, mi rey, pero Google Drive no respondio.',
          'No perdimos nada: queda pendiente de sincronizacion.',
          '',
          `Local: ${saved.path}`,
        ].join('\n'));
  }

  if (wantsSources) {
    const saved = await saveSourceToDrive(intent.rawText || intent.query, intent.source || 'telegram');
    if (!saved.ok) return response({ ...intent, ok: false }, saved.message);
    const cloud = await syncKnowledgeEntryToCloud(saved.entry, { localPath: saved.path, folder: '03_Sources', type: 'source' });
    await saveDriveFileReference({ name: saved.entry.title, path: saved.path, metadata: saved.entry }, { fallbackLocal: true }).catch(() => null);
    return response({ ...intent, knowledgeEntry: saved.entry, path: saved.path, cloud }, cloud.ok
      ? `Listo, mi rey. Guarde la fuente en Sources y sincronice Google Drive.\nLink: ${cloud.uploaded?.webViewLink || ''}`
      : 'Guarde la fuente localmente y quedo pendiente de sincronizacion con Google Drive.');
  }

  if (wantsSave) {
    const saved = await saveKnowledgeNote({
      rawText: intent.rawText || intent.query,
      title: intent.query,
      type: 'note',
      folder: '02_Knowledge',
      source: intent.source || 'telegram',
    });
    if (!saved.ok) return response({ ...intent, ok: false }, saved.message);
    const cloud = await syncKnowledgeEntryToCloud(saved.entry, { localPath: saved.path, folder: '02_Knowledge', type: 'note' });
    await saveDriveFileReference({ name: saved.entry.title, path: saved.path, metadata: saved.entry }, { fallbackLocal: true }).catch(() => null);
    return response({ ...intent, knowledgeEntry: saved.entry, path: saved.path, cloud }, cloud.ok
      ? `Listo, mi rey. Lo guarde en tu Knowledge Center y en Google Drive.\nLink: ${cloud.uploaded?.webViewLink || ''}`
      : 'Lo guarde localmente y quedo pendiente de sincronizacion con Google Drive.');
  }

  if (wantsSearch || normalized.includes('drive') || normalized.includes('conocimiento')) {
    const found = await searchKnowledgeCenter(intent.query || intent.rawText, 8);
    if (!found.matches.length) {
      return response({ ...intent, matches: [] }, 'Mi rey, busque en tu Knowledge Center y no encontre coincidencias todavia.');
    }
    const lines = found.matches.map((entry, index) => `${index + 1}. ${entry.title} (${entry.type})\n${entry.summary || entry.path || ''}`);
    return response({ ...intent, matches: found.matches }, ['Mi rey, encontre esto en tu Knowledge Center:', '', ...lines].join('\n'));
  }

  const status = await knowledgeCenterStatus();
  return response({ ...intent, status }, `Mi rey, el Knowledge Center esta listo con ${status.indexEntries} entradas indexadas.`);
}

async function handleDocs(intent) {
  await saveToolEvent({ route: 'google_docs', intent: intent.intent, payload: intent }, { fallbackLocal: true }).catch(() => null);
  const doc = await createLiveDoc({
    rawText: intent.rawText,
    title: intent.title,
    mode: intent.intent,
    source: intent.source || 'telegram',
    body: intent.body,
  });
  let content = '';
  try {
    content = await readFile(doc.path, 'utf8');
  } catch {
    content = intent.body || '';
  }
  const cloud = await createLiveDocInCloud({
    title: intent.title,
    content,
    folder: '05_Generated_Docs',
    localPath: doc.path,
  });
  await saveGoogleDocumentMetadata({ title: intent.title, purpose: intent.intent, path: doc.path, metadata: doc }, { fallbackLocal: true }).catch(() => null);
  return response({ ...intent, document: doc, path: doc.path, cloud }, cloud.ok
    ? [
        'Mi rey, ya cree el Google Docs y puedes verlo mientras escribo.',
        '',
        `Link: ${cloud.url || cloud.webViewLink || ''}`,
        '',
        'Voy a empezar con la estructura inicial.',
        'Fase 1 lista: estructura inicial.',
        'Fase 2 lista: lead/contexto base preparado.',
      ].join('\n')
    : [
        'Mi rey, cree el documento vivo local, pero Google Docs no respondio.',
        `Local: ${doc.localLink}`,
        'Queda pendiente de sincronizacion cloud.',
      ].join('\n'));
}

async function handleJournalism(intent) {
  await saveToolEvent({ route: 'journalism', intent: 'journalism_workflow', payload: intent }, { fallbackLocal: true }).catch(() => null);
  const wantsDocs = /\b(guarda|guardalo|google docs|docs)\b/.test(fold(intent.rawText));
  const wantsSources = /\b(fuente|fuentes|links|guarda las fuentes|guarda fuentes)\b/.test(fold(intent.rawText));
  if (wantsSources) {
    const saved = await saveSourceToDrive(intent.rawText || intent.query, intent.source || 'telegram');
    return response({ ...intent, sourceEntry: saved.entry }, [
      'Listo, mi rey. Guarde la base de fuentes en el Knowledge Center.',
      '',
      intent.body,
    ].join('\n'));
  }
  if (wantsDocs) {
    const doc = await createLiveDoc({
      rawText: intent.rawText,
      title: intent.title,
      mode: intent.intent,
      source: intent.source || 'telegram',
      body: intent.body,
    });
    let content = intent.body;
    try {
      content = await readFile(doc.path, 'utf8');
    } catch {}
    const cloud = await createLiveDocInCloud({ title: intent.title, content, folder: '04_Journalism', localPath: doc.path });
    await saveGoogleDocumentMetadata({ title: intent.title, purpose: intent.intent, path: doc.path, metadata: doc }, { fallbackLocal: true }).catch(() => null);
    return response({ ...intent, document: doc, cloud }, [
      'Listo, mi rey. Prepare el flujo periodistico y cree el documento vivo.',
      cloud.ok ? `Link: ${cloud.url || cloud.webViewLink || ''}` : `Link local: ${doc.localLink}`,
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

async function handleCalendar(intent) {
  await saveToolEvent({ route: 'google_calendar', intent: 'calendar_intelligence', payload: intent }, { fallbackLocal: true }).catch(() => null);
  const wantsRead = /\b(que tengo|agenda de|calendario de|mi agenda|hoy|manana|semana)\b/.test(fold(intent.rawText || intent.query));
  if (wantsRead && !/\b(agenda|agendar|crea|crear|programa|recuerdame|recordatorio)\b/.test(fold(intent.rawText || '').replace(/\bque tengo\b/g, ''))) {
    const cloudList = await listGoogleCalendar(intent.rawText || intent.query);
    if (cloudList.ok && Array.isArray(cloudList.events)) {
      const events = cloudList.events.slice(0, 10);
      const text = events.length
        ? ['Mi rey, en Google Calendar tienes esto:', '', ...events.map((event) => {
            const start = event.start?.dateTime || event.start?.date || '';
            return `- ${start} - ${event.summary || 'Evento sin titulo'}`;
          })].join('\n')
        : 'Mi rey, Google Calendar no muestra eventos para ese periodo.';
      return response({ ...intent, calendar: cloudList }, text);
    }
  }
  const result = await handleCalendarIntent(intent.rawText || intent.query, intent.source || 'telegram');
  if (result.action === 'event_created_local' && result.event) {
    const start = `${result.event.date}T${result.event.time}:00-04:00`;
    const endDate = new Date(start);
    endDate.setHours(endDate.getHours() + 1);
    const cloud = await createGoogleCalendarEvent({
      title: result.event.title,
      start,
      end: endDate.toISOString(),
      description: 'Creado por Aester desde Telegram/local.',
    });
    return response({ ...intent, calendar: result, cloud }, cloud.ok
      ? `Listo, mi rey. Cree el evento real en Google Calendar: ${result.event.title}\nLink: ${cloud.htmlLink || ''}`
      : `${result.text}\n\nGoogle Calendar no respondio; quedo pendiente de sincronizacion.`);
  }
  return response({ ...intent, calendar: result }, result.text);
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
    const sent = await sendGmailMessageCloud({ to: pending.recipient, subject: pending.subject, message: pending.message || pending.subject });
    return response({ ...intent, sent }, sent.ok
      ? 'Listo, mi rey. Envie el correo confirmado desde Gmail.'
      : 'Recibi la confirmacion, pero Gmail no respondio. No lo doy por enviado; quedo pendiente.');
  }

  if (!intent.recipientEmail) {
    return response(intent, `Mi rey, puedo redactarlo, pero me falta el correo exacto de ${intent.recipientName || 'la persona destinataria'}. Dime el email para crear el borrador.`);
  }

  const message = intent.query || `Mensaje preparado por Aester sobre ${intent.subject}`;
  const cloudDraft = await createGmailDraftCloud({
    to: intent.recipientEmail,
    subject: intent.subject,
    message,
  });
  const pending = await savePendingGoogleAction({
    chatId: intent.chatId,
    recipient: intent.recipientEmail,
    subject: intent.subject,
    message,
    draftId: cloudDraft.draftId || `prepared-${randomUUID()}`,
  });
  await saveGmailDraftMetadata({ draftId: pending.draftId, recipient: intent.recipientEmail, subject: intent.subject, status: cloudDraft.ok ? 'cloud_draft_created' : 'prepared_local_pending_cloud' }).catch(() => null);
  return response({ ...intent, cloudDraft }, [
    cloudDraft.ok ? 'Listo, mi rey. Cree el borrador real en Gmail:' : 'Prepare el borrador local, mi rey, pero Gmail no respondio:',
    '',
    `Para: ${intent.recipientEmail}`,
    `Asunto: ${intent.subject}`,
    `Vista previa: ${message}`,
    cloudDraft.ok ? `Draft ID: ${cloudDraft.draftId}` : 'Estado: pendiente de sincronizacion',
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
  if (intent.route === 'google_calendar') return handleCalendar(intent);
  return handleJournalism(intent);
}

export async function googleWorkspaceStatus() {
  const pending = await ensureGooglePendingStore();
  const knowledge = await knowledgeCenterStatus();
  const cloudPending = await pendingCloudSyncStatus();
  const cloudMapping = await readDriveCloudMapping();
  return {
    ok: true,
    route: 'google_workspace',
    credentials: {
      googleConfigured: googleCredentialsConfigured(),
      gmailConfigured: hasGmailCredentials(),
      n8nGoogleCredentials: n8nGoogleCredentialsAudited() ? 'verified_by_real_operation' : (process.env.AESTER_GATEWAY_SECRET ? 'configured_but_not_verified' : 'missing_or_not_verified'),
      realGoogleExecution: googleCredentialsConfigured() ? 'backend_env' : 'via_n8n_workflow_or_local_mirror_pending_sync',
    },
    knowledgeCenter: knowledge,
    cloud: {
      bridgeUrl: process.env.AESTER_N8N_CLOUD_BRIDGE_URL || 'http://127.0.0.1:8787/internal/google',
      circuit: googleBridgeCircuitStatus(),
      drive: cloudMapping.ok ? 'mapping_ready' : 'not_initialized_or_pending',
      mapping: cloudMapping,
      pending: cloudPending,
    },
    pendingActions: pending,
  };
}
