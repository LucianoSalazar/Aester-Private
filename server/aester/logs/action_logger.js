import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(path.join(__dirname, '..', '..', '..'));
const LOG_DIR = path.join(ROOT, 'server', 'aester', 'logs');
export const ACTION_HISTORY_FILE = path.join(LOG_DIR, 'action_history.json');
const MAX_HISTORY = 500;

function safeValue(value = '', max = 220, options = {}) {
  const redactTokens = options.redactTokens !== false;
  let text = String(value || '');
  if (redactTokens) text = text.replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[redacted]');
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanRecord(event = {}) {
  return {
    ts: new Date().toISOString(),
    action: safeValue(event.action || 'unknown', 80, { redactTokens: false }),
    ok: Boolean(event.ok),
    state: safeValue(event.state || (event.ok ? 'success' : 'error'), 80, { redactTokens: false }),
    message: safeValue(event.message || '', 260),
    path: safeValue(event.path || '', 260),
    action_type: safeValue(event.action_type || '', 80, { redactTokens: false }),
    platform: safeValue(event.platform || '', 80, { redactTokens: false }),
    query: safeValue(event.query || '', 180),
    result: safeValue(event.result || event.state || '', 80, { redactTokens: false }),
    fallback_used: Boolean(event.fallback_used),
    opened_url_or_uri: safeValue(event.opened_url_or_uri || '', 260),
    requires_confirmation: Boolean(event.requires_confirmation),
    error_code: safeValue(event.error_code || '', 80),
  };
}

async function readHistory() {
  try {
    const text = await readFile(ACTION_HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function logAction(event = {}) {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const history = await readHistory();
    history.unshift(cleanRecord(event));
    await writeFile(ACTION_HISTORY_FILE, JSON.stringify(history.slice(0, MAX_HISTORY), null, 2), 'utf8');
  } catch {
    // Action logging must never break the desktop app.
  }
}

export async function readActionHistory(limit = 50) {
  const history = await readHistory();
  return history.slice(0, Math.max(1, Math.min(Number(limit) || 50, MAX_HISTORY)));
}
