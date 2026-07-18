import { access, appendFile, mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { MEMORY_DIR } from '../memory.js';
import { canSaveMemory, redactSensitiveMemory, safePublicText } from '../security/security_manager.js';
import { normalizeConversationContext, persistentMemoryContext } from './memory_context.js';

export const FACTS_FILE = path.join(MEMORY_DIR, 'facts.jsonl');
export const EVENTS_FILE = path.join(MEMORY_DIR, 'events.jsonl');
export const WORKING_FILE = path.join(MEMORY_DIR, 'working.json');

const VALID_TYPES = new Set(['user_profile', 'preference', 'project', 'technical', 'safety', 'episodic', 'working']);
const sessionEntities = new Map();

export function scopedMemoryContext(options = {}, kind = 'temporary') {
  return kind === 'persistent' ? persistentMemoryContext(options) : normalizeConversationContext(options);
}

function matchesScope(item = {}, options = {}, kind = 'persistent') {
  const context = scopedMemoryContext(options, kind);
  return item.user_id === context.userId
    && item.session_id === context.sessionId
    && item.conversation_id === context.conversationId;
}

function nowIso() {
  return new Date().toISOString();
}

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function clamp01(value, fallback = 0.5) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}

function normalizeTags(tags = []) {
  return [...new Set((Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map((tag) => fold(tag).replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .slice(0, 12))];
}

function normalizeAttributes(attributes = {}) {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return {};
  return Object.fromEntries(Object.entries(attributes)
    .map(([key, value]) => [
      fold(key).replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''),
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? safePublicText(String(value), 240)
        : '',
    ])
    .filter(([key, value]) => key && value !== ''));
}

function normalizeAttributeHistory(history = []) {
  return (Array.isArray(history) ? history : []).slice(-100).map((entry) => ({
    attribute: fold(entry?.attribute).replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''),
    value: safePublicText(entry?.value, 240),
    valid_from: entry?.valid_from || null,
    valid_until: entry?.valid_until || null,
    status: 'superseded',
    replaced_by: safePublicText(entry?.replaced_by, 240),
  })).filter((entry) => entry.attribute && entry.value !== '');
}

function supersededAttributeHistory(current = null, nextAttributes = {}, timestamp = nowIso()) {
  const history = normalizeAttributeHistory(current?.attribute_history || []);
  if (!current) return history;
  for (const [attribute, nextValue] of Object.entries(nextAttributes)) {
    const previousValue = current.attributes?.[attribute];
    if (previousValue === undefined || String(previousValue) === String(nextValue)) continue;
    history.push({
      attribute,
      value: String(previousValue),
      valid_from: current.updated_at || current.created_at || null,
      valid_until: timestamp,
      status: 'superseded',
      replaced_by: String(nextValue),
    });
  }
  return normalizeAttributeHistory(history);
}

function isExpired(memory) {
  const deadline = memory?.valid_until || memory?.expires_at;
  if (!deadline) return false;
  const date = new Date(deadline);
  return Number.isFinite(date.getTime()) && date.getTime() < Date.now();
}

function semanticKey(input, type, summary) {
  const explicit = safePublicText(input.semantic_key || input.semanticKey || '', 180);
  if (explicit) return fold(explicit).replace(/[^a-z0-9._-]+/g, '.').replace(/^\.+|\.+$/g, '');
  const identity = input.title || input.project || input.field || normalizeTags(input.tags)[0] || summary;
  const compact = fold(identity).split(/\W+/).filter(Boolean).slice(0, 8).join('-');
  return `${type}.${compact || 'general'}`;
}

async function ensureFile(file, content = '') {
  try {
    await access(file);
  } catch {
    await writeFile(file, content, 'utf8');
  }
}

export async function ensureMemoryStore() {
  await mkdir(MEMORY_DIR, { recursive: true });
  await ensureFile(FACTS_FILE, '');
  await ensureFile(EVENTS_FILE, '');
  await ensureFile(WORKING_FILE, `${JSON.stringify(defaultWorkingMemory(), null, 2)}\n`);
}

