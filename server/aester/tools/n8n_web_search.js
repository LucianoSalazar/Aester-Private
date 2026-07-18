import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { classifyIntegrationAction } from '../actions/action-registry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const CONFIG_PATH = path.join(ROOT, 'data', 'aester', 'config', 'tools.json');

const DEFAULT_CONFIG = {
  enabled: true,
  url: 'http://localhost:5678/webhook/aester',
  method: 'PUT',
  timeoutMs: 20000,
  maxResults: 5,
};

const WEB_FAILURE_REPLY = 'Mi rey, intente buscarlo en Internet, pero ahora mismo la conexion con n8n no respondio. Puedo responderte con lo que se, o lo intentamos de nuevo cuando n8n este activo.';

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function cleanText(value = '', maxChars = 800) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function getN8nWebSearchConfig() {
  let fileConfig = {};
  try {
    const parsed = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
    fileConfig = parsed.n8nWebSearch || {};
  } catch {
    fileConfig = {};
  }

  const enabledEnv = process.env.AESTER_N8N_WEB_SEARCH_ENABLED;
  const enabled = enabledEnv == null
    ? fileConfig.enabled !== false
    : ['1', 'true', 'yes', 'on'].includes(String(enabledEnv).toLowerCase());

  return {
    enabled,
    url: String(process.env.AESTER_N8N_WEB_SEARCH_URL || fileConfig.url || DEFAULT_CONFIG.url).trim(),
    method: String(process.env.AESTER_N8N_WEB_SEARCH_METHOD || fileConfig.method || DEFAULT_CONFIG.method).trim().toUpperCase(),
    timeoutMs: clampNumber(process.env.AESTER_N8N_WEB_SEARCH_TIMEOUT_MS || fileConfig.timeoutMs, 1000, 60000, DEFAULT_CONFIG.timeoutMs),
    maxResults: clampNumber(process.env.AESTER_N8N_WEB_SEARCH_MAX_RESULTS || fileConfig.maxResults, 1, 10, DEFAULT_CONFIG.maxResults),
  };
}

export async function isWebSearchAvailable() {
  const config = await getN8nWebSearchConfig();
  return Boolean(config.enabled && config.url);
}

function isStrictLocalCommand(text) {
  return /^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(text);
}

function isPersonalOrMemory(text) {
  return /\b(sabes quien soy|quien soy|cual es mi nombre|que sabes de mi|que recuerdas de mi|eres mi amigo|que eres para mi|te acuerdas de mi|mi memoria|en memoria|busca en memoria|recuerdos sobre|que te dije|que dije|que hablamos|que conversamos|te conte|recuerdas cuando)\b/.test(text);
}

function isExistingLocalAction(text) {
  if (/\b(spotify|youtube|youtube music)\b/.test(text) && /\b(pon|reproduce|abre|abrir|busca|buscar|playlist|musica|cancion|video)\b/.test(text)) return true;
  if (/\b(word|docx|documento)\b/.test(text) && /\b(crea|crear|genera|generar|abre|abrir|escribe|diga)\b/.test(text)) return true;
  if (/\b(archivo|carpeta|descargas|documentos|escritorio)\b/.test(text) && /\b(busca|buscar|encuentra|localiza|abre|abrir|lista|listar|mueve|mover|borra|elimina|crea|crear)\b/.test(text)) return true;
  return false;
}

export function shouldUseWebSearch(message = '', intent = {}) {
  const original = String(message || '').trim();
  const text = fold(original).replace(/[\u00bf?\u00a1!.,;:]+$/g, '').trim();
  if (!text) return false;
  if (classifyIntegrationAction(original)) return false;
  if (isStrictLocalCommand(text)) return false;
  if (/^(hola|holi|buenas|hey|aester|oye|gracias|muchas gracias|ok|vale|dale|listo)$/.test(text)) return false;
  if (isPersonalOrMemory(text)) return false;
  if (isExistingLocalAction(text)) return false;
  if (['basic_greeting', 'quick_reply', 'personal_identity', 'relationship_question', 'memory_command', 'app_action', 'file_action', 'project_aester', 'project_meaning', 'existential_about_aester', 'affection_question', 'purpose_question', 'emotional_support', 'bad_day', 'tired', 'self_confidence', 'deep_conversation'].includes(intent.kind)) return false;

  const positiveSignals = [
    /\b(busca|buscar|buscame|buscame|googlea|investiga|averigua)\b/,
    /\b(noticia|noticias|ultima|ultimas|ultimo|ultimos|reciente|recientes|actual|actuales|actualizada|actualizado)\b/,
    /\b(2026|2027)\b/,
    /\b(que paso|que esta pasando|que ocurrio)\b/,
    /\b(fuentes|verifica|comprueba|chequea|datos recientes|precio actual|quien es actualmente|internet|web)\b/,
  ];

  const factualTemporalRequest = /\b(hoy|ayer|esta semana|este mes|ahora|en vivo)\b/.test(text)
    && /\b(clima|temperatura|precio|noticia|noticias|resultado|partido|eleccion|presidente|mercado|dolar|que paso|que ocurrio|que esta pasando)\b/.test(text);
  return factualTemporalRequest || positiveSignals.some((pattern) => pattern.test(text));
}

