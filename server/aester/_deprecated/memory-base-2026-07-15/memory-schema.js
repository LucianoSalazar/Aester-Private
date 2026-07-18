export const DEFAULT_USER_ID = process.env.AESTER_DEFAULT_USER_ID || 'luciano';

export const MEMORY_TYPES = Object.freeze([
  'profile',
  'preference',
  'project',
  'episode',
  'tool_state',
  'safety_rule',
  'knowledge',
]);

export const MEMORY_SCOPES = Object.freeze(['global', 'project', 'tool', 'session']);
export const MEMORY_SOURCES = Object.freeze(['user_explicit', 'assistant_inferred', 'system', 'tool', 'manual']);
export const MEMORY_STATUSES = Object.freeze(['active', 'superseded', 'deprecated', 'uncertain']);
export const MEMORY_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'critical']);
export const MEMORY_PRIVACY = Object.freeze(['personal', 'project', 'system']);

export const PROJECT_STATUSES = Object.freeze(['terminado', 'en_progreso', 'bloqueado', 'pendiente']);
export const TOOL_STATUSES = Object.freeze(['activa', 'pendiente', 'no_configurada']);

const SOURCE_RANK = Object.freeze({
  user_explicit: 50,
  manual: 40,
  system: 35,
  tool: 30,
  assistant_inferred: 10,
});

const PRIORITY_RANK = Object.freeze({
  low: 10,
  medium: 20,
  high: 30,
  critical: 40,
});

export function nowIso() {
  return new Date().toISOString();
}

export function normalizeUserId(userId = DEFAULT_USER_ID) {
  const clean = String(userId || '').trim().toLowerCase();
  return clean || DEFAULT_USER_ID;
}

export function foldText(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeTags(tags = []) {
  return [...new Set([].concat(tags || [])
    .flatMap((tag) => String(tag || '').split(','))
    .map((tag) => foldText(tag).replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .slice(0, 20))];
}

export function clampConfidence(value, fallback = 0.75) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}

export function sourceRank(source = 'assistant_inferred') {
  return SOURCE_RANK[source] || 0;
}

export function priorityRank(priority = 'medium') {
  return PRIORITY_RANK[priority] || 0;
}

export function normalizeMemoryRecord(input = {}, options = {}) {
  const timestamp = options.timestamp || nowIso();
  const type = MEMORY_TYPES.includes(input.type) ? input.type : 'episode';
  const priority = MEMORY_PRIORITIES.includes(input.priority) ? input.priority : (type === 'safety_rule' ? 'critical' : 'medium');
  const scope = MEMORY_SCOPES.includes(input.scope) ? input.scope : (type === 'tool_state' ? 'tool' : 'global');
  const source = MEMORY_SOURCES.includes(input.source) ? input.source : 'assistant_inferred';
  const status = MEMORY_STATUSES.includes(input.status) ? input.status : 'active';
  const privacy = MEMORY_PRIVACY.includes(input.privacy) ? input.privacy : (type === 'safety_rule' ? 'system' : 'project');

  return {
    id: String(input.id || '').trim() || `memory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    title: String(input.title || '').trim() || type,
    content: String(input.content || '').trim(),
    tags: normalizeTags(input.tags),
    project: String(input.project || '').trim(),
    scope,
    confidence: clampConfidence(input.confidence, type === 'safety_rule' ? 1 : 0.75),
    source,
    status,
    priority,
    createdAt: input.createdAt || timestamp,
    updatedAt: input.updatedAt || timestamp,
    supersedes: input.supersedes || null,
    expiresAt: input.expiresAt || null,
    privacy,
    userId: normalizeUserId(input.userId || options.userId),
  };
}

export function validateMemoryRecord(record = {}) {
  const errors = [];
  if (!record.id) errors.push('id is required');
  if (!MEMORY_TYPES.includes(record.type)) errors.push(`invalid type: ${record.type}`);
  if (!record.title) errors.push('title is required');
  if (!record.content) errors.push('content is required');
  if (!MEMORY_SCOPES.includes(record.scope)) errors.push(`invalid scope: ${record.scope}`);
  if (!MEMORY_SOURCES.includes(record.source)) errors.push(`invalid source: ${record.source}`);
  if (!MEMORY_STATUSES.includes(record.status)) errors.push(`invalid status: ${record.status}`);
  if (!MEMORY_PRIORITIES.includes(record.priority)) errors.push(`invalid priority: ${record.priority}`);
  if (!MEMORY_PRIVACY.includes(record.privacy)) errors.push(`invalid privacy: ${record.privacy}`);
  if (!record.userId) errors.push('userId is required');
  if (!Number.isFinite(Number(record.confidence)) || record.confidence < 0 || record.confidence > 1) {
    errors.push('confidence must be between 0 and 1');
  }
  return { ok: errors.length === 0, errors };
}

export function isCriticalMemory(record = {}) {
  return record.type === 'safety_rule' || record.priority === 'critical';
}

export function sameMemorySubject(a = {}, b = {}) {
  if (!a || !b) return false;
  if (normalizeUserId(a.userId) !== normalizeUserId(b.userId)) return false;
  if (a.type !== b.type || a.scope !== b.scope) return false;
  const sameTitle = foldText(a.title) && foldText(a.title) === foldText(b.title);
  const aTags = new Set(normalizeTags(a.tags));
  const hasSharedTag = normalizeTags(b.tags).some((tag) => aTags.has(tag));
  const sameProject = foldText(a.project) && foldText(a.project) === foldText(b.project);
  return Boolean(sameTitle || (hasSharedTag && (sameProject || a.scope === 'global')));
}

export function validateProjectState(project = {}) {
  const errors = [];
  if (!project.id) errors.push('project id is required');
  if (!project.name) errors.push('project name is required');
  if (!PROJECT_STATUSES.includes(project.status)) errors.push(`invalid project status: ${project.status}`);
  if (!project.userId) errors.push('userId is required');
  return { ok: errors.length === 0, errors };
}

export function validateToolState(tool = {}) {
  const errors = [];
  if (!tool.id) errors.push('tool id is required');
  if (!tool.name) errors.push('tool name is required');
  if (!TOOL_STATUSES.includes(tool.status)) errors.push(`invalid tool status: ${tool.status}`);
  if (!tool.userId) errors.push('userId is required');
  return { ok: errors.length === 0, errors };
}
