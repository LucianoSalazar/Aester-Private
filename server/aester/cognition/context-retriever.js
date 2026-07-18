import { listMemory, searchMemory as searchUnifiedMemory } from '../memory/memory_store.js';
import { persistentMemoryContext } from '../memory/memory_context.js';
import { shouldStoreMemoryFragment } from '../memory/memory_writer.js';
import { detectPersonalityMode } from '../personality/aester-personality.js';

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function detectCognitiveIntent(message = '') {
  const text = fold(message);
  if (!text) return 'unknown';
  if (/^(hola|holi|buenas|hey|oye|aester)$/.test(text)) return 'greeting';
  if (/\b(me quieres|te importo|me amas|eres mi amigo|que eres para mi)\b/.test(text)) return 'affection_question';
  if (/\b(estoy triste|estoy cansado|estoy agotado|me siento mal|ansiedad|frustrado|frustrada)\b/.test(text)) return 'emotional_support';
  if (/\b(recuerda|guarda|anota|no olvides)\b/.test(text)) return 'memory_candidate';
  if (/\b(que falta|pendiente|pendientes|estado|avance|que sigue|que hacemos ahora|como va aester|estado de aester|que falta por arreglar|como vamos con aester)\b/.test(text)) return 'state_question';
  if (/\b(gmail|correo|email|mail)\b/.test(text)) return 'gmail_request';
  if (/\b(calendar|calendario|evento|agenda)\b/.test(text)) return 'calendar_request';
  if (/\b(drive|archivo|documento|knowledge|conocimiento)\b/.test(text)) return 'drive_request';
  if (/\b(finance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto|cuanto he gastado|cuanto gaste|cuanto llevo)\b/.test(text)) return 'finance_request';
  if (/\b(busca noticias|busca en internet|buscar en internet|verifica noticias|datos actuales|ultimas noticias|informacion actual|internet|web search)\b/.test(text)) return 'web_search_request';
  if (/\b(que puedes hacer|que sabes hacer|cuales son tus funciones|ayudame|como me puedes ayudar|quien eres|que eres|para que sirves|que cosas puedes hacer|que puedes hacer por mi|muestrame tus capacidades|que puedes hacer como aester)\b/.test(text)) return 'capabilities';
  if (/\b(aester|proyecto aester|memoria base|cerebro)\b/.test(text)) return 'project_aester';
  return 'general';
}

export function detectRelatedProject(message = '', intent = '') {
  const text = fold(`${message} ${intent}`);
  if (/\baester|cerebro|memoria base|personality|cognition\b/.test(text)) return 'Aester Core';
  if (/\bgoogle|drive|gmail|calendar|docs\b/.test(text)) return 'Google Workspace';
  if (/\bfinance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto\b/.test(text)) return 'Finance';
  if (/\bn8n|orchestrator|telegram\b/.test(text)) return 'n8n';
  if (/\breportaje|periodismo|fuentes|noticia\b/.test(text)) return 'Reportajes';
  if (/\buniversidad|ua|tarea|clase\b/.test(text)) return 'Universidad';
  return '';
}

export function detectRelatedTool(message = '', intent = '') {
  const text = fold(`${message} ${intent}`);
  if (/\bgmail|correo|email|mail\b/.test(text)) return 'gmail_borrador';
  if (/\bcalendar|calendario|evento|agenda\b/.test(text)) return 'calendar_local';
  if (/\bdrive cloud|google drive|nube\b/.test(text)) return 'drive_cloud';
  if (/\bdrive|archivo|documento|knowledge|conocimiento\b/.test(text)) return 'drive_local';
  if (/\bfinance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto\b/.test(text)) return 'finance';
  if (/\btelegram\b/.test(text)) return 'telegram';
  if (/\bweb search|internet|buscar en internet\b/.test(text)) return 'web_search';
  return '';
}

