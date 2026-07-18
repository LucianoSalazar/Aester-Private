import { readFile, rename, writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { assertTrustedLoopbackUrl } from '../../secure-gateway/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const DATA_ROOT = path.join(ROOT, 'data', 'aester', 'google_workspace');
const MAPPING_PATH = path.join(DATA_ROOT, 'drive_cloud_mapping.json');
const PENDING_PATH = path.join(DATA_ROOT, 'pending_cloud_sync.json');
const KNOWLEDGE_ROOT = path.join(DATA_ROOT, 'Aester Knowledge Center');
const INDEX_JSON = path.join(KNOWLEDGE_ROOT, '02_Knowledge', 'aester_knowledge_index.json');
const INDEX_MD = path.join(KNOWLEDGE_ROOT, '02_Knowledge', 'Aester Knowledge Index.md');

const FOLDERS = [
  '00_Inbox',
  '01_Memory',
  '02_Knowledge',
  '03_Sources',
  '04_Journalism',
  '05_Generated_Docs',
  '06_Downloads',
  '07_Finance',
  '08_Calendar',
  '09_Gmail_Drafts_Metadata',
  '10_Backups',
  '99_Logs',
];

function nowIso() {
  return new Date().toISOString();
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return fallback;
  }
}

async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(temp, file);
  return data;
}

const bridgeCircuit = { consecutiveFailures: 0, openUntil: 0, lastFailureAt: 0, lastSuccessAt: 0 };

function bridgeError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function googleBridgeCircuitStatus(now = Date.now()) {
  return {
    consecutiveFailures: bridgeCircuit.consecutiveFailures,
    open: bridgeCircuit.openUntil > now,
    openUntil: bridgeCircuit.openUntil ? new Date(bridgeCircuit.openUntil).toISOString() : '',
    lastFailureAt: bridgeCircuit.lastFailureAt ? new Date(bridgeCircuit.lastFailureAt).toISOString() : '',
    lastSuccessAt: bridgeCircuit.lastSuccessAt ? new Date(bridgeCircuit.lastSuccessAt).toISOString() : '',
  };
}

export function resetGoogleBridgeCircuit() {
  bridgeCircuit.consecutiveFailures = 0;
  bridgeCircuit.openUntil = 0;
  bridgeCircuit.lastFailureAt = 0;
  bridgeCircuit.lastSuccessAt = 0;
}

