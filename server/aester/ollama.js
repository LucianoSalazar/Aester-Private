import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const LOG_DIR = path.join(ROOT, 'data', 'aester', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'ollama.log');
const SAFE_MODE_LOG_FILE = path.join(LOG_DIR, 'ollama_safe_mode.log');
const CHAT_STABILITY_LOG_FILE = path.join(LOG_DIR, 'chat_stability.log');

export const DEFAULT_OLLAMA_CONFIG = {
  host: '127.0.0.1',
  port: 11434,
  safe_mode: true,
  default_model: 'qwen2.5:1.5b',
  fast_model: '',
  deep_model: 'qwen2.5:3b',
  primary_model: 'qwen2.5:1.5b',
  fallback_models: ['phi3:mini', 'qwen2.5:3b'],
  compatibility_models: ['qwen2.5-coder:3b', 'aester-fast'],
  timeout_seconds: 25,
  fast_timeout_ms: 18000,
  normal_timeout_ms: 25000,
  deep_timeout_ms: 45000,
  first_token_timeout_ms: 18000,
  list_timeout_seconds: 4,
  health_timeout_ms: 2500,
  health_cache_ms: 15000,
  local_only_fallback: true,
  local_only_cooldown_ms: 30000,
  max_fallback_attempts: 1,
  keep_alive: '5m',
  num_ctx: 1024,
  num_predict: 120,
  temperature: 0.7,
  top_p: 0.9,
  top_k: 40,
  repeat_penalty: 1.08,
  seed: 42,
};

let healthCache = null;
let activeGeneration = null;
let generationBusy = false;
let activeAbortController = null;
let activeRequest = null;
let activeReader = null;
let safeModeLastState = '';
let localOnlyUntil = 0;
let localOnlyReason = '';

const LOCAL_ONLY_MESSAGE = 'El motor local esta lento. Puedo seguir en modo rapido mientras lo revisamos.';

export function getOllamaConfig(overrides = {}) {
  const fallbackFromEnv = process.env.AESTER_OLLAMA_FALLBACKS
    ? process.env.AESTER_OLLAMA_FALLBACKS.split(',').map((item) => item.trim()).filter(Boolean)
    : DEFAULT_OLLAMA_CONFIG.fallback_models;
  const compatibilityFromEnv = process.env.AESTER_OLLAMA_COMPAT_MODELS
    ? process.env.AESTER_OLLAMA_COMPAT_MODELS.split(',').map((item) => item.trim()).filter(Boolean)
    : DEFAULT_OLLAMA_CONFIG.compatibility_models;

  const defaultModel = process.env.AESTER_DEFAULT_MODEL
    || process.env.AESTER_OLLAMA_MODEL
    || DEFAULT_OLLAMA_CONFIG.default_model;
  const fastModel = process.env.AESTER_FAST_MODEL || DEFAULT_OLLAMA_CONFIG.fast_model;
  const deepModel = process.env.AESTER_DEEP_MODEL || DEFAULT_OLLAMA_CONFIG.deep_model;
  const endpoint = parseOllamaEndpoint(
    process.env.AESTER_OLLAMA_HOST || process.env.OLLAMA_HOST || process.env.OLLAMA_HOSTNAME,
    process.env.OLLAMA_PORT || process.env.AESTER_OLLAMA_PORT
  );
  const normalizedOverrides = { ...overrides };
  if ('host' in normalizedOverrides || 'port' in normalizedOverrides) {
    const overrideEndpoint = parseOllamaEndpoint(normalizedOverrides.host, normalizedOverrides.port);
    normalizedOverrides.host = overrideEndpoint.host;
    normalizedOverrides.port = overrideEndpoint.port;
  }

  return {
    ...DEFAULT_OLLAMA_CONFIG,
    safe_mode: parseBoolean(process.env.AESTER_OLLAMA_SAFE_MODE, DEFAULT_OLLAMA_CONFIG.safe_mode),
    host: endpoint.host,
    port: endpoint.port,
    default_model: defaultModel,
    fast_model: fastModel,
    deep_model: deepModel,
    primary_model: defaultModel,
    fallback_models: fallbackFromEnv,
    compatibility_models: compatibilityFromEnv,
    timeout_seconds: Number(process.env.AESTER_OLLAMA_TIMEOUT || DEFAULT_OLLAMA_CONFIG.timeout_seconds),
    fast_timeout_ms: Number(process.env.AESTER_FAST_TIMEOUT_MS || DEFAULT_OLLAMA_CONFIG.fast_timeout_ms),
    normal_timeout_ms: Number(process.env.AESTER_NORMAL_TIMEOUT_MS || DEFAULT_OLLAMA_CONFIG.normal_timeout_ms),
    deep_timeout_ms: Number(process.env.AESTER_DEEP_TIMEOUT_MS || DEFAULT_OLLAMA_CONFIG.deep_timeout_ms),
    first_token_timeout_ms: Number(process.env.AESTER_OLLAMA_FIRST_TOKEN_TIMEOUT_MS || DEFAULT_OLLAMA_CONFIG.first_token_timeout_ms),
    health_timeout_ms: Number(process.env.AESTER_OLLAMA_HEALTH_TIMEOUT_MS || DEFAULT_OLLAMA_CONFIG.health_timeout_ms),
    health_cache_ms: Number(process.env.AESTER_OLLAMA_HEALTH_CACHE_MS || DEFAULT_OLLAMA_CONFIG.health_cache_ms),
    local_only_fallback: parseBoolean(process.env.AESTER_LOCAL_ONLY_FALLBACK, DEFAULT_OLLAMA_CONFIG.local_only_fallback),
    local_only_cooldown_ms: Number(process.env.AESTER_LOCAL_ONLY_COOLDOWN_MS || DEFAULT_OLLAMA_CONFIG.local_only_cooldown_ms),
    max_fallback_attempts: Number(process.env.AESTER_OLLAMA_MAX_ATTEMPTS || DEFAULT_OLLAMA_CONFIG.max_fallback_attempts),
    num_ctx: Number(process.env.AESTER_OLLAMA_NUM_CTX || DEFAULT_OLLAMA_CONFIG.num_ctx),
    num_predict: Number(process.env.AESTER_OLLAMA_NUM_PREDICT || DEFAULT_OLLAMA_CONFIG.num_predict),
    temperature: Number(process.env.AESTER_OLLAMA_TEMPERATURE || DEFAULT_OLLAMA_CONFIG.temperature),
    top_p: Number(process.env.AESTER_OLLAMA_TOP_P || DEFAULT_OLLAMA_CONFIG.top_p),
    top_k: Number(process.env.AESTER_OLLAMA_TOP_K || DEFAULT_OLLAMA_CONFIG.top_k),
    repeat_penalty: Number(process.env.AESTER_OLLAMA_REPEAT_PENALTY || DEFAULT_OLLAMA_CONFIG.repeat_penalty),
    seed: Number(process.env.AESTER_OLLAMA_SEED || DEFAULT_OLLAMA_CONFIG.seed),
    keep_alive: process.env.AESTER_OLLAMA_KEEP_ALIVE || DEFAULT_OLLAMA_CONFIG.keep_alive,
    ...normalizedOverrides,
  };
}

