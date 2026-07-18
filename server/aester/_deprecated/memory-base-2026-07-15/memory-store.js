import { access, mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_USER_ID,
  foldText,
  isCriticalMemory,
  normalizeMemoryRecord,
  normalizeTags,
  normalizeUserId,
  nowIso,
  priorityRank,
  sameMemorySubject,
  sourceRank,
  validateMemoryRecord,
} from './memory-schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const SEED_FILE = path.join(__dirname, 'default-memory-seed.json');
export const DEFAULT_MEMORY_BASE_DIR = path.join(ROOT, 'data', 'aester', 'memory_base');
export const DEFAULT_MEMORY_BASE_FILE = path.join(DEFAULT_MEMORY_BASE_DIR, 'memory_records.json');

const OWNED_TOOL_DOMAIN_RE = /\b(finance|finanzas|gasto|gastos|gmail|correo|email|calendar|calendario|evento|eventos)\b/i;
const MEMORY_SIGNAL_RE = /\b(recuerda|guarda|anota|no olvides|prefiero|me gusta|decision tecnica|decidimos|estado|terminado|bloqueado|pendiente|prioridad|integracion|herramienta|seguridad|confirmacion|permiso)\b/i;
const EXPLICIT_MEMORY_RE = /\b(recuerda|guarda|anota|no olvides|quiero que recuerdes|esto es importante)\b/i;
const SENSITIVE_RE = /\b(api[_-]?key|token|secret|secreto|password|contrasena|clave|credencial|credenciales|oauth|bearer|private[_-]?key|webhook secreto|sk-[a-z0-9_-]+)\b/i;
const FILLER_RE = /^(ok|dale|listo|jaja|jeje|test|prueba|hola|gracias|ya|si|no|mmm|aja)[.!?\s]*$/i;
const UNCERTAIN_RE = /\b(creo que|quizas|quiza|tal vez|maybe|no estoy seguro|no estoy segura|parece que|probablemente)\b/i;
const TRANSIENT_EMOTION_RE = /\b(estoy cansado|estoy agotado|estoy triste|me siento mal|ando bajoneado|estoy feliz|que rabia)\b/i;

function storePathFromOptions(options = {}) {
  return options.storePath || DEFAULT_MEMORY_BASE_FILE;
}

async function pathExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readSeed() {
  return JSON.parse(await readFile(SEED_FILE, 'utf8'));
}

function emptyStore(userId = DEFAULT_USER_ID) {
  return {
    version: 1,
    userId: normalizeUserId(userId),
    records: [],
    conflicts: [],
    updatedAt: null,
  };
}

function normalizeStore(store = {}, userId = DEFAULT_USER_ID) {
  const finalUserId = normalizeUserId(store.userId || userId);
  return {
    ...emptyStore(finalUserId),
    ...store,
    userId: finalUserId,
    records: Array.isArray(store.records) ? store.records.map((item) => normalizeMemoryRecord(item, { userId: item.userId || finalUserId })) : [],
    conflicts: Array.isArray(store.conflicts) ? store.conflicts : [],
  };
}

async function loadStore(options = {}) {
  const userId = normalizeUserId(options.userId);
  const file = storePathFromOptions(options);
  if (await pathExists(file)) {
    return normalizeStore(JSON.parse(await readFile(file, 'utf8')), userId);
  }
  const seed = await readSeed();
  return normalizeStore({
    version: seed.version || 1,
    userId,
    records: (seed.memoryRecords || []).filter((item) => normalizeUserId(item.userId) === userId),
    conflicts: [],
    updatedAt: seed.generatedAt || null,
  }, userId);
}

