import { appendFile, mkdir, readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { sanitizeForLog } from './secret_guard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const LOG_DIR = path.join(ROOT, 'data', 'aester', 'logs');
export const SECURITY_LOG = path.join(LOG_DIR, 'security.log');

let lastSecurityEvent = null;
let blockedActionsCount = 0;

export async function logSecurityEvent(event = {}) {
  const clean = sanitizeForLog({
    ts: new Date().toISOString(),
    module: event.module || 'security',
    action: event.action || 'unknown',
    decision: event.decision || 'info',
    level: event.level ?? null,
    risk: event.risk || '',
    summary: event.summary || '',
    metadata: event.metadata || {},
  });
  if (['deny', 'blocked'].includes(clean.decision)) blockedActionsCount += 1;
  lastSecurityEvent = clean;
  try {
    await mkdir(LOG_DIR, { recursive: true });
    await appendFile(SECURITY_LOG, `${JSON.stringify(clean)}\n`, 'utf8');
  } catch {
    // Security logging should never break Aester.
  }
  return clean;
}

export async function readLastSecurityEvent() {
  if (lastSecurityEvent) return lastSecurityEvent;
  try {
    const text = await readFile(SECURITY_LOG, 'utf8');
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    if (!lines.length) return null;
    lastSecurityEvent = JSON.parse(lines.at(-1));
    return lastSecurityEvent;
  } catch {
    return null;
  }
}

export async function securityCounters() {
  try {
    const text = await readFile(SECURITY_LOG, 'utf8');
    const persisted = text.trim().split(/\r?\n/).filter(Boolean).reduce((count, line) => {
      try {
        const item = JSON.parse(line);
        return ['deny', 'blocked'].includes(item.decision) ? count + 1 : count;
      } catch {
        return count;
      }
    }, 0);
    return { blockedActionsCount: Math.max(blockedActionsCount, persisted) };
  } catch {
    return { blockedActionsCount };
  }
}