function parseOllamaEndpoint(hostValue, portValue) {
  const fallback = {
    host: DEFAULT_OLLAMA_CONFIG.host,
    port: Number(portValue || DEFAULT_OLLAMA_CONFIG.port),
  };
  const raw = String(hostValue || '').trim();
  if (!raw) return fallback;

  try {
    const url = new URL(raw.startsWith('http://') || raw.startsWith('https://') ? raw : `http://${raw}`);
    return {
      host: url.hostname || fallback.host,
      port: Number(portValue || url.port || fallback.port),
    };
  } catch {
    return {
      host: raw.replace(/^https?:\/\//, '').split(':')[0] || fallback.host,
      port: Number(portValue || fallback.port),
    };
  }
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function baseUrl(config = {}) {
  const merged = getOllamaConfig(config);
  return `http://${merged.host}:${merged.port}`;
}

function clampTimeoutMs(value, fallback = 25000) {
  return Math.min(180000, Math.max(1000, Number(value || fallback) || fallback));
}

function timeoutSignal(seconds) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, seconds) * 1000);
  return { signal: controller.signal, cancel: () => clearTimeout(timer) };
}

function localOnlyState(config = {}) {
  const now = Date.now();
  const active = Boolean(config.local_only_fallback && localOnlyUntil > now);
  return {
    active,
    reason: active ? localOnlyReason : '',
    until: active ? new Date(localOnlyUntil).toISOString() : '',
    remaining_ms: active ? localOnlyUntil - now : 0,
  };
}

async function markLocalOnly(config = {}, reason = 'ollama_slow', payload = {}) {
  if (!config.local_only_fallback) return;
  const cooldown = Math.max(5000, Number(config.local_only_cooldown_ms) || 30000);
  localOnlyUntil = Date.now() + cooldown;
  localOnlyReason = reason;
  healthCache = null;
  await logOllama('local_only.enabled', { reason, cooldown_ms: cooldown, ...payload });
  if (config.safe_mode) {
    await logSafeMode('local_only.enabled', { reason, cooldown_ms: cooldown, fallback: true, ...payload });
  }
}

function localOnlyFallbackResult(config, profile, model, extra = {}) {
  const state = localOnlyState(config);
  return {
    ok: false,
    text: '',
    model: model || config.default_model,
    provider: 'LOCAL',
    error_type: 'ollama_local_only',
    error: LOCAL_ONLY_MESSAGE,
    installed_models: [],
    attempted_models: [],
    fallback_used: true,
    diagnostics: {
      safe_mode: config.safe_mode,
      ollama_connected: false,
      local_only_fallback: true,
      local_only_active: state.active,
      local_only_until: state.until,
      local_only_remaining_ms: state.remaining_ms,
      local_only_reason: state.reason,
      profile,
      ...extra,
    },
  };
}