async function readJsonl(file) {
  await ensureMemoryStore();
  const raw = await readFile(file, 'utf8');
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function writeJsonl(file, items) {
  await mkdir(path.dirname(file), { recursive: true });
  const body = items.map((item) => JSON.stringify(item)).join('\n');
  await writeFile(file, body ? `${body}\n` : '', 'utf8');
}

async function appendEvent(event) {
  await ensureMemoryStore();
  await appendFile(EVENTS_FILE, `${JSON.stringify({ ts: nowIso(), ...event })}\n`, 'utf8');
}

function defaultWorkingMemory() {
  return {
    current_project: 'Aester',
    current_phase: 'memoria conversacional de Aester',
    last_task: 'cerramos Music Control y pasamos a memoria conversacional de Aester',
    last_bug: '',
    topics: ['Aester', 'Music Control', 'memoria conversacional'],
    updated_at: nowIso(),
  };
}

function normalizeMemory(input = {}) {
  const content = safePublicText(input.content || input.text || '', 1400);
  const summary = safePublicText(input.summary || content, 280);
  const type = VALID_TYPES.has(input.type) ? input.type : 'episodic';
  const createdAt = input.created_at || nowIso();
  const storageContext = scopedMemoryContext(input, input.scope === 'conversation' ? 'temporary' : 'persistent');
  return {
    id: input.id || `mem-${randomUUID()}`,
    type,
    content,
    summary,
    source: input.source || 'user',
    confidence: clamp01(input.confidence, 0.75),
    importance: clamp01(input.importance, 0.55),
    created_at: createdAt,
    updated_at: nowIso(),
    expires_at: input.expires_at || null,
    valid_from: input.valid_from || createdAt,
    valid_until: input.valid_until || null,
    semantic_key: semanticKey(input, type, summary),
    last_confirmed_at: input.last_confirmed_at || createdAt,
    review_status: input.review_status || 'current',
    tags: normalizeTags(input.tags),
    sensitive: Boolean(input.sensitive),
    active: input.active !== false,
    title: safePublicText(input.title || '', 180),
    project: safePublicText(input.project || '', 180),
    scope: safePublicText(input.scope || '', 80),
    state: safePublicText(input.state || input.status || '', 80),
    priority: safePublicText(input.priority || '', 40),
    user_id: storageContext.userId,
    memory_layer: safePublicText(input.memory_layer || '', 80),
    record_kind: safePublicText(input.record_kind || '', 80),
    last_updated: input.last_updated || input.lastUpdated || null,
    entity_type: safePublicText(input.entity_type || input.entityType || '', 80),
    entity_id: safePublicText(input.entity_id || input.entityId || '', 180),
    attributes: normalizeAttributes(input.attributes),
    attribute_history: normalizeAttributeHistory(input.attribute_history),
    session_id: storageContext.sessionId,
    conversation_id: storageContext.conversationId,
    namespace: storageContext.namespace,
    source_turn_id: safePublicText(input.source_turn_id || input.sourceTurnId || '', 160),
    status: safePublicText(input.status || (input.active === false ? 'forgotten' : 'active'), 40),
  };
}

function comparable(value) {
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, comparable(value[key])]));
  }
  return value ?? null;
}

export function verifyMemorySnapshot(expected = {}, actual = null, fields = []) {
  const checkedFields = fields.length ? fields : [
    'id', 'type', 'content', 'summary', 'active', 'entity_id', 'attributes', 'attribute_history',
    'user_id', 'session_id', 'conversation_id', 'namespace',
  ];
  const mismatches = actual ? checkedFields.filter((field) => (
    JSON.stringify(comparable(expected[field])) !== JSON.stringify(comparable(actual[field]))
  )) : checkedFields;
  return {
    ok: Boolean(actual) && mismatches.length === 0,
    checked_fields: checkedFields,
    mismatches,
  };
}

export async function readMemoryById(id = '', options = {}, kind = 'persistent') {
  if (!id) return null;
  const items = await readJsonl(FACTS_FILE);
  return items.find((item) => item.id === id && matchesScope(item, options, kind)) || null;
}

