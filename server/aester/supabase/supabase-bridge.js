import { appendFile, mkdir, readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { getSupabaseConfig, publicSupabaseStatus, supabaseAuthHeaders } from './supabase-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_FALLBACK_DIR = path.join(ROOT, 'data', 'aester', 'supabase-fallback');

function fallbackDir() {
  return process.env.AESTER_SUPABASE_FALLBACK_DIR || DEFAULT_FALLBACK_DIR;
}

function cleanText(value = '', max = 500) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function redactSecrets(value) {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (/token|secret|password|key|authorization|credential/i.test(key)) {
      out[key] = '[redacted]';
    } else {
      out[key] = redactSecrets(entry);
    }
  }
  return out;
}

async function appendFallback(collection, payload, options = {}) {
  if (options.fallbackLocal === false) {
    return { ok: false, status: 'disabled', fallback: false, message: 'Supabase disabled; fallback local omitted by caller.' };
  }
  const dir = fallbackDir();
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${collection}.jsonl`);
  const line = JSON.stringify({
    createdAt: new Date().toISOString(),
    collection,
    payload: redactSecrets(payload),
  });
  await appendFile(file, `${line}\n`, 'utf8');
  return { ok: false, status: 'disabled', fallback: true, path: file, message: 'Supabase disabled; saved local fallback metadata.' };
}

function disabledResult(message) {
  return { ok: false, status: 'disabled', message };
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { text: cleanText(text, 800) };
  }
}

async function supabaseRequest(restPath, options = {}) {
  const config = getSupabaseConfig();
  if (!config.enabled) {
    return disabledResult(config.message);
  }

  const url = `${config.url}/rest/v1/${String(restPath || '').replace(/^\/+/, '')}`;
  try {
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers: {
        ...supabaseAuthHeaders({ serviceRole: options.serviceRole !== false, prefer: options.prefer || '' }),
        ...(options.headers || {}),
      },
      body: options.body == null ? undefined : JSON.stringify(redactSecrets(options.body)),
      signal: options.signal,
    });
    const payload = await parseResponse(response);
    if (!response.ok) {
      return {
        ok: false,
        status: 'error',
        httpStatus: response.status,
        message: cleanText(payload?.message || payload?.error || `Supabase HTTP ${response.status}`, 300),
        detail: cleanText(payload?.details || payload?.hint || '', 300),
      };
    }
    return { ok: true, status: 'ok', data: payload };
  } catch (err) {
    return { ok: false, status: 'error', message: cleanText(err.message || 'Supabase request failed', 300) };
  }
}

async function insertRow(table, row, collection, options = {}) {
  const config = getSupabaseConfig();
  if (!config.enabled) {
    return appendFallback(collection, row, options);
  }
  return supabaseRequest(table, {
    method: 'POST',
    body: row,
    prefer: 'return=representation',
  });
}

export async function getSupabaseStatus() {
  const config = getSupabaseConfig();
  if (!config.enabled) return publicSupabaseStatus({ connection: 'disabled', message: config.message });
  return publicSupabaseStatus({ connection: 'unknown', message: 'Supabase configurado; usa /api/supabase/test para probar conexion.' });
}

export async function testSupabaseConnection() {
  const config = getSupabaseConfig();
  if (!config.enabled) {
    return publicSupabaseStatus({ connection: 'disabled', message: config.message });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(`${config.url}/rest/v1/`, {
      method: 'GET',
      headers: supabaseAuthHeaders({ serviceRole: false }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return publicSupabaseStatus({ connection: 'error', message: `Supabase respondio HTTP ${response.status}.` });
    }
    return publicSupabaseStatus({ connection: 'ok', message: 'Conexion Supabase OK.' });
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return publicSupabaseStatus({
      connection: 'error',
      message: timedOut ? 'Supabase no respondio dentro del timeout.' : cleanText(err.message || 'No se pudo conectar a Supabase.', 300),
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function saveToolEvent(event = {}, options = {}) {
  const row = {
    user_id: event.userId || event.user_id || null,
    source: cleanText(event.source || 'aester', 80),
    tool_name: cleanText(event.toolName || event.tool_name || event.route || 'unknown', 120),
    intent: cleanText(event.intent || event.action || '', 160),
    payload: redactSecrets(event.payload || event.input || {}),
    result: redactSecrets(event.result || {}),
  };
  return insertRow('aester_tool_events', row, 'tool_events', options);
}

export async function saveFinanceExpense(expense = {}, options = {}) {
  const row = {
    id: /^[0-9a-f-]{36}$/i.test(String(expense.id || '')) ? expense.id : undefined,
    user_id: expense.userId || expense.user_id || null,
    date: expense.date || null,
    datetime: expense.datetime || expense.createdAt || new Date().toISOString(),
    amount: Number(expense.amount || 0),
    currency: cleanText(expense.currency || 'CLP', 12),
    category: cleanText(expense.category || 'otros', 80),
    description: cleanText(expense.description || '', 240),
    source: cleanText(expense.source || 'aester', 80),
  };
  Object.keys(row).forEach((key) => row[key] === undefined && delete row[key]);
  return insertRow('aester_finance_expenses', row, 'finance_expenses', options);
}

export async function listFinanceExpenses(userId = null, filters = {}) {
  const params = new URLSearchParams();
  params.set('select', '*');
  params.set('order', 'datetime.desc');
  params.set('limit', String(Math.min(Math.max(Number(filters.limit || 50), 1), 200)));
  if (userId) params.set('user_id', `eq.${userId}`);
  if (filters.date) params.set('date', `eq.${filters.date}`);
  return supabaseRequest(`aester_finance_expenses?${params.toString()}`, { method: 'GET' });
}

export async function savePendingAction(action = {}, options = {}) {
  const row = {
    user_id: action.userId || action.user_id || null,
    action_type: cleanText(action.actionType || action.pendingAction || action.action_type || 'pending_action', 120),
    payload: redactSecrets(action.payload || action),
    status: cleanText(action.status || 'pending', 40),
    expires_at: action.expiresAt || action.expires_at || null,
  };
  return insertRow('aester_pending_actions', row, 'pending_actions', options);
}

export async function getPendingAction(userId = null) {
  const config = getSupabaseConfig();
  if (!config.enabled) {
    const file = path.join(fallbackDir(), 'pending_actions.jsonl');
    try {
      const lines = (await readFile(file, 'utf8')).trim().split(/\r?\n/).filter(Boolean);
      const latest = lines.map((line) => JSON.parse(line)).reverse().find((entry) => {
        const payload = entry.payload || {};
        return (!userId || payload.userId === userId || payload.user_id === userId) && (payload.status || 'pending') === 'pending';
      });
      return latest ? { ok: true, status: 'fallback', action: latest.payload } : { ok: false, status: 'not_found', message: 'No pending fallback action found.' };
    } catch {
      return { ok: false, status: 'disabled', message: config.message };
    }
  }

  const params = new URLSearchParams();
  params.set('select', '*');
  params.set('status', 'eq.pending');
  params.set('expires_at', `gt.${new Date().toISOString()}`);
  params.set('order', 'created_at.desc');
  params.set('limit', '1');
  if (userId) params.set('user_id', `eq.${userId}`);
  const result = await supabaseRequest(`aester_pending_actions?${params.toString()}`);
  if (!result.ok) return result;
  return { ...result, action: Array.isArray(result.data) ? result.data[0] || null : null };
}

export async function saveGoogleDocumentMetadata(metadata = {}, options = {}) {
  const row = {
    user_id: metadata.userId || metadata.user_id || null,
    title: cleanText(metadata.title || '', 240),
    doc_id: cleanText(metadata.docId || metadata.doc_id || '', 160),
    url: cleanText(metadata.url || metadata.link || '', 500),
    purpose: cleanText(metadata.purpose || metadata.intent || '', 120),
    metadata: redactSecrets(metadata.metadata || metadata),
  };
  return insertRow('aester_google_docs', row, 'google_docs', options);
}

export async function saveGmailDraftMetadata(metadata = {}, options = {}) {
  const row = {
    user_id: metadata.userId || metadata.user_id || null,
    draft_id: cleanText(metadata.draftId || metadata.draft_id || '', 160),
    recipient: cleanText(metadata.recipient || metadata.recipientEmail || '', 240),
    subject: cleanText(metadata.subject || '', 240),
    status: cleanText(metadata.status || 'draft', 80),
    metadata: redactSecrets(metadata.metadata || metadata),
  };
  return insertRow('aester_gmail_drafts', row, 'gmail_drafts', options);
}

export async function saveDriveFileReference(metadata = {}, options = {}) {
  const row = {
    user_id: metadata.userId || metadata.user_id || null,
    file_id: cleanText(metadata.fileId || metadata.file_id || '', 160),
    name: cleanText(metadata.name || '', 240),
    mime_type: cleanText(metadata.mimeType || metadata.mime_type || '', 160),
    url: cleanText(metadata.url || metadata.link || '', 500),
    metadata: redactSecrets(metadata.metadata || metadata),
  };
  return insertRow('aester_drive_refs', row, 'drive_refs', options);
}
