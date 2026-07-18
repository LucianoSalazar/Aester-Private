import { appendFile, mkdir } from 'fs/promises';
import path from 'path';

const LOG_DIR = path.join(process.cwd(), 'data', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'aester-modules.jsonl');

export async function logModuleEvent(type, payload = {}) {
  const entry = {
    at: new Date().toISOString(),
    type,
    ...payload,
  };
  try {
    await mkdir(LOG_DIR, { recursive: true });
    await appendFile(LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (error) {
    console.warn('[AESTER_MODULE_LOG]', type, error?.message || error);
  }
}

export function publicError(error, fallback = 'Servicio no disponible.') {
  const message = String(error?.message || error || fallback).replace(/\s+/g, ' ').trim();
  return message.slice(0, 220);
}