function writeTransaction(operation, expected, actual, verification, transactionId = `tx-${randomUUID()}`) {
  return {
    id: transactionId,
    operation,
    memory_id: expected?.id || actual?.id || null,
    namespace: expected?.namespace || actual?.namespace || '',
    verified: verification.ok,
    verification,
  };
}

export async function addMemory(input = {}) {
  await ensureMemoryStore();
  const memory = normalizeMemory(input);
  const transactionId = `tx-${randomUUID()}`;
  if (!memory.content) return { ok: false, reason: 'empty_memory' };

  const policy = canSaveMemory(memory.content);
  if (policy.decision === 'deny') return { ok: false, reason: policy.reason || 'memory_denied' };
  if (policy.decision === 'ask_confirmation' && !input.confirmed) {
    return {
      ok: false,
      requires_confirmation: true,
      reason: policy.reason || 'sensitive_memory',
      message: 'Ese dato parece sensible. Confirmame explicitamente si quieres que lo guarde.',
    };
  }

  const items = await readJsonl(FACTS_FILE);
  const duplicate = items.find((item) => item.active !== false
    && item.user_id === memory.user_id
    && item.session_id === memory.session_id
    && item.conversation_id === memory.conversation_id
    && fold(item.type) === fold(memory.type)
    && fold(item.content) === fold(memory.content));
  if (duplicate) {
    const updated = await updateMemory(duplicate.id, {
      ...memory,
      confidence: Math.max(Number(duplicate.confidence || 0), memory.confidence),
      importance: Math.max(Number(duplicate.importance || 0), memory.importance),
    });
    return { ...updated, duplicate: true };
  }

  items.push(memory);
  await writeJsonl(FACTS_FILE, items.slice(-1000));
  const verificationKind = memory.scope === 'conversation' ? 'temporary' : 'persistent';
  const stored = await readMemoryById(memory.id, memory, verificationKind);
  const verification = verifyMemorySnapshot(memory, stored);
  const transaction = writeTransaction('add', memory, stored, verification, transactionId);
  if (!verification.ok) {
    await appendEvent({ action: 'write_verification_failed', id: memory.id, namespace: memory.namespace, mismatches: verification.mismatches });
    return { ok: false, verified: false, reason: 'read_after_write_failed', item: stored, transaction };
  }
  await appendEvent({ action: 'add', id: memory.id, type: memory.type, source: memory.source, namespace: memory.namespace });
  return { ok: true, verified: true, item: stored, transaction };
}