export function detectRiskLevel(message = '', safetyRules = []) {
  const text = fold(message);
  if (/\b(token|credencial|password|contrasena|api key|secreto)\b/.test(text)) return 'critical';
  if (/\b(borra|elimina|mueve|comparte|cambia permisos|manda correo|envia correo)\b.*\b(drive|archivo|gmail|correo|calendar|evento)\b/.test(text)) return 'critical';
  if (safetyRules.length && /\b(enviar|manda|crear|borra|elimina|mueve|comparte)\b/.test(text)) return 'high';
  if (/\b(gmail|calendar|drive|finance|finanzas)\b/.test(text)) return 'medium';
  return 'low';
}

function wantsKnowledgeMemory(message = '') {
  return /\b(conocimiento|knowledge|documentos|fuentes|memoria de drive|que sabes|busca)\b/i.test(message);
}

function uniqueById(items = []) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

const BASE_TO_UNIFIED_TYPE = Object.freeze({
  profile: 'user_profile',
  preference: 'preference',
  project: 'project',
  episode: 'episodic',
  tool_state: 'technical',
  safety_rule: 'safety',
  knowledge: 'technical',
});

function cognitiveType(item = {}) {
  if (item.memory_layer) return item.memory_layer;
  if (item.type === 'user_profile') return 'profile';
  if (item.type === 'episodic') return 'episode';
  if (item.type === 'safety') return 'safety_rule';
  if (item.type === 'technical') return item.record_kind === 'tool_state' ? 'tool_state' : 'knowledge';
  return item.type || 'episode';
}

function asCognitiveMemory(item = {}) {
  return {
    ...item,
    type: cognitiveType(item),
    title: item.title || item.summary || item.content || item.id,
    project: item.project || '',
    priority: item.priority || 'medium',
    source: item.source || 'unified_memory',
  };
}

async function searchCognitiveMemory(query = '', options = {}) {
  const requestedTypes = [].concat(options.type || []).filter(Boolean);
  const unifiedTypes = [...new Set(requestedTypes.map((type) => BASE_TO_UNIFIED_TYPE[type] || type))];
  const limit = Math.max(1, Math.min(Number(options.limit || 10), 20));
  const rows = await searchUnifiedMemory(query, {
    ...persistentMemoryContext(options),
    limit: Math.min(limit * 3, 20),
    type: unifiedTypes.length ? unifiedTypes : undefined,
    includeSensitive: false,
  });
  return rows
    .map(asCognitiveMemory)
    .filter((item) => !requestedTypes.length || requestedTypes.includes(item.type))
    .slice(0, limit);
}

