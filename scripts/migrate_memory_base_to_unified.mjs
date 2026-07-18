import { appendFile, copyFile, mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const targetDir = path.resolve(valueAfter('--target-dir') || path.join(ROOT, 'data', 'aester', 'memory'));
const sourceDir = path.resolve(valueAfter('--source-dir') || path.join(ROOT, 'data', 'aester', 'memory_base'));
const seedCandidates = [
  valueAfter('--seed'),
  path.join(ROOT, 'server', 'aester', 'memory-base', 'default-memory-seed.json'),
  path.join(ROOT, 'server', 'aester', '_deprecated', 'memory-base-2026-07-15', 'default-memory-seed.json'),
].filter(Boolean).map((value) => path.resolve(value));

const TYPE_MAP = Object.freeze({
  profile: 'user_profile',
  preference: 'preference',
  project: 'project',
  episode: 'episodic',
  tool_state: 'technical',
  safety_rule: 'safety',
  knowledge: 'technical',
});

const PRIORITY_IMPORTANCE = Object.freeze({ low: 0.35, medium: 0.6, high: 0.82, critical: 1 });
const SECRET_VALUE_RE = /(?:sk-[a-z0-9_-]{12,}|bearer\s+[a-z0-9._-]{12,}|(?:api[_-]?key|token|password|secret)\s*[:=]\s*["']?[a-z0-9._-]{8,})/i;

function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : '';
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function readJsonl(file) {
  try {
    const raw = await readFile(file, 'utf8');
    return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function findSeed() {
  for (const candidate of seedCandidates) {
    const seed = await readJson(candidate, null);
    if (seed) return { file: candidate, seed };
  }
  throw new Error(`No se encontro default-memory-seed.json en: ${seedCandidates.join(', ')}`);
}

function sourceName(source = '') {
  if (source === 'user_explicit') return 'user';
  if (source === 'assistant_inferred') return 'system';
  return source || 'system';
}

function cleanTags(tags = [], extras = []) {
  return [...new Set([...tags, ...extras].map((tag) => String(tag || '').trim().toLowerCase()).filter(Boolean))].slice(0, 12);
}

function migratedMemory(record = {}) {
  const layer = record.type || 'episode';
  return {
    id: record.id,
    type: TYPE_MAP[layer] || 'episodic',
    content: String(record.content || '').trim(),
    summary: String(record.title || record.content || '').trim().slice(0, 280),
    source: sourceName(record.source),
    confidence: Number(record.confidence ?? 0.75),
    importance: PRIORITY_IMPORTANCE[record.priority] ?? 0.6,
    created_at: record.createdAt || new Date().toISOString(),
    updated_at: record.updatedAt || record.createdAt || new Date().toISOString(),
    expires_at: record.expiresAt || null,
    tags: cleanTags(record.tags, ['memory-base-migrated', layer]),
    sensitive: false,
    active: record.status === 'active',
    title: record.title || '',
    project: record.project || '',
    scope: record.scope || '',
    state: record.status || 'active',
    priority: record.priority || 'medium',
    user_id: record.userId || 'luciano',
    memory_layer: layer,
    record_kind: 'memory_record',
    last_updated: record.updatedAt || record.createdAt || null,
  };
}

function migratedProject(project = {}) {
  return {
    id: `memory-base-project-${project.id}`,
    type: 'project',
    content: String(project.summary || '').trim(),
    summary: String(project.summary || project.name || '').trim().slice(0, 280),
    source: sourceName(project.source),
    confidence: Number(project.confidence ?? 0.75),
    importance: project.status === 'bloqueado' ? 0.9 : 0.72,
    created_at: project.lastUpdated || new Date().toISOString(),
    updated_at: project.lastUpdated || new Date().toISOString(),
    expires_at: null,
    tags: cleanTags([], ['memory-base-migrated', 'project-state', project.status]),
    sensitive: false,
    active: true,
    title: project.name || project.id,
    project: project.name || '',
    scope: 'project',
    state: project.status || 'pendiente',
    priority: project.status === 'bloqueado' ? 'high' : 'medium',
    user_id: project.userId || 'luciano',
    memory_layer: 'project',
    record_kind: 'project_state',
    last_updated: project.lastUpdated || null,
  };
}

function migratedTool(tool = {}) {
  return {
    id: `memory-base-tool-${tool.id}`,
    type: 'technical',
    content: String(tool.summary || '').trim(),
    summary: String(tool.summary || tool.name || '').trim().slice(0, 280),
    source: sourceName(tool.source),
    confidence: Number(tool.confidence ?? 0.75),
    importance: tool.status === 'activa' ? 0.75 : 0.58,
    created_at: tool.lastUpdated || new Date().toISOString(),
    updated_at: tool.lastUpdated || new Date().toISOString(),
    expires_at: null,
    tags: cleanTags([], ['memory-base-migrated', 'tool-state', tool.status]),
    sensitive: false,
    active: true,
    title: tool.name || tool.id,
    project: '',
    scope: 'tool',
    state: tool.status || 'no_configurada',
    priority: tool.status === 'activa' ? 'high' : 'medium',
    user_id: tool.userId || 'luciano',
    memory_layer: 'tool_state',
    record_kind: 'tool_state',
    last_updated: tool.lastUpdated || null,
  };
}

function migrationStamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

const { file: seedFile, seed } = await findSeed();
const baseMemoryStore = await readJson(path.join(sourceDir, 'memory_records.json'), null);
const baseProjectStore = await readJson(path.join(sourceDir, 'project_state.json'), null);
const baseToolStore = await readJson(path.join(sourceDir, 'tool_state.json'), null);

const sourceMemory = baseMemoryStore?.records || seed.memoryRecords || [];
const sourceProjects = baseProjectStore?.projects || seed.projectStates || [];
const sourceTools = baseToolStore?.tools || seed.toolStates || [];
const candidates = [
  ...sourceMemory.map(migratedMemory),
  ...sourceProjects.map(migratedProject),
  ...sourceTools.map(migratedTool),
];

const rejected = candidates.filter((item) => !item.id || !item.content || SECRET_VALUE_RE.test(item.content));
const safeCandidates = candidates.filter((item) => !rejected.includes(item));
const factsFile = path.join(targetDir, 'facts.jsonl');
const eventsFile = path.join(targetDir, 'events.jsonl');
const existing = await readJsonl(factsFile);
const existingIds = new Set(existing.map((item) => item.id));
const existingActiveContent = new Set(existing.filter((item) => item.active !== false).map((item) => `${item.type}::${item.content}`));
const additions = safeCandidates.filter((item) => !existingIds.has(item.id) && !existingActiveContent.has(`${item.type}::${item.content}`));

const report = {
  mode: apply ? 'apply' : 'dry-run',
  seedFile,
  sourceDir,
  targetDir,
  source: {
    memories: sourceMemory.length,
    projects: sourceProjects.length,
    tools: sourceTools.length,
  },
  targetBefore: existing.length,
  additions: additions.length,
  skippedExisting: safeCandidates.length - additions.length,
  rejected: rejected.map((item) => ({ id: item.id, reason: !item.content ? 'empty_content' : 'possible_secret_value' })),
  records: additions.map((item) => ({
    id: item.id,
    type: item.type,
    memory_layer: item.memory_layer,
    record_kind: item.record_kind,
    state: item.state,
  })),
};

if (apply) {
  await mkdir(targetDir, { recursive: true });
  const backupDir = path.join(targetDir, '_migration_backups', `pre-memory-base-${migrationStamp()}`);
  await mkdir(backupDir, { recursive: true });
  for (const file of [factsFile, eventsFile]) {
    try {
      await copyFile(file, path.join(backupDir, path.basename(file)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  const merged = [...existing, ...additions];
  const temporaryFile = `${factsFile}.phase1.tmp`;
  await writeFile(temporaryFile, merged.map((item) => JSON.stringify(item)).join('\n') + (merged.length ? '\n' : ''), 'utf8');
  await rename(temporaryFile, factsFile);
  await appendFile(eventsFile, `${JSON.stringify({
    ts: new Date().toISOString(),
    action: 'migrate_memory_base',
    source: seedFile,
    added: additions.length,
    rejected: rejected.length,
    backup_dir: backupDir,
  })}\n`, 'utf8');
  report.backupDir = backupDir;
  report.targetAfter = (await readJsonl(factsFile)).length;
}

console.log(JSON.stringify(report, null, 2));