export async function updateMemory(id, updates = {}, options = updates) {
  await ensureMemoryStore();
  const transactionId = `tx-${randomUUID()}`;
  const items = await readJsonl(FACTS_FILE);
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return { ok: false, reason: 'memory_not_found' };

  const current = items[index];
  if (!matchesScope(current, options, 'persistent')) return { ok: false, reason: 'memory_not_found' };
  const next = {
    ...current,
    ...updates,
    id: current.id,
    type: VALID_TYPES.has(updates.type) ? updates.type : current.type,
    content: updates.content ? safePublicText(updates.content, 1400) : current.content,
    summary: updates.summary ? safePublicText(updates.summary, 280) : current.summary,
    tags: updates.tags ? normalizeTags(updates.tags) : current.tags,
    sensitive: Boolean(updates.sensitive ?? current.sensitive),
    active: updates.active ?? current.active,
    title: updates.title !== undefined ? safePublicText(updates.title, 180) : current.title,
    project: updates.project !== undefined ? safePublicText(updates.project, 180) : current.project,
    scope: updates.scope !== undefined ? safePublicText(updates.scope, 80) : current.scope,
    state: updates.state !== undefined ? safePublicText(updates.state, 80) : current.state,
    priority: updates.priority !== undefined ? safePublicText(updates.priority, 40) : current.priority,
    user_id: current.user_id,
    memory_layer: updates.memory_layer !== undefined ? safePublicText(updates.memory_layer, 80) : current.memory_layer,
    record_kind: updates.record_kind !== undefined ? safePublicText(updates.record_kind, 80) : current.record_kind,
    last_updated: updates.last_updated ?? current.last_updated ?? null,
    entity_type: updates.entity_type !== undefined ? safePublicText(updates.entity_type, 80) : current.entity_type,
    entity_id: updates.entity_id !== undefined ? safePublicText(updates.entity_id, 180) : current.entity_id,
    attributes: updates.attributes !== undefined ? normalizeAttributes(updates.attributes) : (current.attributes || {}),
    attribute_history: updates.attribute_history !== undefined
      ? normalizeAttributeHistory(updates.attribute_history)
      : (current.attribute_history || []),
    session_id: current.session_id,
    conversation_id: current.conversation_id,
    namespace: current.namespace,
    source_turn_id: updates.source_turn_id !== undefined ? safePublicText(updates.source_turn_id, 160) : current.source_turn_id,
    status: updates.status !== undefined ? safePublicText(updates.status, 40) : (current.status || 'active'),
    valid_from: updates.valid_from ?? current.valid_from ?? current.created_at,
    valid_until: updates.valid_until ?? current.valid_until ?? null,
    semantic_key: updates.semantic_key !== undefined
      ? semanticKey(updates, updates.type || current.type, updates.summary || current.summary)
      : current.semantic_key,
    last_confirmed_at: updates.last_confirmed_at ?? current.last_confirmed_at ?? current.created_at,
    review_status: updates.review_status ?? current.review_status ?? 'current',
    updated_at: nowIso(),
  };
  items[index] = next;
  await writeJsonl(FACTS_FILE, items);
  const stored = await readMemoryById(id, current, 'persistent');
  const verification = verifyMemorySnapshot(next, stored);
  const transaction = writeTransaction('update', next, stored, verification, transactionId);
  if (!verification.ok) {
    await appendEvent({ action: 'write_verification_failed', id, namespace: next.namespace, mismatches: verification.mismatches });
    return { ok: false, verified: false, reason: 'read_after_write_failed', item: stored, transaction };
  }
  await appendEvent({ action: 'update', id, type: next.type, namespace: next.namespace });
  return { ok: true, verified: true, item: stored, transaction };
}

function entityKey(options = {}, entityId = '') {
  const context = scopedMemoryContext(options, 'temporary');
  return `${context.namespace}::${fold(entityId).replace(/[^a-z0-9]+/g, '-')}`;
}

export function upsertSessionEntity(options = {}, input = {}) {
  const context = scopedMemoryContext(options, 'temporary');
  const transactionId = `tx-${randomUUID()}`;
  const key = entityKey(context, input.entity_id || input.entityId);
  const current = sessionEntities.get(key) || null;
  const oldAttributes = current?.attributes || {};
  const attributes = { ...oldAttributes, ...normalizeAttributes(input.attributes) };
  const now = nowIso();
  const attributeHistory = supersededAttributeHistory(current, attributes, now);
  const item = {
    id: current?.id || `session-${randomUUID()}`,
    type: input.type || 'project',
    entity_type: safePublicText(input.entity_type || input.entityType || 'project', 80),
    entity_id: safePublicText(input.entity_id || input.entityId || '', 180),
    title: safePublicText(input.title || current?.title || '', 180),
    project: safePublicText(input.project || input.title || current?.project || '', 180),
    attributes,
    attribute_history: attributeHistory,
    scope: 'conversation',
    user_id: context.userId,
    session_id: context.sessionId,
    conversation_id: context.conversationId,
    namespace: context.namespace,
    source_turn_id: safePublicText(input.source_turn_id || input.sourceTurnId || '', 160),
    created_at: current?.created_at || now,
    updated_at: now,
    active: true,
    status: 'active',
  };
  sessionEntities.set(key, item);
  const verified = getSessionEntity(context, item.entity_id);
  const verification = verifyMemorySnapshot(item, verified, [
    'id', 'entity_id', 'attributes', 'attribute_history', 'user_id', 'session_id', 'conversation_id', 'namespace',
  ]);
  const transaction = writeTransaction(current ? 'update_temporary' : 'add_temporary', item, verified, verification, transactionId);
  return {
    success: verification.ok,
    verified: verification.ok,
    item: verified,
    old_value: oldAttributes,
    new_value: attributes,
    scope: 'conversation',
    namespace: context.namespace,
    transaction,
  };
}