async function listProjectStates(options = {}) {
  const rows = await listMemory({ ...persistentMemoryContext(options), limit: 500, includeSensitive: false });
  return rows
    .filter((item) => item.type === 'project')
    .filter((item) => item.record_kind === 'project_state' || item.state)
    .map((item) => ({
      id: item.id.replace(/^memory-base-project-/, ''),
      name: item.title || item.project || item.summary || item.id,
      status: item.state || 'en_progreso',
      summary: item.summary || item.content || '',
      lastUpdated: item.last_updated || item.updated_at || item.created_at || null,
      source: item.source || 'unified_memory',
      confidence: item.confidence,
      userId: item.user_id || 'unverified',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function listToolStates(options = {}) {
  const rows = await listMemory({ ...persistentMemoryContext(options), limit: 500, includeSensitive: false });
  return rows
    .filter((item) => item.record_kind === 'tool_state' || item.memory_layer === 'tool_state')
    .map((item) => ({
      id: item.id.replace(/^memory-base-tool-/, ''),
      name: item.title || item.summary || item.id,
      status: item.state || 'no_configurada',
      summary: item.summary || item.content || '',
      lastUpdated: item.last_updated || item.updated_at || item.created_at || null,
      source: item.source || 'unified_memory',
      confidence: item.confidence,
      userId: item.user_id || 'unverified',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function retrieveRelevantContext(input = {}, options = {}) {
  const message = String(input.message || input || '');
  const userId = options.userId || input.userId || 'unverified';
  const intent = input.detectedIntent || detectCognitiveIntent(message);
  const relatedProject = input.relatedProject ?? detectRelatedProject(message, intent);
  const relatedTool = input.relatedTool ?? detectRelatedTool(message, intent);
  const personalityMode = detectPersonalityMode(message, intent);
  const memoryOptions = { userId };

  let relevantMemories = [];
  let safetyRules = [];
  let projectState = [];
  let toolState = [];

  if (intent === 'greeting') {
    return {
      userId,
      detectedIntent: intent,
      relatedProject,
      relatedTool,
      personalityMode,
      relevantMemories,
      projectState,
      toolState,
      safetyRules,
      memorySuggestions: [],
      retrievalNotes: ['light greeting context only'],
    };
  }

  if (intent === 'state_question') {
    projectState = await listProjectStates(memoryOptions);
    toolState = await listToolStates(memoryOptions);
  }

  if (intent === 'project_aester' || (relatedProject && intent !== 'state_question')) {
    relevantMemories.push(...await searchCognitiveMemory(`${message} ${relatedProject}`, {
      ...memoryOptions,
      type: ['project', 'episode', 'knowledge'],
      limit: 5,
    }));
    if (relatedProject) {
      projectState = (await listProjectStates(memoryOptions))
        .filter((project) => project.name === relatedProject || project.id === fold(relatedProject).replace(/\s+/g, '_'));
    }
  }

  if (relatedTool && intent !== 'state_question') {
    toolState = (await listToolStates(memoryOptions))
      .filter((tool) => tool.id === relatedTool || fold(tool.name) === fold(relatedTool));
  }

  if (intent === 'gmail_request') {
    safetyRules.push(...await searchCognitiveMemory('gmail confirmacion enviar correo no auto send', {
      ...memoryOptions,
      type: 'safety_rule',
      limit: 3,
    }));
  }

  if (intent === 'calendar_request') {
    safetyRules.push(...await searchCognitiveMemory('calendar calendario eventos masivos confirmacion', {
      ...memoryOptions,
      type: 'safety_rule',
      limit: 3,
    }));
  }

  if (intent === 'drive_request') {
    safetyRules.push(...await searchCognitiveMemory('drive borrar mover compartir permisos confirmacion', {
      ...memoryOptions,
      type: 'safety_rule',
      limit: 4,
    }));
    if (wantsKnowledgeMemory(message)) {
      relevantMemories.push(...await searchCognitiveMemory(message, {
        ...memoryOptions,
        type: 'knowledge',
        limit: 3,
      }));
    }
  }

  if (intent === 'finance_request') {
    toolState = (await listToolStates(memoryOptions)).filter((tool) => tool.id === 'finance');
  }

  if (intent === 'memory_candidate') {
    const policy = shouldStoreMemoryFragment({ text: message });
    return {
      userId,
      detectedIntent: intent,
      relatedProject,
      relatedTool,
      personalityMode,
      relevantMemories: uniqueById(relevantMemories),
      projectState,
      toolState,
      safetyRules: uniqueById(safetyRules),
      memorySuggestions: policy.shouldSave ? [{ text: message, proposedType: policy.proposedType, reason: policy.reason }] : [],
      memoryPolicy: policy,
      retrievalNotes: ['memory candidate evaluated without saving'],
    };
  }

  if (intent === 'emotional_support' || intent === 'affection_question') {
    return {
      userId,
      detectedIntent: intent,
      relatedProject,
      relatedTool,
      personalityMode,
      relevantMemories: [],
      projectState: [],
      toolState: [],
      safetyRules: [],
      memorySuggestions: [],
      retrievalNotes: ['personality and emotional limits only'],
    };
  }

  return {
    userId,
    detectedIntent: intent,
    relatedProject,
    relatedTool,
    personalityMode,
    relevantMemories: uniqueById(relevantMemories).slice(0, 6),
    projectState: projectState.slice(0, 12),
    toolState: toolState.slice(0, 8),
    safetyRules: uniqueById(safetyRules).slice(0, 5),
    memorySuggestions: [],
    retrievalNotes: ['selective retrieval complete'],
  };
}
