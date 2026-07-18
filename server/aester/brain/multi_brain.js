import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const CONFIG_FILE = path.join(ROOT, 'server', 'aester', 'config', 'models.json');
const STATE_DIR = path.join(ROOT, 'data', 'aester', 'brain');
const STATE_FILE = path.join(STATE_DIR, 'state.json');

const VALID_MODES = ['auto', 'local', 'fast', 'smart', 'balanced', 'technical', 'research', 'deep'];
const OLLAMA_BRAINS = ['fast', 'smart', 'balanced', 'technical', 'research', 'deep'];

let configCache = null;
let stateCache = null;

function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function envNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function canonical(model) {
  return String(model || '').endsWith(':latest') ? String(model).slice(0, -7) : String(model || '');
}

function modelMatches(requested, installedName) {
  const req = canonical(requested);
  const got = canonical(installedName);
  return Boolean(req && got) && (got === req || got === `${req}:latest`);
}

function modelInstalled(model, installed = []) {
  if (!model) return true;
  return installed.some((item) => modelMatches(model, item));
}

function installedNameFor(model, installed = []) {
  return installed.find((item) => modelMatches(model, item)) || model;
}

function normalizeMode(mode = 'auto') {
  const normalized = fold(mode).replace(/\s+/g, '_');
  if (normalized === 'normal') return 'balanced';
  if (normalized === 'code') return 'technical';
  if (VALID_MODES.includes(normalized)) return normalized;
  return 'auto';
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function saveState(state) {
  await mkdir(STATE_DIR, { recursive: true });
  state.updated_at = new Date().toISOString();
  stateCache = state;
  await writeFile(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export async function loadBrainConfig(force = false) {
  if (configCache && !force) return configCache;
  const config = await readJson(CONFIG_FILE, {
    version: 1,
    default_mode: 'auto',
    council: { enabled: false, max_models: 2 },
    ollama: {},
    brains: {},
    benchmarks: [],
    recommendations: {},
  });

  config.default_mode = normalizeMode(process.env.AESTER_BRAIN_MODE || config.default_mode || 'auto');

  if (process.env.AESTER_FAST_MODEL && config.brains?.fast) {
    config.brains.fast.model = process.env.AESTER_FAST_MODEL;
  }
  if (process.env.AESTER_FAST_FALLBACK_MODEL && config.brains?.fast) {
    config.brains.fast.fallback_model = process.env.AESTER_FAST_FALLBACK_MODEL;
  }
  if (process.env.AESTER_SMART_MODEL && config.brains?.smart) {
    config.brains.smart.model = process.env.AESTER_SMART_MODEL;
  }
  if (process.env.AESTER_SMART_FALLBACK_MODEL && config.brains?.smart) {
    config.brains.smart.fallback_model = process.env.AESTER_SMART_FALLBACK_MODEL;
  }
  if (config.brains?.fast) {
    config.brains.fast.timeout_ms = envNumber('AESTER_FAST_TIMEOUT_MS', config.brains.fast.timeout_ms);
    config.brains.fast.keep_alive = process.env.AESTER_FAST_KEEP_ALIVE || config.brains.fast.keep_alive;
  }
  if (config.brains?.smart) {
    config.brains.smart.timeout_ms = envNumber('AESTER_SMART_TIMEOUT_MS', config.brains.smart.timeout_ms);
    config.brains.smart.keep_alive = process.env.AESTER_SMART_KEEP_ALIVE || config.brains.smart.keep_alive;
  }
  config.council = {
    ...(config.council || {}),
    enabled: envFlag('AESTER_COUNCIL_MODE', false),
  };
  config.ollama = {
    host: process.env.AESTER_OLLAMA_HOST || config.ollama?.host || 'http://127.0.0.1:11434',
    manage: envFlag('AESTER_MANAGE_OLLAMA', config.ollama?.manage !== false),
    start_on_launch: envFlag('AESTER_START_OLLAMA_ON_LAUNCH', config.ollama?.start_on_launch !== false),
    keep_after_close: envFlag('AESTER_OLLAMA_KEEP_AFTER_CLOSE', config.ollama?.keep_after_close !== false),
    max_active_generations: Number(config.ollama?.max_active_generations || 1),
  };
  configCache = config;
  return configCache;
}

async function loadState() {
  if (stateCache) return stateCache;
  const config = await loadBrainConfig();
  stateCache = await readJson(STATE_FILE, {
    mode: config.default_mode || 'auto',
    stats: {},
    last_selection: null,
    last_result: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  stateCache.mode = normalizeMode(stateCache.mode || config.default_mode || 'auto');
  return stateCache;
}

export function validBrainModes() {
  return [...VALID_MODES];
}

export async function getBrainMode() {
  const state = await loadState();
  return normalizeMode(state.mode || 'auto');
}

export async function setBrainMode(mode = 'auto') {
  const normalized = normalizeMode(mode);
  if (!VALID_MODES.includes(normalized)) {
    const error = new Error(`Modo de cerebro invalido: ${mode}`);
    error.status = 400;
    throw error;
  }
  const state = await loadState();
  state.mode = normalized;
  await saveState(state);
  return state;
}

export async function getBrainRuntimeState() {
  const config = await loadBrainConfig();
  const state = await loadState();
  return {
    mode: state.mode || config.default_mode || 'auto',
    council_enabled: Boolean(config.council?.enabled),
    council_max_models: Number(config.council?.max_models || 2),
    stats: state.stats || {},
    last_selection: state.last_selection || null,
    last_result: state.last_result || null,
    config_file: CONFIG_FILE,
    state_file: STATE_FILE,
  };
}

export async function recordBrainResult(selection = {}, result = {}, elapsedMs = 0) {
  const state = await loadState();
  const brain = selection.brain || selection.target_brain || 'unknown';
  const stats = state.stats || {};
  const current = stats[brain] || { calls: 0, ok: 0, errors: 0, total_elapsed_ms: 0 };
  current.calls += 1;
  current.ok += result.ok ? 1 : 0;
  current.errors += result.ok ? 0 : 1;
  current.total_elapsed_ms += Number(elapsedMs || result.elapsed_ms || 0);
  current.avg_elapsed_ms = Math.round(current.total_elapsed_ms / Math.max(1, current.calls));
  current.last_model = result.model || selection.model || '';
  current.last_error_type = result.error_type || '';
  current.updated_at = new Date().toISOString();
  stats[brain] = current;

  state.stats = stats;
  state.last_selection = {
    brain,
    requested_brain: selection.requested_brain || selection.target_brain || brain,
    model: selection.model || '',
    provider: selection.provider || '',
    reason: selection.reason || '',
    selected_at: new Date().toISOString(),
  };
  state.last_result = {
    ok: Boolean(result.ok),
    model: result.model || selection.model || '',
    provider: result.provider || selection.provider || '',
    error_type: result.error_type || '',
    elapsed_ms: Math.round(Number(elapsedMs || result.elapsed_ms || 0)),
    updated_at: new Date().toISOString(),
  };
  await saveState(state);
}

export function classifyBrain(message = '', route = {}) {
  const text = fold(message);
  const routeMode = fold(route?.data?.mode || '');
  const routeKind = fold(route?.kind || 'chat');
  const words = text.split(/\s+/).filter(Boolean);

  if (routeKind !== 'chat') {
    return { brain: 'fast', reason: 'tool_or_operational_route' };
  }
  if (/\b(estoy|me siento|ando|necesito hablar)\b.*\b(cansad\w*|triste\w*|agotad\w*|perdid\w*|ansios\w*|preocupad\w*|mal|apagad\w*)\b/i.test(text)
    || /\b(hoy tuve|dia raro|no hice nada importante|universidad me tiene|me preocupa)\b/i.test(text)) {
    return { brain: 'smart', reason: 'emotional_or_companion_context' };
  }
  if (/\b(entonces|y cuanto|lo segundo|lo primero|como te decia|por que crees)\b/i.test(text)) {
    return { brain: 'smart', reason: 'conversation_continuation' };
  }

  if (/^(abre|abrir|cierra|cerrar|ejecuta|ejecutar|lanza|inicia)\b/i.test(text)) {
    return { brain: 'fast', reason: 'action_verb_or_launcher' };
  }
  if (/\b(explícame|explicame|analiza|analizar|redacta|ayudame|ayúdame|ayuda|que opinas|qué opinas|por que|por qué|como puedo|cómo puedo|planificar|rutina)\b/i.test(text) || text.includes('?')) {
    return { brain: 'smart', reason: 'smart_question_or_conversation' };
  }
  if (['code', 'technical', 'smart', 'deep', 'research'].includes(routeMode)) {
    return { brain: 'smart', reason: 'smart_route_mode' };
  }
  if (text.length <= 120 && words.length <= 12 && !/[{}[\]<>]|```|https?:\/\//i.test(text)) {
    return { brain: 'fast', reason: 'short_simple_message' };
  }

  return { brain: 'smart', reason: 'smart_default_fallback' };
}

function generationModeForBrain(brain) {
  if (brain === 'fast') return 'brief';
  if (brain === 'smart') return 'smart';
  if (brain === 'technical') return 'technical';
  if (brain === 'research') return 'research';
  if (brain === 'deep') return 'smart';
  return 'text';
}

function ollamaConfigForBrain(brainConfig = {}) {
  const timeoutMs = Math.max(1000, Number(brainConfig.timeout_ms || 20000));
  return {
    num_ctx: Number(brainConfig.num_ctx || 1024),
    num_predict: Number(brainConfig.num_predict || 120),
    temperature: Number(brainConfig.temperature ?? 0.7),
    top_p: Number(brainConfig.top_p ?? 0.9),
    top_k: Number(brainConfig.top_k ?? 40),
    repeat_penalty: Number(brainConfig.repeat_penalty ?? 1.08),
    seed: Number(brainConfig.seed ?? 42),
    num_thread: Number(brainConfig.num_thread ?? 10),
    keep_alive: brainConfig.keep_alive || '5m',
    fallback_models: brainConfig.fallback_model ? [brainConfig.fallback_model] : [],
    max_fallback_attempts: brainConfig.fallback_model ? 2 : 1,
    timeout_seconds: Math.max(1, Math.round(timeoutMs / 1000)),
    fast_timeout_ms: timeoutMs,
    normal_timeout_ms: timeoutMs,
    deep_timeout_ms: timeoutMs,
    first_token_timeout_ms: Math.max(
      brainConfig.type === 'smart_chat' ? Math.min(timeoutMs, 15000) : 1000,
      Number(brainConfig.first_token_timeout_ms || Math.min(timeoutMs, 18000)),
    ),
  };
}

function resolveBrain(targetBrain, config, health = {}) {
  const installed = Array.isArray(health.models) ? health.models : [];
  const canCheckInstall = installed.length > 0;
  let current = targetBrain;
  const chain = [];

  for (let index = 0; index < 6; index += 1) {
    const brainConfig = config.brains?.[current];
    if (!brainConfig) {
      chain.push({ brain: current, reason: 'missing_config' });
      current = 'balanced';
      continue;
    }

    if (brainConfig.provider === 'LOCAL' || current === 'local') {
      return { brain: 'local', config: brainConfig, chain };
    }

    const missing = canCheckInstall && brainConfig.model && !modelInstalled(brainConfig.model, installed);
    const disabled = brainConfig.enabled === false;
    if (!disabled && !missing) {
      return {
        brain: current,
        config: {
          ...brainConfig,
          model: installedNameFor(brainConfig.model, installed),
        },
        chain,
      };
    }

    chain.push({
      brain: current,
      reason: disabled ? 'disabled' : 'model_missing',
      model: brainConfig.model || '',
    });

    const fallback = normalizeMode(brainConfig.fallback || 'balanced');
    if (!fallback || fallback === current || !OLLAMA_BRAINS.includes(fallback)) {
      current = current === 'balanced' ? 'fast' : 'balanced';
    } else {
      current = fallback;
    }
  }

  return {
    brain: 'local',
    config: config.brains?.local || { provider: 'LOCAL', type: 'local_fallback' },
    chain,
  };
}

export async function selectBrain({ message = '', route = {}, health = {}, requestedMode = '' } = {}) {
  const config = await loadBrainConfig();
  const storedMode = await getBrainMode();
  const requested = normalizeMode(requestedMode || storedMode || config.default_mode || 'auto');
  const classification = classifyBrain(message, route);
  const targetBrain = requested === 'auto' ? classification.brain : requested;

  console.log(`[Aester Brain Router] Selected brain: ${targetBrain}`);
  if (targetBrain === 'fast') {
    console.log(`[Aester Brain Router] Fast model: ${config.brains?.fast?.model || 'aester-fast:latest'}`);
  } else if (targetBrain === 'smart') {
    console.log(`[Aester Brain Router] Smart model: ${config.brains?.smart?.model || 'qwen3:4b'}`);
  }

  if (envFlag('AESTER_RECOVERY_MODE', false)) {
    return {
      mode: requested,
      target_brain: targetBrain,
      requested_brain: targetBrain,
      brain: 'local',
      provider: 'LOCAL',
      model: 'aester-recovery-local',
      ollama_mode: 'brief',
      ollama_config: {},
      reason: 'recovery_mode',
      diagnostics: { classification, fallback_chain: [{ brain: targetBrain, reason: 'recovery_mode' }] },
    };
  }

  if (targetBrain === 'local') {
    return {
      mode: requested,
      target_brain: targetBrain,
      requested_brain: targetBrain,
      brain: 'local',
      provider: 'LOCAL',
      model: 'aester-local',
      ollama_mode: 'brief',
      ollama_config: {},
      reason: 'forced_local',
      diagnostics: { classification, fallback_chain: [] },
    };
  }

  if (health?.ollama_connected === false || health?.local_only_active) {
    return {
      mode: requested,
      target_brain: targetBrain,
      requested_brain: targetBrain,
      brain: 'local_only',
      provider: 'LOCAL',
      model: 'aester-local-only',
      ollama_mode: 'brief',
      ollama_config: {},
      reason: health?.ollama_connected === false ? 'ollama_offline' : 'local_only_active',
      diagnostics: {
        classification,
        fallback_chain: [{ brain: targetBrain, reason: health?.ollama_connected === false ? 'ollama_offline' : 'local_only_active' }],
        local_only_remaining_ms: health?.local_only_remaining_ms || 0,
      },
    };
  }

  const resolved = resolveBrain(targetBrain, config, health);
  const brainConfig = resolved.config || {};
  const isLocal = resolved.brain === 'local' || brainConfig.provider === 'LOCAL';

  const selectedModel = isLocal ? 'aester-local' : brainConfig.model;

  return {
    mode: requested,
    target_brain: targetBrain,
    requested_brain: targetBrain,
    brain: resolved.brain,
    provider: isLocal ? 'LOCAL' : 'OLLAMA',
    model: selectedModel,
    ollama_mode: generationModeForBrain(resolved.brain),
    ollama_config: isLocal ? {} : ollamaConfigForBrain(brainConfig),
    reason: resolved.brain === targetBrain ? classification.reason : 'fallback_selected',
    diagnostics: {
      classification,
      fallback_chain: resolved.chain,
      council_enabled: false,
      one_model_per_response: true,
      installed_model_count: Array.isArray(health.models) ? health.models.length : 0,
    },
  };
}

export function summarizeBrainConfig(config = {}) {
  const brains = Object.entries(config.brains || {}).map(([name, brain]) => ({
    name,
    enabled: brain.enabled !== false,
    provider: brain.provider || '',
    type: brain.type || '',
    model: brain.model || '',
    fallback: brain.fallback || '',
    fallback_model: brain.fallback_model || '',
    timeout_ms: brain.timeout_ms || null,
    purpose: brain.purpose || '',
  }));
  return {
    version: config.version || 1,
    default_mode: config.default_mode || 'auto',
    council: {
      enabled: Boolean(config.council?.enabled),
      max_models: Number(config.council?.max_models || 2),
    },
    ollama: config.ollama || {},
    brains,
    recommendations: config.recommendations || {},
    benchmarks: config.benchmarks || [],
  };
}