export function getSessionEntity(options = {}, entityId = '') {
  return sessionEntities.get(entityKey(options, entityId)) || null;
}

export function listSessionEntities(options = {}) {
  const context = scopedMemoryContext(options, 'temporary');
  const prefix = `${context.namespace}::`;
  return [...sessionEntities.entries()].filter(([key]) => key.startsWith(prefix)).map(([, item]) => item);
}

export function purgeSessionEntities(options = {}, entityId = '') {
  const context = scopedMemoryContext(options, 'temporary');
  const target = fold(entityId).replace(/[^a-z0-9]+/g, '-');
  const prefix = `${context.namespace}::`;
  let count = 0;
  for (const key of [...sessionEntities.keys()]) {
    if (key.startsWith(prefix) && (!target || key.endsWith(`::${target}`))) {
      sessionEntities.delete(key);
      count += 1;
    }
  }
  return { ok: true, count, namespace: context.namespace };
}

export async function getEntityMemory(entityId = '', options = {}) {
  await ensureMemoryStore();
  const target = fold(safePublicText(entityId, 180)).replace(/[^a-z0-9]+/g, '-');
  const items = await readJsonl(FACTS_FILE);
  return items
    .filter((item) => item.active !== false && !isExpired(item))
    .filter((item) => fold(item.entity_id).replace(/[^a-z0-9]+/g, '-') === target)
    .filter((item) => matchesScope(item, options, 'persistent'))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0] || null;
}

export async function upsertEntityMemory(input = {}) {
  const entityId = safePublicText(input.entity_id || input.entityId || '', 180);
  if (!entityId) return { success: false, reason: 'missing_entity_id' };
  const current = await getEntityMemory(entityId, input);
  const nextAttributes = { ...(current?.attributes || {}), ...normalizeAttributes(input.attributes) };
  const attributeHistory = supersededAttributeHistory(current, nextAttributes);
  const payload = {
    ...input,
    type: input.type || current?.type || 'project',
    content: safePublicText(input.content || current?.content || input.title || entityId, 1400),
    summary: safePublicText(input.summary || input.content || current?.summary || input.title || entityId, 280),
    entity_type: input.entity_type || current?.entity_type || 'project',
    entity_id: entityId,
    attributes: nextAttributes,
    attribute_history: attributeHistory,
    scope: 'persistent',
    status: 'active',
    active: true,
    semantic_key: `entity.${fold(entityId).replace(/[^a-z0-9]+/g, '-')}`,
  };
  const saved = current ? await updateMemory(current.id, payload) : await addMemory(payload);
  const verified = saved.ok ? await getEntityMemory(entityId, input) : null;
  const storageContext = persistentMemoryContext(input);
  const expectedSnapshot = {
    ...payload,
    id: saved.item?.id || current?.id,
    entity_id: safePublicText(entityId, 180),
    attributes: nextAttributes,
    user_id: storageContext.userId,
    session_id: storageContext.sessionId,
    conversation_id: storageContext.conversationId,
    namespace: storageContext.namespace,
  };
  const verification = verifyMemorySnapshot(expectedSnapshot, verified, [
    'entity_id', 'attributes', 'attribute_history', 'user_id', 'session_id', 'conversation_id', 'namespace',
  ]);
  const success = Boolean(saved.ok && saved.verified && verification.ok);
  return {
    success,
    verified: success,
    memory_id: success ? verified.id : null,
    entity: success ? { type: verified.entity_type, id: verified.entity_id, name: verified.title } : null,
    attributes_saved: success ? normalizeAttributes(input.attributes) : {},
    old_value: current?.attributes || {},
    new_value: success ? verified.attributes : {},
    scope: 'persistent',
    namespace: verified?.namespace || persistentMemoryContext(input).namespace,
    item: success ? verified : null,
    reason: success ? '' : (saved.reason || 'verification_failed'),
    transaction: saved.transaction || writeTransaction(current ? 'update_persistent' : 'add_persistent', expectedSnapshot, verified, verification),
  };
}

