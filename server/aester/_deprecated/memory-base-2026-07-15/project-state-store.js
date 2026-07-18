import { access, mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_USER_ID,
  PROJECT_STATUSES,
  clampConfidence,
  normalizeUserId,
  nowIso,
  validateProjectState,
} from './memory-schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');
const SEED_FILE = path.join(__dirname, 'default-memory-seed.json');
export const DEFAULT_PROJECT_STATE_FILE = path.join(ROOT, 'data', 'aester', 'memory_base', 'project_state.json');

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function normalizeProject(project = {}, userId = DEFAULT_USER_ID) {
  return {
    id: String(project.id || '').trim(),
    name: String(project.name || '').trim(),
    status: PROJECT_STATUSES.includes(project.status) ? project.status : 'pendiente',
    summary: String(project.summary || '').trim(),
    lastUpdated: project.lastUpdated || new Date().toISOString().slice(0, 10),
    source: project.source || 'assistant_inferred',
    confidence: clampConfidence(project.confidence, 0.75),
    userId: normalizeUserId(project.userId || userId),
  };
}

async function seedProjects(userId = DEFAULT_USER_ID) {
  const seed = JSON.parse(await readFile(SEED_FILE, 'utf8'));
  return (seed.projectStates || [])
    .map((item) => normalizeProject(item, item.userId || userId))
    .filter((item) => item.userId === normalizeUserId(userId));
}

async function loadStore(options = {}) {
  const userId = normalizeUserId(options.userId);
  const file = options.storePath || DEFAULT_PROJECT_STATE_FILE;
  if (await exists(file)) {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
    return {
      version: parsed.version || 1,
      userId,
      projects: projects.map((item) => normalizeProject(item, item.userId || userId)).filter((item) => item.userId === userId),
      updatedAt: parsed.updatedAt || null,
    };
  }
  return {
    version: 1,
    userId,
    projects: await seedProjects(userId),
    updatedAt: null,
  };
}

async function writeStore(store, options = {}) {
  const file = options.storePath || DEFAULT_PROJECT_STATE_FILE;
  await mkdir(path.dirname(file), { recursive: true });
  const payload = { ...store, updatedAt: nowIso() };
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

export async function listProjectStates(options = {}) {
  const store = await loadStore(options);
  return store.projects.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getProjectState(projectId, options = {}) {
  const id = String(projectId || '').trim();
  const projects = await listProjectStates(options);
  return projects.find((project) => project.id === id || project.name === id) || null;
}

export async function upsertProjectState(project = {}, options = {}) {
  const userId = normalizeUserId(project.userId || options.userId);
  const next = normalizeProject(project, userId);
  const validation = validateProjectState(next);
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const store = await loadStore({ ...options, userId });
  const index = store.projects.findIndex((item) => item.id === next.id);
  if (index >= 0) store.projects[index] = next;
  else store.projects.push(next);
  return { ok: true, item: next, store: await writeStore(store, { ...options, userId }) };
}

export async function summarizeProjectStates(options = {}) {
  const projects = await listProjectStates(options);
  return projects.reduce((acc, project) => {
    acc[project.status] = (acc[project.status] || 0) + 1;
    return acc;
  }, {});
}
