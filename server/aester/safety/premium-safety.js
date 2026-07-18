import { appendFile, mkdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const LOG_DIR = path.join(ROOT, 'data', 'aester', 'logs');
const SAFETY_LOG = path.join(LOG_DIR, 'premium_safety.log');

const routeSchema = z.object({
  kind: z.string().min(1).max(120),
  payload: z.any().optional(),
  confidence: z.number().optional(),
  data: z.record(z.string(), z.any()).optional(),
}).passthrough();

export function validatePremiumRoute(route) {
  const parsed = routeSchema.safeParse(route || {});
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues.map((issue) => issue.message).join('; '),
    };
  }
  return { ok: true, route: parsed.data };
}

export async function logPremiumSafetyEvent(event = {}) {
  await mkdir(LOG_DIR, { recursive: true });
  const line = JSON.stringify({ ...event, at: new Date().toISOString() });
  await appendFile(SAFETY_LOG, `${line}\n`, 'utf8');
}

export function requiresPremiumConfirmation(route) {
  const kind = String(route?.kind || '');
  return [
    'delete_memory',
    'delete_file',
    'move_file',
    'send_email',
    'run_command',
    'install_package',
  ].includes(kind);
}