function memoryMatchesEntity(item = {}, target = '') {
  const normalizedTarget = fold(safePublicText(target, 180));
  const targetTerms = normalizedTarget.split(/\W+/).filter((term) => term.length > 2 && !['toda', 'informacion', 'prueba', 'sobre', 'memoria'].includes(term));
  const haystack = fold([
    item.entity_id, item.title, item.project, item.content, item.summary, JSON.stringify(item.attributes || {}), (item.tags || []).join(' '),
  ].filter(Boolean).join(' '));
  if (!targetTerms.length) return false;
  return targetTerms.every((term) => haystack.includes(term));
}

export async function purgeMemory(target = '', reason = 'user_requested_forget', options = {}) {
  await ensureMemoryStore();
  const items = await readJsonl(FACTS_FILE);
  const removed = items
    .filter((item) => matchesScope(item, options, 'persistent'))
    .filter((item) => memoryMatchesEntity(item, target));
  if (!removed.length) return { ok: true, records_found: 0, records_deleted: 0, remaining_matches: 0, ids: [] };
  const ids = new Set(removed.map((item) => item.id));
  await writeJsonl(FACTS_FILE, items.filter((item) => !ids.has(item.id)));
  await appendEvent({ action: 'purge', ids: [...ids], reason, namespace: persistentMemoryContext(options).namespace });
  const remaining = (await readJsonl(FACTS_FILE))
    .filter((item) => matchesScope(item, options, 'persistent'))
    .filter((item) => memoryMatchesEntity(item, target));
  return {
    ok: remaining.length === 0,
    records_found: removed.length,
    records_deleted: removed.length,
    remaining_matches: remaining.length,
    ids: [...ids],
  };
}

function scoreMemory(memory, query = '') {
  const terms = fold(query).split(/\W+/).filter((term) => term.length > 2);
  const haystack = fold([
    memory.type,
    memory.memory_layer,
    memory.record_kind,
    memory.title,
    memory.project,
    memory.state,
    memory.semantic_key,
    memory.summary,
    memory.content,
    (memory.tags || []).join(' '),
  ].filter(Boolean).join(' '));
  let score = Number(memory.importance || 0) * 2 + Number(memory.confidence || 0);
  if (query && haystack.includes(fold(query))) score += 4;
  for (const term of terms) {
    if (haystack.includes(term)) score += 2;
    if ((memory.tags || []).some((tag) => fold(tag).includes(term))) score += 1.5;
  }
  if (['user_profile', 'preference', 'project', 'working'].includes(memory.type)) score += 0.5;
  return score;
}

export async function searchMemory(query = '', options = {}) {
  await ensureMemoryStore();
  const limit = Math.max(1, Math.min(Number(options.limit || 7), 20));
  const includeInactive = Boolean(options.includeInactive);
  const includeSensitive = Boolean(options.includeSensitive);
  const typeFilter = options.type ? new Set([].concat(options.type)) : null;
  const items = await readJsonl(FACTS_FILE);
  const scored = items
    .filter((item) => matchesScope(item, options, 'persistent'))
    .filter((item) => includeInactive || item.active !== false)
    .filter((item) => !isExpired(item))
    .filter((item) => includeSensitive || !item.sensitive)
    .filter((item) => !typeFilter || typeFilter.has(item.type))
    .map((item) => ({ ...item, score: scoreMemory(item, query) }))
    .filter((item) => !query || item.score > 0.6)
    .sort((a, b) => b.score - a.score || String(b.updated_at || '').localeCompare(String(a.updated_at || '')));

  return scored.slice(0, limit).map((item) => ({
    ...item,
    content: redactSensitiveMemory(item.content),
    summary: redactSensitiveMemory(item.summary),
  }));
}