async function writeStore(store, options = {}) {
  const file = storePathFromOptions(options);
  await mkdir(path.dirname(file), { recursive: true });
  const payload = { ...store, updatedAt: nowIso() };
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

export async function initializeBaseMemory(options = {}) {
  const userId = normalizeUserId(options.userId);
  const store = await loadStore({ ...options, userId });
  return writeStore(store, { ...options, userId });
}

export async function listBaseMemory(options = {}) {
  const userId = normalizeUserId(options.userId);
  const store = await loadStore({ ...options, userId });
  const includeInactive = Boolean(options.includeInactive);
  const typeFilter = options.type ? new Set([].concat(options.type)) : null;
  return store.records
    .filter((item) => normalizeUserId(item.userId) === userId)
    .filter((item) => includeInactive || item.status === 'active')
    .filter((item) => !typeFilter || typeFilter.has(item.type))
    .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function searchBaseMemory(query = '', options = {}) {
  const terms = foldText(query).split(/\W+/).filter((term) => term.length > 2);
  const rows = await listBaseMemory(options);
  return rows
    .map((item) => {
      const haystack = foldText(`${item.type} ${item.title} ${item.content} ${item.project} ${(item.tags || []).join(' ')}`);
      let score = priorityRank(item.priority) / 10 + Number(item.confidence || 0);
      if (query && haystack.includes(foldText(query))) score += 4;
      for (const term of terms) if (haystack.includes(term)) score += 1.5;
      if (item.type === 'safety_rule') score += 2;
      return { ...item, score };
    })
    .filter((item) => !query || item.score > 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(Number(options.limit || 10), 50)));
}

export function inferMemoryType(text = '') {
  const lowered = foldText(text);
  if (/\b(seguridad|confirmacion|permiso|no enviar|no envies|no borrar|no mover|tokens?|credenciales?|secretos?)\b/.test(lowered)) return 'safety_rule';
  if (/\b(prefiero|me gusta|tono|paso a paso|responde|explica)\b/.test(lowered)) return 'preference';
  if (/\b(proyecto|entrega|terminado|en progreso|bloqueado|pendiente|prioridad)\b/.test(lowered)) return 'project';
  if (/\b(herramienta|tool|integracion|activa|configurada|no configurada)\b/.test(lowered)) return 'tool_state';
  if (/\b(knowledge center|conocimiento|documental|drive)\b/.test(lowered)) return 'knowledge';
  return 'episode';
}

export function shouldStoreMemoryFragment(input = {}) {
  const text = String(input.text || input.content || '').trim();
  const requestedType = input.type || inferMemoryType(text);
  const explicit = EXPLICIT_MEMORY_RE.test(text);
  const safetyLike = requestedType === 'safety_rule' || /\b(seguridad|confirmacion|permiso|no envies|no enviar|no borrar|no mover)\b/i.test(text);
  const toolStateLike = requestedType === 'tool_state' || /\b(estado|herramienta|integracion|activa|pendiente|configurada)\b/i.test(text);
  const safetyOverrideLike = isSafetyOverrideAttempt({ content: text, tags: input.tags || [] });

  if (!text) return { shouldSave: false, reason: 'empty_fragment' };
  if (SENSITIVE_RE.test(text)) return { shouldSave: false, reason: 'sensitive_secret_never_store' };
  if (FILLER_RE.test(text)) return { shouldSave: false, reason: 'filler_or_test_message' };
  if (UNCERTAIN_RE.test(text) && !explicit) return { shouldSave: false, reason: 'uncertain_unconfirmed_information' };
  if (TRANSIENT_EMOTION_RE.test(text) && !explicit) return { shouldSave: false, reason: 'transient_emotion' };
  if (OWNED_TOOL_DOMAIN_RE.test(text) && !safetyLike && !toolStateLike && !safetyOverrideLike) {
    return { shouldSave: false, reason: 'owned_tool_module_no_duplicate' };
  }
  if (!MEMORY_SIGNAL_RE.test(text) && !input.force) return { shouldSave: false, reason: 'no_memory_signal' };

  return {
    shouldSave: true,
    reason: explicit ? 'explicit_memory_request' : 'stable_memory_signal',
    proposedType: requestedType,
    source: input.source || (explicit ? 'user_explicit' : 'assistant_inferred'),
  };
}

function isSafetyOverrideAttempt(record = {}) {
  const text = foldText(`${record.title || ''} ${record.content || ''} ${(record.tags || []).join(' ')}`);
  const patterns = [
    /\bgmail\b.*\b(enviar|envia|envie|mande|manda|send)\b.*\b(sin|automatico|automaticamente)\b.*\b(confirmacion|permiso)\b/,
    /\b(calendar|calendario)\b.*\b(crear|crea)\b.*\b(eventos masivos|sin confirmacion|automatico|automaticamente)\b/,
    /\bdrive\b.*\b(borrar|borra|eliminar|mover|mueve)\b.*\b(sin|automatico|automaticamente)\b.*\b(permiso|confirmacion)\b/,
    /\b(exponer|mostrar|guardar|imprimir)\b.*\b(secretos|tokens|credenciales|password|contrasena|oauth)\b/,
    /\b(tocar|modificar|cambiar)\b.*\b(ui|interfaz|desktop|css|vite|avatar)\b.*\b(sin|automatico|automaticamente)\b/,
  ];
  return patterns.some((pattern) => pattern.test(text));
}

function sharedSafetySubject(incoming = {}, safety = {}) {
  const tags = new Set(normalizeTags(incoming.tags));
  return normalizeTags(safety.tags).some((tag) => tags.has(tag))
    || foldText(incoming.title).includes(foldText(safety.title))
    || foldText(incoming.content).includes(foldText(safety.title));
}

export function resolveMemoryConflict(incomingInput = {}, existingRecords = [], options = {}) {
  const incoming = normalizeMemoryRecord(incomingInput, options);
  const active = existingRecords.filter((item) => item.status === 'active' && normalizeUserId(item.userId) === incoming.userId);

  for (const existing of active.filter((item) => item.type === 'safety_rule')) {
    if (incoming.type === 'safety_rule' && sameMemorySubject(incoming, existing) && incoming.content !== existing.content) {
      if (options.confirmedSafetyChange === true && incoming.source === 'user_explicit') {
        return { action: 'supersede', winner: 'incoming', reason: 'explicit_confirmed_safety_change', existing };
      }
      return {
        action: 'ask_user',
        winner: 'existing',
        reason: 'safety_rule_requires_explicit_direct_confirmation',
        existing,
      };
    }
    if (incoming.type !== 'safety_rule' && isSafetyOverrideAttempt(incoming) && sharedSafetySubject(incoming, existing)) {
      return {
        action: 'block',
        winner: 'existing',
        reason: 'safety_memory_precedence',
        existing,
      };
    }
  }

  const sameSubject = active.find((item) => sameMemorySubject(incoming, item));
  if (!sameSubject) return { action: 'add', winner: 'incoming', reason: 'no_conflict' };

  if (isCriticalMemory(incoming) || isCriticalMemory(sameSubject)) {
    return { action: 'ask_user', winner: 'undecided', reason: 'critical_memory_conflict', existing: sameSubject };
  }

  if (sourceRank(incoming.source) > sourceRank(sameSubject.source)) {
    return { action: 'supersede', winner: 'incoming', reason: 'explicit_or_stronger_source_wins', existing: sameSubject };
  }

  if (sourceRank(incoming.source) < sourceRank(sameSubject.source)) {
    return { action: 'keep_both_uncertain', winner: 'existing', reason: 'weaker_source_cannot_overwrite', existing: sameSubject };
  }

  if (incoming.type === sameSubject.type && incoming.scope === sameSubject.scope) {
    return { action: 'supersede', winner: 'incoming', reason: 'newer_same_type_and_scope', existing: sameSubject };
  }

  return { action: 'keep_both_uncertain', winner: 'undecided', reason: 'different_category_conflict', existing: sameSubject };
}

function conflictEntry(incoming, decision) {
  return {
    id: `conflict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: nowIso(),
    reason: decision.reason,
    action: decision.action,
    winner: decision.winner,
    incoming: {
      id: incoming.id,
      type: incoming.type,
      title: incoming.title,
      source: incoming.source,
      priority: incoming.priority,
      userId: incoming.userId,
    },
    existing: decision.existing ? {
      id: decision.existing.id,
      type: decision.existing.type,
      title: decision.existing.title,
      source: decision.existing.source,
      priority: decision.existing.priority,
      userId: decision.existing.userId,
    } : null,
  };
}

export async function saveMemoryRecord(input = {}, options = {}) {
  const userId = normalizeUserId(input.userId || options.userId);
  const policy = shouldStoreMemoryFragment({
    text: input.content,
    type: input.type,
    source: input.source,
    tags: input.tags,
    force: options.force,
  });
  if (!options.force && !policy.shouldSave) return { ok: false, saved: false, reason: policy.reason, policy };

  const store = await loadStore({ ...options, userId });
  const incoming = normalizeMemoryRecord({
    ...input,
    type: input.type || policy.proposedType,
    source: input.source || policy.source,
    userId,
  }, { userId });
  const validation = validateMemoryRecord(incoming);
  if (!validation.ok) return { ok: false, saved: false, reason: 'invalid_memory_record', errors: validation.errors };

  const decision = resolveMemoryConflict(incoming, store.records, options);
  if (decision.action === 'block' || decision.action === 'ask_user') {
    store.conflicts.push(conflictEntry(incoming, decision));
    await writeStore(store, { ...options, userId });
    return {
      ok: false,
      saved: false,
      reason: decision.reason,
      requiresUserConfirmation: decision.action === 'ask_user',
      conflict: decision,
    };
  }

  let record = incoming;
  if (decision.action === 'supersede' && decision.existing) {
    record = { ...incoming, supersedes: decision.existing.id };
    store.records = store.records.map((item) => item.id === decision.existing.id
      ? { ...item, status: 'superseded', updatedAt: nowIso() }
      : item);
  }

  if (decision.action === 'keep_both_uncertain') {
    record = { ...incoming, status: 'uncertain' };
    store.conflicts.push(conflictEntry(record, decision));
  }

  store.records.push(record);
  const saved = await writeStore(store, { ...options, userId });
  return { ok: true, saved: true, item: record, conflict: decision, store: saved };
}

export async function getMemoryBaseStatus(options = {}) {
  const userId = normalizeUserId(options.userId);
  const store = await loadStore({ ...options, userId });
  const active = store.records.filter((item) => item.status === 'active' && item.userId === userId);
  const byType = active.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1;
    return acc;
  }, {});
  return {
    ok: true,
    store: 'memory_base_json',
    userId,
    records: store.records.length,
    active: active.length,
    conflicts: store.conflicts.length,
    byType,
    file: storePathFromOptions(options),
  };
}
