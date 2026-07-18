import { appendFile, mkdir } from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const LOG_DIR = path.join(ROOT, 'data', 'aester', 'logs');
export const PERFORMANCE_LOG = path.join(LOG_DIR, 'performance.log');

function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function envNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export function performanceConfig() {
  const performanceMode = !envFlag('AESTER_PERFORMANCE_MODE', true) ? false : true;
  return {
    performanceMode,
    liteMode: envFlag('AESTER_LITE_MODE', performanceMode),
    memoryLimit: envNumber('AESTER_MEMORY_CONTEXT_LIMIT', performanceMode ? 4 : 7),
    premiumMemoryLimit: envNumber('AESTER_PREMIUM_MEMORY_LIMIT', performanceMode ? 3 : 6),
    promptContextChars: envNumber('AESTER_PROMPT_CONTEXT_CHARS', performanceMode ? 900 : 1700),
    premiumContextChars: envNumber('AESTER_PREMIUM_CONTEXT_CHARS', performanceMode ? 650 : 1200),
    ultraFastMode: envFlag('AESTER_ULTRA_FAST_MODE', true),
    ultraFastContextChars: envNumber('AESTER_ULTRA_FAST_CONTEXT_CHARS', 360),
    ultraFastMaxInputChars: envNumber('AESTER_ULTRA_FAST_MAX_INPUT_CHARS', 180),
    localOnlyFallback: envFlag('AESTER_LOCAL_ONLY_FALLBACK', true),
    localOnlyCooldownMs: envNumber('AESTER_LOCAL_ONLY_COOLDOWN_MS', 30000),
    verboseLogs: envFlag('AESTER_VERBOSE_LOGS', false),
    voice: {
      enabled: envFlag('AESTER_VOICE_ENABLED', true),
      voiceFirst: envFlag('AESTER_VOICE_FIRST', true),
      wakeWordEnabled: envFlag('AESTER_WAKE_WORD_ENABLED', true),
      autoGreeting: envFlag('AESTER_AUTO_GREETING', true),
      continuousListening: envFlag('AESTER_CONTINUOUS_LISTENING', false),
      silenceMode: envFlag('AESTER_SILENCE_MODE', false),
    },
  };
}

export function shouldUseDeepMemory(message = '', route = {}) {
  const cfg = performanceConfig();
  if (!cfg.performanceMode) return true;
  const text = String(message || '').toLowerCase();
  const mode = route?.data?.mode || '';
  if (String(message || '').length > 140) return true;
  if (['smart', 'research', 'journalist', 'technical', 'code', 'economy_money'].includes(mode)) return true;
  return /\b(memoria|recuerda|decision|proyecto|investiga|paper|noticia|reporte|analiza|codigo|debug|finanzas)\b/i.test(text);
}

export async function logPerformance(event, payload = {}, options = {}) {
  const cfg = performanceConfig();
  if (!cfg.verboseLogs && options.verbose) return;
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const mem = process.memoryUsage();
    const line = {
      ts: new Date().toISOString(),
      event,
      rss_mb: Math.round(mem.rss / 1024 / 1024),
      heap_mb: Math.round(mem.heapUsed / 1024 / 1024),
      free_ram_mb: Math.round(os.freemem() / 1024 / 1024),
      ...payload,
    };
    await appendFile(PERFORMANCE_LOG, `${JSON.stringify(line)}\n`, 'utf8');
  } catch {
    // Performance logging is diagnostic only.
  }
}

export async function measured(event, fn, payload = {}) {
  const started = Date.now();
  try {
    const result = await fn();
    await logPerformance(event, { ...payload, ok: true, elapsed_ms: Date.now() - started }, { verbose: true });
    return result;
  } catch (err) {
    await logPerformance(event, { ...payload, ok: false, elapsed_ms: Date.now() - started, error: err.message });
    throw err;
  }
}