function generationTimeoutSignal(config) {
  const controller = new AbortController();
  let firstTokenSeen = false;
  let timer = null;
  const arm = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), Math.max(1000, Number(ms) || 18000));
  };
  arm(config.first_token_timeout_ms || config.timeout_seconds * 1000);
  return {
    signal: controller.signal,
    markToken: () => {
      if (firstTokenSeen) return;
      firstTokenSeen = true;
      arm(Math.max(config.timeout_seconds * 1000, 30000));
    },
    firstTokenSeen: () => firstTokenSeen,
    cancel: () => clearTimeout(timer),
  };
}

function withDeadline(promise, ms, message) {
  let timer = null;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(message);
      error.type = 'ollama_offline';
      reject(error);
    }, Math.max(500, Number(ms) || 2500));
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function canonical(model) {
  return String(model || '').endsWith(':latest') ? String(model).slice(0, -7) : String(model || '');
}

function modelMatches(requested, installedName) {
  const req = canonical(requested);
  const got = canonical(installedName);
  return got === req || got === `${req}:latest`;
}

function isInstalled(model, installed) {
  return installed.some((item) => modelMatches(model, item));
}

function installedNameFor(model, installed) {
  return installed.find((item) => modelMatches(model, item)) || model;
}

function uniqueModels(models) {
  const seen = new Set();
  return models.filter((model) => {
    const key = canonical(model);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function modelSpeedScore(model) {
  const lower = foldModelName(model);
  const size = lower.match(/(\d+(?:\.\d+)?)\s*b/);
  let score = size ? Number(size[1]) * 100 : 260;
  if (/\bfast\b|tiny|nano/.test(lower)) score -= 120;
  if (/mini|small|lite/.test(lower)) score -= 70;
  if (/coder|code/.test(lower)) score += 35;
  if (/qwen2\.5:1\.5b/.test(lower)) score -= 80;
  return score;
}

function foldModelName(model) {
  return String(model || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function fastestInstalledModels(installed, excluded = []) {
  const excludedKeys = new Set(excluded.map(canonical).filter(Boolean));
  return [...installed]
    .filter((model) => !excludedKeys.has(canonical(model)))
    .sort((a, b) => modelSpeedScore(a) - modelSpeedScore(b));
}

function modelProfile(mode, voiceMode = false) {
  if (voiceMode || mode === 'brief') return 'fast';
  if (['code', 'smart', 'research', 'technical'].includes(mode)) return 'deep';
  return 'normal';
}

function timeoutSecondsForProfile(profile, config) {
  const ms = profile === 'deep'
    ? config.deep_timeout_ms
    : profile === 'fast'
      ? config.fast_timeout_ms
      : config.normal_timeout_ms;
  return Math.max(1, Math.round(Number(ms || config.timeout_seconds * 1000) / 1000));
}

async function logOllama(event, payload = {}) {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...payload });
    await writeFile(LOG_FILE, `${line}\n`, { flag: 'a' });
  } catch {
    // Logging must never break chat.
  }
}

async function logChatStability(payload = {}) {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const safe = {
      request_id: payload.request_id || '',
      timestamp: new Date().toISOString(),
      endpoint: payload.endpoint || 'ollama',
      model: payload.model || '',
      provider: payload.provider || 'ollama',
      started: payload.started || '',
      first_token_ms: payload.first_token_ms ?? null,
      total_ms: payload.total_ms ?? 0,
      success: Boolean(payload.success),
      error_type: payload.error_type || '',
      timeout: Boolean(payload.timeout),
      cleanup_complete: Boolean(payload.cleanup_complete),
      generationBusy_final: Boolean(generationBusy),
      activeGeneration_final: activeGeneration ? activeGeneration.id : null,
      activeAbortController_final: activeAbortController ? 'active' : null,
    };
    await writeFile(CHAT_STABILITY_LOG_FILE, `${JSON.stringify(safe)}\n`, { flag: 'a' });
  } catch {
    // Stability logging must never affect chat.
  }
}

function shortError(err) {
  const text = String(err?.message || err || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'error desconocido';
  if (text.includes('aborted') || text.includes('AbortError')) return 'timeout';
  if (text.includes('fetch failed')) return 'fetch failed';
  return text.slice(0, 180);
}

async function logSafeMode(event, payload = {}) {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...payload });
    await writeFile(SAFE_MODE_LOG_FILE, `${line}\n`, { flag: 'a' });
  } catch {
    // Safe Mode logging must never affect chat.
  }
}

function classifyGenerateError(err, timedOut = false) {
  const text = String(err?.message || err || '').toLowerCase();
  if (timedOut || err?.name === 'AbortError') return 'timeout';
  if (err?.type) return err.type;
  if (text.includes('fetch failed') || text.includes('econnrefused') || text.includes('network')) return 'network';
  if (text.includes('aborted')) return 'abort';
  return 'unknown';
}

function shouldAppendNoThink(model = '') {
  return /\bqwen3\b|aester-smart/i.test(String(model || ''));
}