function looksLikeResult(value) {
  if (!value || typeof value !== 'object') return false;
  return Boolean(value.title || value.name || value.url || value.link || value.href || value.content || value.snippet || value.description || value.summary);
}

function collectResultItems(value, depth = 0) {
  if (depth > 6 || value == null) return [];
  if (Array.isArray(value)) {
    if (value.some(looksLikeResult)) return value.filter(looksLikeResult);
    return value.flatMap((item) => collectResultItems(item, depth + 1));
  }
  if (typeof value !== 'object') return [];
  if (looksLikeResult(value) && !Array.isArray(value.results)) return [value];

  const keys = ['results', 'items', 'data', 'json', 'body', 'output', 'response', 'result', 'tavily'];
  for (const key of keys) {
    const found = collectResultItems(value[key], depth + 1);
    if (found.length) return found;
  }
  return [];
}

function normalizeResult(item = {}, index = 0) {
  const url = cleanText(item.url || item.link || item.href || '', 500);
  let source = cleanText(item.source || item.site || item.site_name || '', 120);
  if (!source && url) {
    try {
      source = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      source = '';
    }
  }
  return {
    title: cleanText(item.title || item.name || item.heading || url || `Resultado ${index + 1}`, 220),
    url,
    content: cleanText(item.content || item.snippet || item.description || item.summary || item.text || item.raw_content || '', 700),
    score: Number.isFinite(Number(item.score)) ? Number(item.score) : null,
    source,
  };
}

const QUERY_STOPWORDS = new Set([
  'aester', 'busca', 'buscar', 'buscame', 'googlea', 'investiga', 'averigua',
  'noticia', 'noticias', 'importante', 'importantes', 'ultima', 'ultimas', 'ultimo', 'ultimos',
  'reciente', 'recientes', 'actual', 'actuales', 'actualizada', 'actualizado',
  'verifica', 'comprueba', 'chequea', 'dame', 'datos', 'fuentes', 'sobre',
  'hoy', 'ayer', 'ahora', 'esta', 'este', 'semana', 'mes',
  'que', 'paso', 'esta', 'pasando', 'ocurrio',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'en', 'con', 'por', 'para', 'si', 'hay',
]);

function queryTokens(query = '') {
  return fold(query)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4 && !QUERY_STOPWORDS.has(token));
}

export function filterRelevantWebResults(results = [], query = '') {
  const tokens = queryTokens(query);
  if (!tokens.length) return results;
  return (results || []).filter((result) => {
    const haystack = fold([result.title, result.content, result.url, result.source].filter(Boolean).join(' '));
    const matches = tokens.filter((token) => haystack.includes(token)).length;
    return matches >= Math.min(2, tokens.length);
  });
}

export function normalizeWebSearchResults(payload, maxResults = DEFAULT_CONFIG.maxResults) {
  const items = collectResultItems(payload);
  const seen = new Set();
  const normalized = [];
  for (const item of items) {
    const result = normalizeResult(item, normalized.length);
    const key = `${result.url || result.title}`.toLowerCase();
    if (!key || seen.has(key)) continue;
    if (!result.title && !result.content && !result.url) continue;
    seen.add(key);
    normalized.push(result);
    if (normalized.length >= maxResults) break;
  }
  return normalized;
}

export function formatWebResultsForPrompt(results = [], maxChars = 4200) {
  const selected = (results || []).slice(0, DEFAULT_CONFIG.maxResults);
  if (!selected.length) return '';
  const lines = ['WEB_SEARCH_CONTEXT:'];
  selected.forEach((result, index) => {
    lines.push(`${index + 1}. title: ${result.title || 'Resultado web'}`);
    if (result.url) lines.push(`   url: ${result.url}`);
    if (result.content) lines.push(`   content: ${cleanText(result.content, 520)}`);
    const meta = [result.source ? `source=${result.source}` : '', result.score != null ? `score=${result.score}` : ''].filter(Boolean).join('; ');
    if (meta) lines.push(`   meta: ${meta}`);
  });
  const block = lines.join('\n');
  return block.length > maxChars ? `${block.slice(0, maxChars - 1).trim()}...` : block;
}

export function buildWebSearchFallbackReply(results = [], query = '') {
  if (!results.length) {
    return 'Mi rey, busque en la web, pero no aparecieron resultados utiles para esa busqueda. Puedo intentarlo con otros terminos.';
  }
  const lines = results.slice(0, 5).map((result, index) => {
    const source = result.url ? `\n   ${result.url}` : '';
    const content = result.content ? ` - ${cleanText(result.content, 180)}` : '';
    return `${index + 1}. ${result.title || 'Fuente'}${content}${source}`;
  });
  return [
    'Ya, mi rey. Encontre fuentes, pero el motor local no alcanzo a redactar una respuesta completa. Te dejo un resumen rapido para que no quedemos a ciegas:',
    '',
    ...lines,
    '',
    query ? `Busqueda usada: ${query}` : '',
  ].filter(Boolean).join('\n');
}

