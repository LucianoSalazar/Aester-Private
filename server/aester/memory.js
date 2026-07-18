import { access, mkdir, readFile, readdir, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { performanceConfig } from './performance.js';
import { canSaveMemory, redactSensitiveMemory, safePublicText } from './security/security_manager.js';
import { resolveVerifiedIdentity } from './identity/identity_resolver.js';
import { currentMemoryContext, normalizeConversationContext } from './memory/memory_context.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_MEMORY_DIR = path.join(ROOT, 'data', 'aester', 'memory');
export const MEMORY_DIR = process.env.AESTER_MEMORY_DIR
  ? path.resolve(process.env.AESTER_MEMORY_DIR)
  : DEFAULT_MEMORY_DIR;

const MEMORY_FILES = {
  profile: 'profile.json',
  preferences: 'preferences.json',
  projects: 'projects.json',
  decisions: 'decisions.json',
  active_context: 'active_context.json',
  conversation_recent: 'conversation_recent.json',
  conversation_summaries: 'conversation_summaries.json',
  action_history: 'action_history.json',
  file_index: 'file_index.json',
  knowledge_interests: 'knowledge_interests.json',
  tool_usage: 'tool_usage.json',
  model_notes: 'model_notes.json',
  personality_notes: 'personality_notes.json',
  ui_preferences: 'ui_preferences.json',
  voice_preferences: 'voice_preferences.json',
  memory_index: 'memory_index.json',
};

const DEFAULT_MEMORY = {
  profile: {
    project: 'Aester',
    tone_preference: 'cercano, calido, directo, chileno natural',
    learning_style: 'paso a paso, como profesor cercano',
    main_projects: ['Aester'],
    important_context: [
      'El usuario verificado esta construyendo Aester como asistente local con identidad propia.',
      'La interfaz Aester actual es la base visual principal.',
    ],
  },
  preferences: {
    response_style: 'calido, util, directo y no corporativo',
    avoid_repetitive_greetings: true,
    avoid_corporate_tone: true,
    default_music_app: 'youtube',
    model_priority: 'speed_first',
    main_model: 'qwen2.5:1.5b',
    avoid: ['saludos repetitivos', 'tono corporativo', 'frases genericas'],
  },
  projects: { projects: [] },
  decisions: { decisions: [] },
  active_context: {
    current_project: 'Aester',
    current_focus: 'migrar memoria, personalidad, Ollama y herramientas a la nueva interfaz',
    last_user_goal: '',
    last_memory_used: [],
  },
  conversation_recent: { turns: [] },
  conversation_summaries: { summaries: [] },
  action_history: { actions: [] },
  file_index: { folders: [], recent_files: [], notes: [] },
  knowledge_interests: { areas: ['periodismo', 'programacion', 'Aester'], guidelines: {} },
  tool_usage: { tools: {} },
  model_notes: {
    default_model: 'qwen2.5:1.5b',
    engine: 'ollama',
    working_models: ['qwen2.5:1.5b', 'qwen2.5:3b', 'qwen2.5-coder:3b', 'phi3:mini'],
    avoid_as_default: ['mistral:latest'],
  },
  personality_notes: {
    style: 'masculino, cercano, calido, directo, chileno natural, inteligente y entretenido',
    avoid: ['saludos con nombre al inicio de cada respuesta', 'como modelo de IA', 'tono corporativo'],
  },
  ui_preferences: { visual_mode: 'BALANCED', layout: 'EXPANDED', memory_indicator: 'Memoria activa' },
  voice_preferences: { preferred_gender: 'male', preferred_style: 'calida, clara' },
  memory_index: { items: [] },
};

function nowIso() {
  return new Date().toISOString();
}

function id(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function mergeDefaults(current, defaults) {
  if (Array.isArray(current) && Array.isArray(defaults)) return current;
  if (current && typeof current === 'object' && defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
    const merged = { ...current };
    for (const [key, value] of Object.entries(defaults)) {
      merged[key] = key in merged ? mergeDefaults(merged[key], value) : value;
    }
    return merged;
  }
  return current ?? defaults;
}

export async function ensureMemoryFiles() {
  await mkdir(MEMORY_DIR, { recursive: true });
  for (const [category, filename] of Object.entries(MEMORY_FILES)) {
    const file = path.join(MEMORY_DIR, filename);
    try {
      await access(file);
      const data = await loadMemory(category);
      const merged = mergeDefaults(data, DEFAULT_MEMORY[category]);
      if (JSON.stringify(merged) !== JSON.stringify(data)) await saveMemory(category, merged);
    } catch {
      await saveMemory(category, DEFAULT_MEMORY[category]);
    }
  }
}

export async function loadMemory(category) {
  if (!MEMORY_FILES[category]) throw new Error(`Unknown memory category: ${category}`);
  try {
    return JSON.parse(await readFile(path.join(MEMORY_DIR, MEMORY_FILES[category]), 'utf8'));
  } catch {
    return DEFAULT_MEMORY[category];
  }
}

export async function saveMemory(category, data) {
  if (!MEMORY_FILES[category]) throw new Error(`Unknown memory category: ${category}`);
  await mkdir(MEMORY_DIR, { recursive: true });
  await writeFile(path.join(MEMORY_DIR, MEMORY_FILES[category]), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export async function loadAllMemory() {
  await ensureMemoryFiles();
  const entries = {};
  for (const category of Object.keys(MEMORY_FILES)) entries[category] = await loadMemory(category);
  return entries;
}

function compactItem(category, item) {
  if (!item || typeof item !== 'object') return redactSensitiveMemory(String(item || '').slice(0, 240));
  if (category === 'conversation_recent') {
    return redactSensitiveMemory(`usuario="${String(item.user_message || '').slice(0, 120)}"; aester="${String(item.assistant_response || '').slice(0, 120)}"`);
  }
  if (category === 'decisions') return redactSensitiveMemory(String(item.decision || item.reason || '').slice(0, 220));
  if (category === 'projects') return redactSensitiveMemory(`${item.name || item.id || 'proyecto'}: ${String(item.current_focus || item.description || '').slice(0, 180)}`);
  if (category === 'action_history') return redactSensitiveMemory(`${item.tool || item.intent || 'accion'} ok=${item.success ?? ''}`);
  return redactSensitiveMemory(JSON.stringify(item).slice(0, 240));
}

function flattenMemory(memory) {
  const rows = [];
  for (const [category, value] of Object.entries(memory)) {
    if (!value) continue;
    if (Array.isArray(value)) {
      value.forEach((item) => rows.push({ category, item, text: compactItem(category, item) }));
      continue;
    }
    if (typeof value === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        if (Array.isArray(nested)) nested.forEach((item) => rows.push({ category, item, text: compactItem(category, item) }));
        else if (typeof nested !== 'object') rows.push({ category, item: { key, value: nested }, text: `${key}: ${nested}` });
      }
    }
  }
  return rows;
}

export async function searchMemory(query, limit = 7) {
  const memory = await loadAllMemory();
  const terms = fold(query).split(/\W+/).filter((term) => term.length > 2);
  const scored = flattenMemory(memory).map((row) => {
    const haystack = fold(`${row.category} ${row.text}`);
    let score = ['profile', 'preferences', 'active_context'].includes(row.category) ? 2 : 0;
    for (const term of terms) if (haystack.includes(term)) score += 1;
    return { ...row, score };
  }).filter((row) => row.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

export async function buildPromptContext(userMessage, maxChars = 1700, userId = '') {
  const perf = performanceConfig();
  const contextLimit = Math.min(maxChars, perf.promptContextChars || maxChars);
  const memory = await loadAllMemory();
  const profile = memory.profile || {};
  const identity = resolveVerifiedIdentity(userId);
  const profileMatchesIdentity = identity.verified && String(profile.user_id || '').trim() === identity.user_id;
  const preferences = memory.preferences || {};
  const active = memory.active_context || {};
  const projects = Array.isArray(memory.projects?.projects) ? memory.projects.projects : [];
  const decisions = Array.isArray(memory.decisions?.decisions) ? memory.decisions.decisions : [];
  const interests = memory.knowledge_interests || {};
  const relevant = profileMatchesIdentity ? await searchMemory(userMessage, perf.memoryLimit || 7) : [];

  const aesterProject = projects.find((p) => fold(p.id || p.name) === 'aester') || projects[0] || {};
  const activeDecisions = decisions
    .filter((d) => (d.status || 'active') === 'active')
    .map((d) => d.decision)
    .filter(Boolean)
    .slice(-5)
    .join('; ');

  const lines = [
    'Memoria compacta de Aester:',
    profileMatchesIdentity
      ? `- Usuario verificado: ${identity.display_name}. Tono preferido: ${profile.tone_preference || preferences.response_style || ''}.`
      : identity.verified
        ? `- Usuario verificado: ${identity.display_name}; no hay un perfil asociado a este user_id.`
        : '- Usuario: identidad no verificada; no usar nombres, apodos ni datos personales de perfil.',
    `- Aprendizaje: ${profileMatchesIdentity ? (profile.learning_style || 'paso a paso') : 'sin perfil personal cargado'}.`,
    `- Preferencias: ${preferences.response_style || ''}; evitar ${(preferences.avoid || []).join(', ')}.`,
    `- Contexto activo: proyecto=${active.current_project || 'Aester'}; foco=${active.current_focus || ''}; meta=${active.current_goal || ''}.`,
    `- Proyecto Aester: ${compactItem('projects', aesterProject)}.`,
    `- Decisiones activas: ${activeDecisions}.`,
    `- Intereses utiles: ${(interests.areas || []).slice(0, 10).join(', ')}.`,
  ];

  for (const row of relevant) {
    if (['profile', 'preferences', 'active_context', 'projects', 'decisions'].includes(row.category)) continue;
    lines.push(`- ${row.category}: ${row.text}`);
  }

  let context = lines.join('\n');
  if (context.length > contextLimit) context = `${context.slice(0, contextLimit - 38).trim()}\n- Memoria recortada por velocidad.`;
  return context;
}

export async function updateActiveContext(updates) {
  const active = await loadMemory('active_context');
  const next = { ...active, ...updates, last_updated: nowIso() };
  await saveMemory('active_context', next);
  return next;
}

export async function rememberPreference(text) {
  const preferences = await loadMemory('preferences');
  const notes = Array.isArray(preferences.user_notes) ? preferences.user_notes : [];
  const policy = canSaveMemory(text);
  if (!policy.ok) return null;
  const clean = safePublicText(text, 1200);
  if (!clean) return null;
  if (!notes.some((item) => String(item.value || item) === clean)) {
    notes.push({ id: id('pref'), value: clean, created_at: nowIso() });
  }
  preferences.user_notes = notes.slice(-80);
  await saveMemory('preferences', preferences);
  return preferences.user_notes.at(-1);
}

export async function rememberDecision(text, project = 'aester') {
  const policy = canSaveMemory(text);
  if (!policy.ok) return null;
  const decisions = await loadMemory('decisions');
  const bucket = Array.isArray(decisions.decisions) ? decisions.decisions : [];
  const item = { id: id('decision'), date: nowIso(), project, decision: safePublicText(text, 1400), reason: '', status: 'active' };
  bucket.push(item);
  decisions.decisions = bucket.slice(-120);
  await saveMemory('decisions', decisions);
  return item;
}

export async function addConversationTurn(userMessage, assistantResponse, metadata = {}) {
  const context = normalizeConversationContext({ ...currentMemoryContext(), ...metadata });
  const recent = await loadMemory('conversation_recent');
  const turns = Array.isArray(recent.turns) ? recent.turns : [];
  const turn = {
    id: id('turn'),
    timestamp: nowIso(),
    user_message: safePublicText(userMessage, 1200),
    assistant_response: safePublicText(assistantResponse, 1600),
    intent: metadata.intent || 'chat',
    model_used: metadata.model || '',
    tools_used: metadata.tools || [],
    importance: metadata.importance || 'normal',
    fallback_used: Boolean(metadata.fallback_used),
    user_id: context.userId,
    session_id: context.sessionId,
    conversation_id: context.conversationId,
    namespace: context.namespace,
  };
  turns.push(turn);
  recent.turns = turns.slice(-24);
  await saveMemory('conversation_recent', recent);
  return turn;
}

export async function maybeCaptureMemory(text) {
  const lowered = fold(text);
  const policy = canSaveMemory(text);
  if (!policy.ok) return null;
  if (/\b(recuerda|no olvides|prefiero|me gusta|quiero que recuerdes)\b/.test(lowered)) return rememberPreference(text);
  if (/\b(decision importante|guarda esta decision|guardemos esta decision)\b/.test(lowered)) return rememberDecision(text);
  return null;
}

export async function memoryTimeline(limit = 7, offset = 0) {
  await ensureMemoryFiles();
  const files = await readdir(MEMORY_DIR);
  const memory = await loadAllMemory();
  const rows = flattenMemory(memory)
    .map((row) => {
      const date = row.item?.timestamp || row.item?.created_at || row.item?.date || row.item?.updated_at || '';
      const parsed = date ? new Date(date) : new Date();
      const day = Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
      return { day, topic: `${row.category}: ${row.text}`.slice(0, 180) };
    })
    .filter((row) => row.topic.trim());

  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.day)) grouped.set(row.day, []);
    grouped.get(row.day).push(row.topic);
  }

  const sortedDays = [...grouped.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const sliced = sortedDays.slice(offset, offset + limit);
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const days = sliced.map(([date, topics]) => ({
    date,
    displayDate: date.slice(5),
    label: date === today ? 'TODAY' : date === yesterday ? 'YESTERDAY' : '',
    topics: [...new Set(topics)].slice(0, 10),
  }));

  return {
    days,
    totalFiles: files.filter((file) => file.endsWith('.json')).length,
    lastUpdate: days[0]?.label || days[0]?.date || null,
    hasMore: offset + limit < sortedDays.length,
  };
}

export async function recentConversation(limit = 20, options = {}) {
  const context = normalizeConversationContext({ ...currentMemoryContext(), ...options });
  const recent = await loadMemory('conversation_recent');
  const turns = (Array.isArray(recent.turns) ? recent.turns : [])
    .filter((turn) => turn.user_id === context.userId
      && turn.session_id === context.sessionId
      && turn.conversation_id === context.conversationId)
    .slice(-limit);
  return turns.flatMap((turn) => [
    { role: 'user', content: [{ type: 'text', text: turn.user_message }], timestamp: turn.timestamp },
    { role: 'assistant', content: [{ type: 'text', text: turn.assistant_response }], timestamp: turn.timestamp, model: turn.model_used },
  ]);
}
