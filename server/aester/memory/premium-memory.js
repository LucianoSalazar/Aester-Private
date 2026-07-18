import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { safeText } from '../safety.js';
import { performanceConfig } from '../performance.js';
import { canSaveMemory, redactSensitiveMemory, safePublicText } from '../security/security_manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const PREMIUM_MEMORY_DIR = path.join(ROOT, 'data', 'aester', 'memory');
const PREMIUM_MEMORY_FILE = path.join(PREMIUM_MEMORY_DIR, 'premium_memory.json');

const DEFAULT_MEMORY = {
  version: 1,
  items: [],
  summaries: [],
  updated_at: null,
};

let flexSearchModule = null;
let indexCache = null;

async function flexSearchIndexClass() {
  if (!flexSearchModule) flexSearchModule = await import('flexsearch');
  return flexSearchModule.Index;
}

function nowIso() {
  return new Date().toISOString();
}

function id(prefix = 'mem') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

async function loadPremiumMemory() {
  await mkdir(PREMIUM_MEMORY_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await readFile(PREMIUM_MEMORY_FILE, 'utf8'));
    return {
      ...DEFAULT_MEMORY,
      ...parsed,
      items: Array.isArray(parsed.items) ? parsed.items : [],
      summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
    };
  } catch {
    await writePremiumMemory(DEFAULT_MEMORY);
    return { ...DEFAULT_MEMORY };
  }
}

