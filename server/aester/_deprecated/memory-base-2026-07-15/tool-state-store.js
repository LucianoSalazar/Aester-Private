import { access, mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_USER_ID,
  TOOL_STATUSES,
  clampConfidence,
  normalizeUserId,
  nowIso,
  validateToolState,
} from './memory-schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const SEED_FILE = path.join(__dirname, 'default-memory-seed.json');
export const DEFAULT_TOOL_STATE_FILE = path.join(ROOT, 'data', 'aester', 'memory_base', 'tool_state.json');

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function normalizeTool(tool = {}, userId = DEFAULT_USER_ID) {
  return {
    id: String(tool.id || '').trim(),
    name: String(tool.name || '').trim(),
    status: TOOL_STATUSES.includes(tool.status) ? tool.status : 'no_configurada',
    summary: String(tool.summary || '').trim(),
    lastUpdated: tool.lastUpdated || new Date().toISOString().slice(0, 10),
    source: tool.source || 'assistant_inferred',
    confidence: clampConfidence(tool.confidence, 0.75),
    userId: normalizeUserId(tool.userId || userId),
  };
}

async function seedTools(userId = DEFAULT_USER_ID) {
  const seed = JSON.parse(await readFile(SEED_FILE, 'utf8'));
  return (seed.toolStates || [])
    .map((item) => normalizeTool(item, item.userId || userId))
    .filter((item) => item.userId === normalizeUserId(userId));
}

async function loadStore(options = {}) {
  const userId = normalizeUserId(options.userId);
  const file = options.storePath || DEFAULT_TOOL_STATE_FILE;
  if (await exists(file)) {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    const tools = Array.isArray(parsed.tools) ? parsed.tools : [];
    return {
      version: parsed.version || 1,
      userId,
      tools: tools.map((item) => normalizeTool(item, item.userId || userId)).filter((item) => item.userId === userId),
      updatedAt: parsed.updatedAt || null,
    };
  }
  return {
    version: 1,
    userId,
    tools: await seedTools(userId),
    updatedAt: null,
  };
}

async function writeStore(store, options = {}) {
  const file = options.storePath || DEFAULT_TOOL_STATE_FILE;
  await mkdir(path.dirname(file), { recursive: true });
  const payload = { ...store, updatedAt: nowIso() };
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

export async function listToolStates(options = {}) {
  const store = await loadStore(options);
  return store.tools.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getToolState(toolId, options = {}) {
  const id = String(toolId || '').trim();
  const tools = await listToolStates(options);
  return tools.find((tool) => tool.id === id || tool.name === id) || null;
}

export async function upsertToolState(tool = {}, options = {}) {
  const userId = normalizeUserId(tool.userId || options.userId);
  const next = normalizeTool(tool, userId);
  const validation = validateToolState(next);
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const store = await loadStore({ ...options, userId });
  const index = store.tools.findIndex((item) => item.id === next.id);
  if (index >= 0) store.tools[index] = next;
  else store.tools.push(next);
  return { ok: true, item: next, store: await writeStore(store, { ...options, userId }) };
}

export async function summarizeToolStates(options = {}) {
  const tools = await listToolStates(options);
  return tools.reduce((acc, tool) => {
    acc[tool.status] = (acc[tool.status] || 0) + 1;
    return acc;
  }, {});
}