function chatMessages(prompt = '', system = '', model = '', historyMessages = []) {
  const messages = [];
  const cleanSystem = String(system || '').trim();
  let userContent = String(prompt || '');
  if (shouldAppendNoThink(model) && !/\/no_think\b/i.test(userContent)) {
    userContent = `${userContent}\n\n/no_think`;
  }
  if (cleanSystem) messages.push({ role: 'system', content: cleanSystem });
  for (const item of Array.isArray(historyMessages) ? historyMessages.slice(-2) : []) {
    if (!['user', 'assistant'].includes(item?.role)) continue;
    const content = String(item?.content || '').trim();
    if (!content) continue;
    messages.push({ role: item.role, content: content.slice(0, 100) });
  }
  messages.push({ role: 'user', content: userContent });
  return messages;
}

function messageContent(item = {}) {
  return String(item?.message?.content || '');
}

function messageThinkingLength(item = {}) {
  return String(item?.message?.thinking || '').length;
}

function briefGenerateError(errorType) {
  if (errorType === 'timeout') return LOCAL_ONLY_MESSAGE;
  if (errorType === 'network') return 'Ollama no esta activo. Abre Ollama o ejecuta `ollama serve`, y luego vuelve a intentar.';
  if (errorType === 'busy') return 'Estoy terminando una respuesta anterior. Puedo seguir en modo rapido.';
  if (errorType === 'model_not_installed') return 'Modelo local no instalado.';
  return 'El motor local no pudo completar la respuesta. Puedo seguir en modo rapido.';
}

export function getGenerationState() {
  return {
    generationBusy,
    activeGeneration: activeGeneration ? { ...activeGeneration } : null,
    activeRequest: activeRequest ? { ...activeRequest } : null,
    activeAbortController: Boolean(activeAbortController),
    activeReader: Boolean(activeReader),
    localOnly: localOnlyState(getOllamaConfig()),
    logFile: CHAT_STABILITY_LOG_FILE,
  };
}

async function logSafeState(state, payload = {}) {
  if (safeModeLastState === state) return;
  safeModeLastState = state;
  await logSafeMode('health.state', { state, ...payload });
}

function candidateModels(mode, requested, config, installed, voiceMode = false) {
  const c = getOllamaConfig(config);
  const requestedModel = requested && !['auto', 'default'].includes(requested) ? [requested] : [];
  const profile = modelProfile(mode, voiceMode);
  const deepCandidates = profile === 'deep'
    ? [c.deep_model, mode === 'code' ? 'qwen2.5-coder:3b' : null]
    : [];
  const fastCandidates = profile === 'fast' && c.fast_model ? [c.fast_model] : [];
  const fastInstalled = profile === 'deep'
    ? fastestInstalledModels(installed)
    : fastestInstalledModels(installed, [c.deep_model]);
  const deepLastResort = profile === 'deep' ? [] : [c.deep_model];
  const configuredFallbacks = profile === 'deep'
    ? c.fallback_models
    : c.fallback_models.filter((item) => canonical(item) !== canonical(c.deep_model));
  const models = uniqueModels([
    ...requestedModel,
    ...fastCandidates,
    ...deepCandidates,
    c.default_model,
    c.primary_model,
    ...configuredFallbacks,
    ...fastInstalled,
    ...c.compatibility_models,
    ...deepLastResort,
  ].filter(Boolean));
  return models.map((model) => installedNameFor(model, installed));
}