export function buildWebSearchResultsReply(results = [], query = '') {
  if (!results.length) return buildWebSearchFallbackReply([], query);
  const lines = results.slice(0, 5).map((result, index) => {
    const content = result.content ? `\n   ${cleanText(result.content, 220)}` : '';
    const url = result.url ? `\n   ${result.url}` : '';
    return `${index + 1}. ${result.title || 'Fuente'}${content}${url}`;
  });
  return [
    'Encontre esto, mi rey:',
    '',
    ...lines,
    '',
    query ? `Busqueda usada: ${query}` : '',
  ].filter(Boolean).join('\n');
}

async function requestN8nWebhook(config, method, cleanQuery, signal) {
  const response = await fetch(config.url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      busqueda: cleanQuery,
      query: cleanQuery,
      source: 'aester',
      user: 'local-user',
    }),
  });

  const rawText = await response.text();
  let payload = {};
  try {
    payload = rawText ? JSON.parse(rawText) : {};
  } catch {
    payload = { text: rawText };
  }

  return { response, payload, method };
}

function retryMethodFromHint(status, payload, currentMethod) {
  if (![404, 405].includes(Number(status))) return '';
  const text = cleanText(payload?.message || payload?.error || payload?.text || '', 400).toUpperCase();
  if (currentMethod !== 'POST' && /\bPOST\b/.test(text)) return 'POST';
  if (currentMethod !== 'PUT' && /\bPUT\b/.test(text)) return 'PUT';
  return '';
}

export async function searchWeb(query, options = {}) {
  const cleanQuery = cleanText(query, 500);
  if (!cleanQuery) return { ok: false, status: 'empty_query', message: 'Falta la busqueda.' };

  const config = { ...(await getN8nWebSearchConfig()), ...(options.config || {}) };
  const maxResults = clampNumber(options.maxResults || config.maxResults, 1, 10, DEFAULT_CONFIG.maxResults);
  if (!config.enabled || !config.url) {
    return { ok: false, status: 'disabled', message: 'Web Search n8n no esta habilitado o no tiene URL configurada.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    let attempted = await requestN8nWebhook(config, config.method || DEFAULT_CONFIG.method, cleanQuery, controller.signal);
    const hintedMethod = retryMethodFromHint(attempted.response.status, attempted.payload, attempted.method);
    if (!attempted.response.ok && hintedMethod) {
      attempted = await requestN8nWebhook(config, hintedMethod, cleanQuery, controller.signal);
    }

    const { response, payload, method } = attempted;

    if (!response.ok) {
      return {
        ok: false,
        status: 'http_error',
        httpStatus: response.status,
        message: cleanText(payload.message || payload.error || `n8n respondio HTTP ${response.status}`, 220),
        method,
      };
    }

    const results = normalizeWebSearchResults(payload, maxResults);
    if (payload?.success === false || payload?.ok === false) {
      return {
        ok: false,
        status: 'provider_error',
        message: cleanText(payload.message || payload.error || 'Tavily/n8n devolvio un error.', 220),
        results,
        method,
      };
    }
    if (!results.length) {
      return {
        ok: false,
        status: 'empty',
        message: 'n8n respondio, pero no trajo resultados utiles.',
        results: [],
        method,
      };
    }
    const relevantResults = filterRelevantWebResults(results, cleanQuery);
    if (!relevantResults.length) {
      return {
        ok: false,
        status: 'irrelevant',
        message: 'n8n respondio, pero los resultados no parecen relevantes para la busqueda.',
        results,
        method,
      };
    }

    return {
      ok: true,
      status: 'success',
      provider: 'n8n+tavily',
      query: cleanQuery,
      results: relevantResults,
      context: formatWebResultsForPrompt(relevantResults),
      rawShape: Array.isArray(payload) ? 'array' : typeof payload,
      method,
    };
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return {
      ok: false,
      status: timedOut ? 'timeout' : 'offline',
      message: timedOut ? `n8n no respondio en ${Math.round(config.timeoutMs / 1000)}s.` : 'n8n no disponible para Web Search.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function webSearchStatus() {
  const config = await getN8nWebSearchConfig();
  const status = {
    enabled: Boolean(config.enabled),
    provider: 'n8n+tavily',
    urlConfigured: Boolean(config.url),
    method: config.method,
    maxResults: config.maxResults,
    lastCheck: new Date().toISOString(),
    ok: false,
  };

  if (!status.enabled || !status.urlConfigured) return status;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const origin = new URL(config.url).origin;
    const response = await fetch(origin, { method: 'GET', signal: controller.signal });
    status.ok = response.status < 500;
    status.httpStatus = response.status;
    return status;
  } catch (err) {
    status.ok = false;
    status.errorType = err?.name === 'AbortError' ? 'timeout' : 'offline';
    return status;
  } finally {
    clearTimeout(timer);
  }
}

export const WEB_SEARCH_FAILURE_REPLY = WEB_FAILURE_REPLY;