export async function callCloudBridge(payload, {
  timeoutMs = Number(process.env.AESTER_GOOGLE_BRIDGE_TIMEOUT_MS || 8000),
  fetchImpl = fetch,
  now = Date.now,
  url = process.env.AESTER_N8N_CLOUD_BRIDGE_URL || 'http://127.0.0.1:8787/internal/google',
  secret = process.env.AESTER_GATEWAY_SECRET || process.env.N8N_WEBHOOK_SECRET || '',
} = {}) {
  const timestamp = now();
  if (bridgeCircuit.openUntil > timestamp) throw bridgeError('GOOGLE_BRIDGE_CIRCUIT_OPEN', 'Google Bridge temporalmente pausado tras fallos consecutivos.');
  if (!secret || secret.length < 32) throw bridgeError('GOOGLE_BRIDGE_SECRET_MISSING', 'Falta autenticacion interna de Google Bridge.');
  const target = assertTrustedLoopbackUrl(url, { port: 8787, pathname: '/internal/google' });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Aester-Secret': secret },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'manual',
    });
    if (response.status >= 300 && response.status < 400) throw bridgeError('GOOGLE_BRIDGE_REDIRECT_REJECTED', 'Google Bridge intento redirigir la solicitud.');
    const text = (await response.text()).slice(0, 64 * 1024);
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    if (!response.ok) {
      throw bridgeError(`GOOGLE_BRIDGE_HTTP_${response.status}`, `Google Bridge respondio HTTP ${response.status}.`);
    }
    bridgeCircuit.consecutiveFailures = 0;
    bridgeCircuit.openUntil = 0;
    bridgeCircuit.lastSuccessAt = now();
    return json;
  } catch (error) {
    const failedAt = now();
    bridgeCircuit.consecutiveFailures += 1;
    bridgeCircuit.lastFailureAt = failedAt;
    if (bridgeCircuit.consecutiveFailures >= 3) bridgeCircuit.openUntil = failedAt + 30_000;
    if (error?.name === 'AbortError') throw bridgeError('GOOGLE_BRIDGE_TIMEOUT', `Google Bridge excedio ${timeoutMs} ms.`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function readDriveCloudMapping() {
  return readJson(MAPPING_PATH, {
    ok: false,
    rootFolderId: '',
    rootLink: '',
    folders: {},
    files: {},
    updatedAt: '',
  });
}

async function saveMapping(mapping) {
  mapping.updatedAt = nowIso();
  mapping.ok = Boolean(mapping.rootFolderId);
  return writeJsonAtomic(MAPPING_PATH, mapping);
}

export async function addPendingCloudSync(item = {}) {
  const store = await readJson(PENDING_PATH, { items: [] });
  const next = {
    id: item.id || randomUUID(),
    type: item.type || 'unknown',
    localPath: item.localPath || '',
    target: item.target || 'drive',
    status: 'pending',
    createdAt: item.createdAt || nowIso(),
    updatedAt: nowIso(),
    lastError: item.lastError || null,
    payload: item.payload || {},
  };
  store.items = Array.isArray(store.items) ? store.items.concat(next) : [next];
  await writeJsonAtomic(PENDING_PATH, store);
  return next;
}

export async function pendingCloudSyncStatus() {
  const store = await readJson(PENDING_PATH, { items: [] });
  return {
    path: PENDING_PATH,
    count: Array.isArray(store.items) ? store.items.filter((item) => item.status === 'pending').length : 0,
    items: Array.isArray(store.items) ? store.items : [],
  };
}

async function findFolder(name, parentId = '') {
  const result = await callCloudBridge({ operation: 'drive_search_folder', name, parentId });
  return result?.first || null;
}

async function createFolder(name, parentId = '') {
  return callCloudBridge({ operation: 'drive_create_folder', name, parentId });
}

async function ensureFolder(name, parentId = '') {
  const found = await findFolder(name, parentId);
  if (found?.id) {
    return {
      id: found.id,
      name: found.name || name,
      webViewLink: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      created: false,
    };
  }
  const created = await createFolder(name, parentId);
  if (!created?.id) throw new Error(`No se pudo crear carpeta Drive: ${name}`);
  return { ...created, created: true };
}

export async function ensureDriveCloudStructure() {
  const mapping = await readDriveCloudMapping();
  try {
    const root = await ensureFolder('Aester Knowledge Center');
    mapping.rootFolderId = root.id;
    mapping.rootLink = root.webViewLink || `https://drive.google.com/drive/folders/${root.id}`;
    mapping.folders = mapping.folders || {};
    mapping.folders.__root = root.id;

    for (const folder of FOLDERS) {
      const ensured = await ensureFolder(folder, root.id);
      mapping.folders[folder] = ensured.id;
      mapping.folderLinks = mapping.folderLinks || {};
      mapping.folderLinks[folder] = ensured.webViewLink || `https://drive.google.com/drive/folders/${ensured.id}`;
    }

    await saveMapping(mapping);
    return { ok: true, mapping };
  } catch (err) {
    await addPendingCloudSync({
      type: 'structure',
      target: 'drive',
      lastError: err.message,
      payload: { operation: 'ensure_structure' },
    });
    return { ok: false, mapping, error: err.message };
  }
}

function fileNameFromPath(localPath = '', fallback = 'aester-file.md') {
  return path.basename(localPath || fallback) || fallback;
}

async function readTextSafe(file) {
  return readFile(file, 'utf8');
}

async function syncIndexFiles(mapping) {
  const folders = mapping.folders || {};
  const knowledgeFolder = folders['02_Knowledge'];
  if (!knowledgeFolder) return { ok: false, reason: 'missing_knowledge_folder' };

  const files = mapping.files || {};
  const synced = {};
  for (const item of [
    { key: 'aester_knowledge_index_json', file: INDEX_JSON, name: 'aester_knowledge_index.json' },
    { key: 'aester_knowledge_index_md', file: INDEX_MD, name: 'Aester Knowledge Index.md' },
  ]) {
    const content = await readTextSafe(item.file);
    const existingId = files[item.key];
    const result = existingId
      ? await callCloudBridge({ operation: 'drive_update_text', fileId: existingId, fileName: item.name, content })
      : await callCloudBridge({ operation: 'drive_upload_text', parentId: knowledgeFolder, fileName: item.name, content });
    if (result?.id) {
      files[item.key] = result.id;
      synced[item.key] = result;
    }
  }
  mapping.files = files;
  await saveMapping(mapping);
  return { ok: true, synced };
}

export async function syncKnowledgeEntryToCloud(entry = {}, { localPath = '', folder = '02_Knowledge', type = 'note' } = {}) {
  const structure = await ensureDriveCloudStructure();
  if (!structure.ok) {
    await addPendingCloudSync({ type, localPath, target: 'drive', lastError: structure.error, payload: { entry, folder } });
    return { ok: false, pending: true, error: structure.error };
  }

  const mapping = structure.mapping;
  const parentId = mapping.folders?.[folder];
  if (!parentId) {
    const error = `No existe folder cloud mapping para ${folder}`;
    await addPendingCloudSync({ type, localPath, target: 'drive', lastError: error, payload: { entry, folder } });
    return { ok: false, pending: true, error };
  }

  try {
    const content = await readTextSafe(localPath);
    const uploaded = await callCloudBridge({
      operation: 'drive_upload_text',
      parentId,
      fileName: fileNameFromPath(localPath),
      content,
    });
    await syncIndexFiles(mapping);
    return { ok: Boolean(uploaded?.id), uploaded, mapping };
  } catch (err) {
    await addPendingCloudSync({ type, localPath, target: 'drive', lastError: err.message, payload: { entry, folder } });
    return { ok: false, pending: true, error: err.message };
  }
}

export async function createLiveDocInCloud({ title = '', content = '', folder = '05_Generated_Docs', localPath = '' } = {}) {
  const structure = await ensureDriveCloudStructure();
  if (!structure.ok) {
    await addPendingCloudSync({ type: 'doc', localPath, target: 'docs', lastError: structure.error, payload: { title, folder } });
    return { ok: false, pending: true, error: structure.error };
  }
  const folderId = structure.mapping.folders?.[folder] || structure.mapping.folders?.['05_Generated_Docs'];
  try {
    const result = await callCloudBridge({ operation: 'docs_create_live', folderId, title, content });
    return { ok: Boolean(result?.documentId), ...result };
  } catch (err) {
    await addPendingCloudSync({ type: 'doc', localPath, target: 'docs', lastError: err.message, payload: { title, folder } });
    return { ok: false, pending: true, error: err.message };
  }
}

function chileDateRange(raw = 'today') {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (String(raw).includes('tomorrow') || String(raw).includes('manana')) start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { timeMin: start.toISOString(), timeMax: end.toISOString() };
}

export async function listGoogleCalendar(rawText = '') {
  const range = chileDateRange(rawText);
  try {
    const result = await callCloudBridge({ operation: 'calendar_list', ...range });
    return { ok: true, ...result };
  } catch (err) {
    await addPendingCloudSync({ type: 'calendar', target: 'calendar', lastError: err.message, payload: { action: 'list', rawText } });
    return { ok: false, pending: true, error: err.message };
  }
}

export async function createGoogleCalendarEvent(event = {}) {
  try {
    const result = await callCloudBridge({
      operation: 'calendar_create',
      summary: event.title || event.summary || 'Evento Aester',
      start: event.start,
      end: event.end,
      description: event.description || 'Creado por Aester',
    });
    return { ok: Boolean(result?.eventId), ...result };
  } catch (err) {
    await addPendingCloudSync({ type: 'calendar', target: 'calendar', lastError: err.message, payload: event });
    return { ok: false, pending: true, error: err.message };
  }
}

export async function createGmailDraftCloud({ to = '', subject = '', message = '', pendingId = '' } = {}) {
  try {
    const result = await callCloudBridge({ operation: 'gmail_create_draft', to, subject, message });
    if (!result?.draftId) {
      const error = result?.error || 'Gmail no devolvio draftId desde n8n';
      await addPendingCloudSync({ type: 'gmail', target: 'gmail', lastError: error, payload: { to, subject, message, pendingId } });
      return { ok: false, pending: true, pendingId, error, ...result };
    }
    return { ok: Boolean(result?.draftId), pendingId, ...result };
  } catch (err) {
    await addPendingCloudSync({ type: 'gmail', target: 'gmail', lastError: err.message, payload: { to, subject, message, pendingId } });
    return { ok: false, pending: true, error: err.message };
  }
}

export async function sendGmailMessageCloud({ to = '', subject = '', message = '' } = {}) {
  try {
    const result = await callCloudBridge({ operation: 'gmail_send_message', to, subject, message });
    if (!result?.messageId) {
      const error = result?.error || 'Gmail no devolvio messageId desde n8n';
      await addPendingCloudSync({ type: 'gmail', target: 'gmail', lastError: error, payload: { to, subject, message } });
      return { ok: false, pending: true, error, ...result };
    }
    return { ok: Boolean(result?.messageId), ...result };
  } catch (err) {
    await addPendingCloudSync({ type: 'gmail', target: 'gmail', lastError: err.message, payload: { to, subject, message } });
    return { ok: false, pending: true, error: err.message };
  }
}