export async function listOllamaModels(config = {}) {
  const merged = getOllamaConfig(config);
  const timer = timeoutSignal(merged.list_timeout_seconds);
  try {
    const res = await fetch(`${baseUrl(merged)}/api/tags`, { signal: timer.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return (data.models || [])
      .map((model) => model.name || model.model)
      .filter(Boolean)
      .filter((model) => !String(model).includes(':cloud'))
      .sort();
  } finally {
    timer.cancel();
  }
}

async function unloadOtherModels(selectedModel, config = {}) {
  const merged = getOllamaConfig(config);
  const timer = timeoutSignal(3);
  try {
    const response = await fetch(`${baseUrl(merged)}/api/ps`, { signal: timer.signal });
    if (!response.ok) return;
    const data = await response.json();
    const loaded = (data.models || [])
      .map((item) => item.name || item.model)
      .filter((name) => name && canonical(name) !== canonical(selectedModel));
    for (const model of loaded) {
      const unloadTimer = timeoutSignal(3);
      try {
        await fetch(`${baseUrl(merged)}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: unloadTimer.signal,
          body: JSON.stringify({ model, prompt: '', stream: false, keep_alive: 0 }),
        });
        await logOllama('model.unloaded_for_switch', { model, selected_model: selectedModel });
      } catch {
        // The generation timeout still protects the request if unloading is unavailable.
      } finally {
        unloadTimer.cancel();
      }
    }
  } catch {
    // Model switching remains best-effort for older Ollama versions.
  } finally {
    timer.cancel();
  }
}

export async function safeGenerate({
  prompt,
  system = '',
  model,
  options = {},
  config = {},
  onToken,
  stream = true,
  timeoutMs,
  endpoint = 'safeGenerate',
  requestId = '',
  historyMessages = [],
} = {}) {
  const merged = getOllamaConfig(config);
  const selectedModel = model || merged.default_model;
  const finalTimeoutMs = clampTimeoutMs(timeoutMs || config.timeout_ms || config.timeoutMs || (merged.timeout_seconds * 1000));
  const generationId = requestId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const started = Date.now();
  let text = '';
  let firstTokenMs = null;
  let timeoutHandle = null;
  let reader = null;
  let timedOut = false;
  let streamClosedCleanly = false;
  let cleanupComplete = false;
  let finalSuccess = false;
  let finalErrorType = '';
  let ignoredThinkingChars = 0;

  if (generationBusy || activeGeneration || activeAbortController) {
    await logChatStability({
      request_id: generationId,
      endpoint,
      model: selectedModel,
      started: new Date(started).toISOString(),
      total_ms: 0,
      success: false,
      error_type: 'busy',
      timeout: false,
      cleanup_complete: true,
    });
    return {
      ok: false,
      text: '',
      model: selectedModel,
      provider: 'OLLAMA',
      elapsed: 0,
      first_token_ms: null,
      error_type: 'busy',
      error: briefGenerateError('busy'),
      metrics: {
        total_duration_ms: 0,
        time_to_first_token_ms: 0,
        tokens_estimated: 0,
        tokens_per_second: 0,
        timeout_ms: finalTimeoutMs,
        stream_closed_cleanly: false,
        state_cleaned: true,
      },
    };
  }

  const controller = new AbortController();
  generationBusy = true;
  activeAbortController = controller;
  activeGeneration = {
    id: generationId,
    model: selectedModel,
    started_at: started,
    endpoint,
  };
  activeRequest = { id: generationId, endpoint, model: selectedModel };

  try {
    timeoutHandle = setTimeout(() => {
      timedOut = true;
      try {
        controller.abort();
      } catch {
        // Abort best-effort.
      }
    }, finalTimeoutMs);

    await logOllama('safe_generate.start', { model: selectedModel, endpoint: 'api/chat', think: false, num_ctx: options.num_ctx, num_predict: options.num_predict, timeout_ms: finalTimeoutMs });
    if (merged.safe_mode) {
      await logSafeMode('safe_generate.start', {
        model: selectedModel,
        timeout_seconds: merged.timeout_seconds,
        timeout_ms: finalTimeoutMs,
        num_ctx: options.num_ctx,
        num_predict: options.num_predict,
      });
    }
    const res = await fetch(`${baseUrl(merged)}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: selectedModel,
        messages: chatMessages(prompt, system, selectedModel, historyMessages),
        think: false,
        stream: Boolean(stream),
        keep_alive: merged.keep_alive,
        options,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const error = new Error(`HTTP ${res.status}: ${body}`);
      error.type = res.status === 404 ? 'model_not_installed' : 'http_error';
      throw error;
    }

    if (!stream) {
      const item = await res.json();
      if (item.error) throw Object.assign(new Error(String(item.error)), { type: 'ollama_error' });
      ignoredThinkingChars += messageThinkingLength(item);
      text = messageContent(item).trim();
      firstTokenMs = text ? Date.now() - started : null;
      streamClosedCleanly = true;
    } else {
      reader = res.body?.getReader();
      activeReader = reader;
      if (!reader) throw Object.assign(new Error('Ollama no entrego stream legible.'), { type: 'stream_error' });
      const decoder = new TextDecoder();
      let buffer = '';
      let doneFromOllama = false;

      while (!doneFromOllama) {
        const { done, value } = await reader.read();
        if (done) {
          streamClosedCleanly = true;
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const item = JSON.parse(line);
          if (item.error) throw Object.assign(new Error(String(item.error)), { type: 'ollama_error' });
          ignoredThinkingChars += messageThinkingLength(item);
          const chunk = messageContent(item);
          if (chunk) {
            if (firstTokenMs == null) firstTokenMs = Date.now() - started;
            text += chunk;
            try {
              if (onToken) onToken(text);
            } catch {
              // UI/SSE callbacks must not keep the model request alive.
            }
          }
          if (item.done) {
            doneFromOllama = true;
            streamClosedCleanly = true;
            break;
          }
        }
      }
    }

    text = text.trim();
    if (!text) throw Object.assign(new Error('Ollama respondio vacio.'), { type: 'empty_response' });

    const elapsedMs = Date.now() - started;
    const tokensEstimated = Math.max(1, Math.ceil(text.length / 4));
    finalSuccess = true;
    await logOllama('safe_generate.ok', { model: selectedModel, endpoint: 'api/chat', elapsed: elapsedMs / 1000, first_token_ms: firstTokenMs, chars: text.length, ignored_thinking_chars: ignoredThinkingChars });
    if (merged.safe_mode) {
      await logSafeMode('safe_generate.ok', { model: selectedModel, elapsed: elapsedMs / 1000, first_token_ms: firstTokenMs, chars: text.length });
    }
    return {
      ok: true,
      text,
      model: selectedModel,
      provider: 'OLLAMA',
      elapsed: elapsedMs / 1000,
      first_token_ms: firstTokenMs,
      metrics: {
        total_duration_ms: elapsedMs,
        time_to_first_token_ms: firstTokenMs || 0,
        tokens_estimated: tokensEstimated,
        tokens_per_second: elapsedMs > 0 ? Math.round((tokensEstimated / (elapsedMs / 1000)) * 10) / 10 : 0,
        timeout_ms: finalTimeoutMs,
        ignored_thinking_chars: ignoredThinkingChars,
        stream_closed_cleanly: streamClosedCleanly,
        state_cleaned: true,
      },
    };
  } catch (err) {
    const elapsedMs = Date.now() - started;
    const error_type = classifyGenerateError(err, timedOut);
    finalErrorType = error_type;
    const error = briefGenerateError(error_type);
    await logOllama('safe_generate.error', { model: selectedModel, elapsed: elapsedMs / 1000, first_token_ms: firstTokenMs, error_type, error });
    if (merged.safe_mode) {
      await logSafeMode('safe_generate.error', {
        model: selectedModel,
        elapsed: elapsedMs / 1000,
        first_token_ms: firstTokenMs,
        error_type,
        error: shortError(error),
        fallback: true,
      });
    }
    return {
      ok: false,
      text: '',
      model: selectedModel,
      provider: 'OLLAMA',
      elapsed: elapsedMs / 1000,
      first_token_ms: firstTokenMs,
      error_type,
      error,
      metrics: {
        total_duration_ms: elapsedMs,
        timeout_ms: finalTimeoutMs,
        ignored_thinking_chars: ignoredThinkingChars,
        stream_closed_cleanly: streamClosedCleanly,
        state_cleaned: true,
      },
    };
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (reader && !streamClosedCleanly) {
      await reader.cancel().catch(() => {});
    }
    if (activeGeneration?.id === generationId) activeGeneration = null;
    if (activeRequest?.id === generationId) activeRequest = null;
    if (activeAbortController === controller) activeAbortController = null;
    if (activeReader === reader) activeReader = null;
    generationBusy = false;
    cleanupComplete = true;
    await logChatStability({
      request_id: generationId,
      endpoint,
      model: selectedModel,
      started: new Date(started).toISOString(),
      first_token_ms: firstTokenMs,
      total_ms: Date.now() - started,
      success: finalSuccess,
      error_type: finalSuccess ? '' : (finalErrorType || (timedOut ? 'timeout' : 'unknown')),
      timeout: timedOut,
      cleanup_complete: cleanupComplete,
    });
    await logOllama('safe_generate.cleanup', { model: selectedModel, generation_id: generationId, busy: generationBusy });
  }
}

async function generateOnce({ prompt, system, model, options, config, onToken, historyMessages }) {
  const merged = getOllamaConfig(config);
  const timeoutMs = clampTimeoutMs(merged.timeout_seconds * 1000);
  await unloadOtherModels(model, merged);
  const result = await safeGenerate({
    prompt,
    system,
    model,
    options,
    config: merged,
    onToken,
    stream: true,
    timeoutMs,
    endpoint: 'generateWithFallback',
    historyMessages,
  });

  if (!result.ok && ['timeout', 'http_error', 'ollama_error', 'stream_error', 'empty_response', 'network', 'unknown'].includes(result.error_type)) {
    await markLocalOnly(merged, result.error_type, { model, elapsed: result.elapsed, first_token_ms: result.first_token_ms });
  }
  return result;
}

export async function generateWithFallback({ prompt, system, model, mode = 'text', voiceMode = false, config = {}, onToken, historyMessages = [] }) {
  const baseConfig = getOllamaConfig(config);
  const profile = modelProfile(mode, voiceMode);
  const merged = getOllamaConfig({
    ...baseConfig,
    timeout_seconds: timeoutSecondsForProfile(profile, baseConfig),
  });
  const localOnly = localOnlyState(merged);

  if (localOnly.active) {
    await logOllama('local_only.skip_generate', {
      reason: localOnly.reason,
      remaining_ms: localOnly.remaining_ms,
      profile,
      model: model || merged.default_model,
    });
    return localOnlyFallbackResult(merged, profile, model);
  }

  try {
    let installed = [];

    try {
      installed = await withDeadline(
        listOllamaModels(merged),
        Math.min(5000, (Number(merged.list_timeout_seconds) * 1000) + 500),
        'Ollama no esta activo o no responde.'
      );
    } catch (err) {
      await logOllama('connection.error', { error: err.message });
      await markLocalOnly(merged, 'ollama_offline', { error: shortError(err), model: model || merged.default_model });
      if (merged.safe_mode) {
        await logSafeMode('connection.error', {
          error: shortError(err),
          model: model || merged.default_model,
          fallback: true,
        });
      }
      return {
        ok: false,
        text: '',
        model: model || merged.default_model,
        provider: 'OLLAMA',
        error_type: 'ollama_offline',
        error: 'Ollama no esta activo. Abre Ollama o ejecuta `ollama serve`, y luego vuelve a intentar.',
        installed_models: [],
        attempted_models: [],
        fallback_used: true,
        diagnostics: { safe_mode: merged.safe_mode, ollama_connected: false },
      };
    }

    const rawCandidates = candidateModels(mode, model, merged, installed, voiceMode);
    const candidates = rawCandidates.filter((candidate) => isInstalled(candidate, installed));
    const skipped = rawCandidates.filter((candidate) => !isInstalled(candidate, installed));
    const attempts = [];
    let last = skipped.length
      ? { ok: false, error_type: 'model_not_installed', error: `Modelo no instalado: ${skipped[0]}`, model: skipped[0] }
      : null;

    const maxAttempts = Math.max(1, Number(merged.max_fallback_attempts));
    const requestedNumCtx = Math.max(512, Number(merged.num_ctx) || DEFAULT_OLLAMA_CONFIG.num_ctx);
    const options = {
      temperature: voiceMode ? 0.55 : merged.temperature,
      top_p: merged.top_p,
      top_k: merged.top_k,
      repeat_penalty: merged.repeat_penalty,
      seed: merged.seed,
      num_thread: merged.num_thread || 10,
      num_ctx: profile === 'fast' ? Math.min(requestedNumCtx, 512) : requestedNumCtx,
      num_predict: profile === 'fast'
        ? Math.min(Number(merged.num_predict), 60)
        : voiceMode
          ? Math.min(Number(merged.num_predict), 90)
          : mode === 'code'
            ? Math.min(Number(merged.num_predict), 160)
            : Number(merged.num_predict),
    };

    await logOllama('fallback.plan', {
      requested: model || null,
      primary: merged.primary_model,
      default_model: merged.default_model,
      deep_model: merged.deep_model,
      profile,
      timeout_seconds: merged.timeout_seconds,
      candidates: rawCandidates,
      installed,
      skipped,
    });
    if (merged.safe_mode) {
      await logSafeMode('fallback.plan', {
        requested: model || null,
        profile,
        candidates: rawCandidates,
        installed_count: installed.length,
        skipped,
        max_attempts: maxAttempts,
      });
    }

    for (const candidate of candidates) {
      if (attempts.length >= maxAttempts) break;
      attempts.push(candidate);
      const result = await generateOnce({ prompt, system, model: candidate, options, config: merged, onToken, historyMessages });
      if (result.ok) {
        return {
          ...result,
          provider: 'OLLAMA',
          installed_models: installed,
          attempted_models: attempts,
          fallback_used: candidate !== (model || merged.primary_model),
          diagnostics: {
            safe_mode: merged.safe_mode,
            ollama_connected: true,
            selected_model_exists: true,
            skipped_missing_models: skipped,
            primary_model: merged.primary_model,
            default_model: merged.default_model,
          deep_model: merged.deep_model,
          fast_model: merged.fast_model,
          profile,
          first_token_ms: result.first_token_ms,
          recommend_install: isInstalled(merged.default_model, installed) ? '' : `ollama pull ${merged.default_model}`,
          },
        };
      }
      last = result;
    }

    const noInstalledCandidate = attempts.length === 0;
    const unstableError = ['timeout', 'http_error', 'ollama_error', 'stream_error', 'empty_response', 'network', 'unknown'].includes(last?.error_type);
    if (!noInstalledCandidate && unstableError) {
      await markLocalOnly(merged, last.error_type, { model: attempts.at(-1) || merged.default_model });
    }
    if (merged.safe_mode) {
      await logSafeMode('fallback.used', {
        error_type: noInstalledCandidate ? 'model_not_installed' : last?.error_type || 'no_candidate',
        attempted_models: attempts,
        fallback: true,
      });
    }
    return {
      ok: false,
      text: '',
      model: attempts.at(-1) || merged.default_model,
      provider: 'OLLAMA',
      error_type: noInstalledCandidate ? 'model_not_installed' : last?.error_type || 'no_candidate',
      error: noInstalledCandidate
        ? `No encontre un modelo rapido instalado. Recomendado: ollama pull ${merged.default_model}.`
        : last?.error || 'No hubo candidatos de modelo disponibles.',
      installed_models: installed,
      attempted_models: attempts,
      fallback_used: true,
      diagnostics: {
        safe_mode: merged.safe_mode,
        ollama_connected: true,
        selected_model_exists: false,
        skipped_missing_models: skipped,
        primary_model: merged.primary_model,
        default_model: merged.default_model,
        deep_model: merged.deep_model,
        profile,
        recommend_install: isInstalled(merged.default_model, installed) ? '' : `ollama pull ${merged.default_model}`,
      },
    };
  } finally {
    // Generation state is owned and cleaned by safeGenerate().
  }
}

export async function ollamaHealth(config = {}) {
  const merged = getOllamaConfig(config);
  const cacheKey = `${merged.host}:${merged.port}:${merged.default_model}:${merged.deep_model}`;
  const now = Date.now();
  const localOnly = localOnlyState(merged);
  if (merged.safe_mode && !config.force && healthCache?.key === cacheKey && healthCache.expires_at > now) {
    return {
      ...healthCache.value,
      cached: true,
      local_only_fallback: merged.local_only_fallback,
      local_only_active: localOnly.active,
      local_only_until: localOnly.until,
      local_only_reason: localOnly.reason,
      local_only_remaining_ms: localOnly.remaining_ms,
      cache_expires_in_ms: healthCache.expires_at - now,
    };
  }

  try {
    const healthConfig = {
      ...merged,
      list_timeout_seconds: Math.min(Number(merged.list_timeout_seconds) || 4, 2),
    };
    const models = await withDeadline(
      listOllamaModels(healthConfig),
      merged.health_timeout_ms,
      'Ollama no esta activo o no responde.'
    );
    const candidates = candidateModels('text', null, merged, models);
    const selected = candidates.find((candidate) => isInstalled(candidate, models)) || merged.default_model;
    const connected = true;
    const value = {
      ollama_connected: connected,
      endpoint_ok: connected,
      safe_mode: merged.safe_mode,
      safe_status: 'active',
      models,
      primary_model: merged.primary_model,
      default_model: merged.default_model,
      deep_model: merged.deep_model,
      fallback_models: merged.fallback_models,
      selected_model: selected,
      selected_model_exists: isInstalled(selected, models),
      primary_model_exists: isInstalled(merged.primary_model, models),
      default_model_exists: isInstalled(merged.default_model, models),
      deep_model_exists: isInstalled(merged.deep_model, models),
      timeout_seconds: merged.timeout_seconds,
      fast_timeout_ms: merged.fast_timeout_ms,
      normal_timeout_ms: merged.normal_timeout_ms,
      deep_timeout_ms: merged.deep_timeout_ms,
      health_timeout_ms: merged.health_timeout_ms,
      health_cache_ms: merged.health_cache_ms,
      local_only_fallback: merged.local_only_fallback,
      local_only_active: localOnly.active,
      local_only_until: localOnly.until,
      local_only_reason: localOnly.reason,
      local_only_remaining_ms: localOnly.remaining_ms,
      num_ctx: merged.num_ctx,
      num_predict: merged.num_predict,
      temperature: merged.temperature,
      keep_alive: merged.keep_alive,
      mode: 'Aester Lite',
      memory_active: true,
      last_error: '',
      log_file: LOG_FILE,
      safe_mode_log_file: SAFE_MODE_LOG_FILE,
      cached: false,
    };
    if (merged.safe_mode) {
      healthCache = {
        key: cacheKey,
        expires_at: Date.now() + Math.max(1000, merged.health_cache_ms),
        value,
      };
      await logSafeState('active', {
        selected_model: selected,
        models: models.length,
        cache_ms: merged.health_cache_ms,
      });
    }
    return value;
  } catch (err) {
    await logOllama('health.error', { error: err.message });
    await markLocalOnly(merged, 'ollama_offline', { error: shortError(err) });
    const offlineLocalOnly = localOnlyState(merged);
    const value = {
      ollama_connected: false,
      endpoint_ok: false,
      safe_mode: merged.safe_mode,
      safe_status: 'offline',
      models: [],
      primary_model: merged.primary_model,
      default_model: merged.default_model,
      deep_model: merged.deep_model,
      fallback_models: merged.fallback_models,
      selected_model: merged.default_model,
      selected_model_exists: false,
      primary_model_exists: false,
      default_model_exists: false,
      deep_model_exists: false,
      timeout_seconds: merged.timeout_seconds,
      fast_timeout_ms: merged.fast_timeout_ms,
      normal_timeout_ms: merged.normal_timeout_ms,
      deep_timeout_ms: merged.deep_timeout_ms,
      health_timeout_ms: merged.health_timeout_ms,
      health_cache_ms: merged.health_cache_ms,
      local_only_fallback: merged.local_only_fallback,
      local_only_active: offlineLocalOnly.active,
      local_only_until: offlineLocalOnly.until,
      local_only_reason: offlineLocalOnly.reason,
      local_only_remaining_ms: offlineLocalOnly.remaining_ms,
      num_ctx: merged.num_ctx,
      num_predict: merged.num_predict,
      temperature: merged.temperature,
      keep_alive: merged.keep_alive,
      mode: 'Aester Lite',
      memory_active: true,
      last_error: shortError(err),
      log_file: LOG_FILE,
      safe_mode_log_file: SAFE_MODE_LOG_FILE,
      cached: false,
    };
    if (merged.safe_mode) {
      healthCache = {
        key: cacheKey,
        expires_at: Date.now() + Math.max(1000, merged.health_cache_ms),
        value,
      };
      await logSafeState('offline', {
        error: shortError(err),
        cache_ms: merged.health_cache_ms,
      });
    }
    return value;
  }
}