async function writePremiumMemory(memory) {
  await mkdir(PREMIUM_MEMORY_DIR, { recursive: true });
  const payload = { ...memory, updated_at: nowIso() };
  await writeFile(PREMIUM_MEMORY_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

function normalizeItem(input = {}) {
  const text = safePublicText(input.text || input.value || input.content || '', 2400);
  const tags = Array.isArray(input.tags)
    ? input.tags.map((tag) => safeText(tag, 60)).filter(Boolean).slice(0, 12)
    : [];
  return {
    id: input.id || id('pmem'),
    type: safeText(input.type || input.kind || 'note', 80),
    text,
    tags,
    source: safeText(input.source || 'aester', 80),
    importance: safeText(input.importance || 'normal', 24),
    metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {},
    created_at: input.created_at || nowIso(),
    updated_at: nowIso(),
    deleted: Boolean(input.deleted),
  };
}

function searchableText(item) {
  return [
    item.type,
    item.text,
    ...(item.tags || []),
    item.source,
    JSON.stringify(item.metadata || {}),
  ].join(' ');
}

async function buildIndex(items, cacheKey) {
  if (indexCache?.cacheKey === cacheKey) return indexCache.index;
  const Index = await flexSearchIndexClass();
  const index = new Index({ tokenize: 'forward', cache: true });
  for (const item of items) {
    if (!item.deleted) index.add(item.id, searchableText(item));
  }
  indexCache = { cacheKey, index };
  return index;
}

function scoreFallback(item, query) {
  const terms = fold(query).split(/\W+/).filter((term) => term.length > 2);
  const haystack = fold(searchableText(item));
  let score = item.importance === 'high' ? 2 : 0;
  for (const term of terms) if (haystack.includes(term)) score += 1;
  return score;
}

export async function save_memory(input = {}) {
  const item = normalizeItem(input);
  const policy = canSaveMemory(item.text);
  if (!policy.ok) return null;
  if (!item.text) return null;
  const memory = await loadPremiumMemory();
  const existingIndex = memory.items.findIndex((row) => row.id === item.id);
  if (existingIndex >= 0) memory.items[existingIndex] = { ...memory.items[existingIndex], ...item, updated_at: nowIso() };
  else memory.items.push(item);
  memory.items = memory.items.slice(-500);
  await writePremiumMemory(memory);
  indexCache = null;
  return item;
}

export async function search_memory(query, limit = 8) {
  const perf = performanceConfig();
  const memory = await loadPremiumMemory();
  const items = memory.items.filter((item) => !item.deleted && item.text).slice(-300);
  if (!items.length) return [];

  const finalLimit = Math.min(Number(limit) || 8, perf.premiumMemoryLimit || 6);
  const cacheKey = `${memory.updated_at || ''}:${items.length}`;
  const index = await buildIndex(items, cacheKey);
  const ids = new Set(index.search(String(query || ''), { limit: finalLimit * 2 }));
  const exact = items
    .filter((item) => ids.has(item.id))
    .map((item) => ({ ...item, score: Math.max(scoreFallback(item, query), 1) }));

  const fallback = items
    .map((item) => ({ ...item, score: scoreFallback(item, query) }))
    .filter((item) => item.score > 0);

  const merged = new Map();
  for (const item of [...exact, ...fallback]) merged.set(item.id, item);
  return [...merged.values()].sort((a, b) => b.score - a.score).slice(0, finalLimit);
}

export async function update_memory(memoryId, updates = {}) {
  const memory = await loadPremiumMemory();
  const index = memory.items.findIndex((item) => item.id === memoryId);
  if (index < 0) return null;
  const next = normalizeItem({ ...memory.items[index], ...updates, id: memoryId, updated_at: nowIso() });
  memory.items[index] = next;
  await writePremiumMemory(memory);
  indexCache = null;
  return next;
}

export async function delete_memory(memoryId) {
  const memory = await loadPremiumMemory();
  const index = memory.items.findIndex((item) => item.id === memoryId);
  if (index < 0) return false;
  memory.items[index] = { ...memory.items[index], deleted: true, updated_at: nowIso() };
  await writePremiumMemory(memory);
  indexCache = null;
  return true;
}

export async function summarize_conversation(turns = []) {
  const cleanTurns = Array.isArray(turns) ? turns.slice(-12) : [];
  if (!cleanTurns.length) return null;
  const topics = cleanTurns
    .map((turn) => safeText(turn.user_message || turn.message || turn.text || '', 160))
    .filter(Boolean)
    .slice(-6);
  const summary = {
    id: id('summary'),
    created_at: nowIso(),
    text: `Conversacion reciente: ${topics.join(' | ')}`,
    turns: cleanTurns.length,
  };
  const memory = await loadPremiumMemory();
  memory.summaries.push(summary);
  memory.summaries = memory.summaries.slice(-80);
  await writePremiumMemory(memory);
  return summary;
}

export async function get_relevant_context(query, limit = 6) {
  const items = await search_memory(query, limit);
  return items.map((item) => ({
    id: item.id,
    type: item.type,
    text: item.text,
    tags: item.tags || [],
    importance: item.importance || 'normal',
    created_at: item.created_at,
  }));
}

export async function remember_user_preference(text) {
  return save_memory({
    type: 'user_preference',
    text,
    tags: ['preference', 'luciano-local'],
    source: 'explicit-memory',
    importance: 'high',
  });
}

export async function remember_project_progress(text, project = 'Aester') {
  return save_memory({
    type: 'project_progress',
    text,
    tags: ['project', fold(project) || 'aester'],
    source: 'project-memory',
    importance: 'high',
    metadata: { project },
  });
}

export async function remember_decision(text, project = 'Aester') {
  return save_memory({
    type: 'decision',
    text,
    tags: ['decision', fold(project) || 'aester'],
    source: 'explicit-memory',
    importance: 'high',
    metadata: { project },
  });
}

export async function recall_context_for_prompt(message, maxChars = 1200) {
  const perf = performanceConfig();
  const relevant = await get_relevant_context(message, perf.premiumMemoryLimit || 6);
  if (!relevant.length) return '';
  const lines = [
    'Memoria premium Aester 3:',
    ...relevant.map((item) => `- ${item.type}: ${redactSensitiveMemory(item.text)}`),
  ];
  let context = lines.join('\n');
  const contextLimit = Math.min(maxChars, perf.premiumContextChars || maxChars);
  if (context.length > contextLimit) context = `${context.slice(0, contextLimit - 34).trim()}\n- Memoria premium recortada.`;
  return context;
}