export async function listMemory(options = {}) {
  await ensureMemoryStore();
  const limit = Math.max(1, Math.min(Number(options.limit || 100), 500));
  const includeInactive = Boolean(options.includeInactive);
  const includeSensitive = Boolean(options.includeSensitive);
  const items = await readJsonl(FACTS_FILE);
  return items
    .filter((item) => matchesScope(item, options, 'persistent'))
    .filter((item) => includeInactive || item.active !== false)
    .filter((item) => includeSensitive || !item.sensitive)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(0, limit)
    .map((item) => ({
      ...item,
      content: redactSensitiveMemory(item.content),
      summary: redactSensitiveMemory(item.summary),
    }));
}

export async function deactivateMemory(target, reason = 'user_forget', options = {}) {
  await ensureMemoryStore();
  const items = await readJsonl(FACTS_FILE);
  const query = typeof target === 'string' ? target : (target?.id || target?.query || '');
  if (!query) return { ok: false, reason: 'missing_memory_target', count: 0, items: [] };

  const exactIds = new Set(items
    .filter((item) => matchesScope(item, options, 'persistent'))
    .filter((item) => item.id === query)
    .map((item) => item.id));
  const matches = exactIds.size
    ? items.filter((item) => exactIds.has(item.id))
    : (await searchMemory(query, { ...options, limit: Number(target?.limit || 5), includeInactive: false })).filter((item) => item.score > 1.2);

  if (!matches.length) return { ok: false, reason: 'memory_not_found', count: 0, items: [] };

  const matchIds = new Set(matches.map((item) => item.id));
  const updated = items.map((item) => matchIds.has(item.id)
    ? { ...item, active: false, updated_at: nowIso(), forgotten_reason: reason }
    : item);
  await writeJsonl(FACTS_FILE, updated);
  await appendEvent({ action: 'forget', ids: [...matchIds], reason, namespace: persistentMemoryContext(options).namespace });
  return { ok: true, count: matchIds.size, items: updated.filter((item) => matchIds.has(item.id)) };
}

export async function clearTemporaryMemories(options = {}) {
  const result = purgeSessionEntities(options);
  await appendEvent({ action: 'clear_temporary', count: result.count, namespace: result.namespace });
  return result;
}

export async function deduplicateMemory() {
  await ensureMemoryStore();
  const items = await readJsonl(FACTS_FILE);
  const seen = new Map();
  let count = 0;
  const updated = items.map((item) => {
    if (item.active === false) return item;
    const key = `${item.user_id}::${item.session_id}::${item.conversation_id}::${fold(item.type)}::${fold(item.content)}`;
    if (!key.trim() || !seen.has(key)) {
      seen.set(key, item.id);
      return item;
    }
    count += 1;
    return { ...item, active: false, updated_at: nowIso(), forgotten_reason: 'duplicate' };
  });
  if (count) await writeJsonl(FACTS_FILE, updated);
  if (count) await appendEvent({ action: 'deduplicate', count });
  return { ok: true, count };
}

export async function getMemoryStatus() {
  await ensureMemoryStore();
  const items = await readJsonl(FACTS_FILE);
  const events = await readJsonl(EVENTS_FILE);
  const active = items.filter((item) => item.active !== false && !isExpired(item));
  const byType = active.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1;
    return acc;
  }, {});
  return {
    ok: true,
    store: 'jsonl',
    files: {
      facts: FACTS_FILE,
      events: EVENTS_FILE,
      working: WORKING_FILE,
    },
    total: items.length,
    active: active.length,
    inactive: items.length - active.length,
    events: events.length,
    byType,
    updated_at: nowIso(),
  };
}

export async function exportMemory(options = {}) {
  await ensureMemoryStore();
  const context = persistentMemoryContext(options);
  return {
    status: await getMemoryStatus(),
    memories: await listMemory({ ...options, includeInactive: true, includeSensitive: false, limit: 500 }),
    events: (await readJsonl(EVENTS_FILE)).filter((event) => event.namespace === context.namespace).slice(-200),
    context,
  };
}
