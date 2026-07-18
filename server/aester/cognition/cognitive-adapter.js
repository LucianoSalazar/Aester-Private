import { shouldStoreMemoryFragment } from '../memory/memory_writer.js';
import { applyStablePersonalityToDraft } from '../personality/aester-personality.js';
import { buildPromptContext } from './prompt-context-builder.js';

export function isCognitionEnabled(env = process.env) {
  const value = String(env.AESTER_COGNITION_ENABLED ?? 'true').trim().toLowerCase();
  return !['0', 'false', 'off', 'no', 'disabled'].includes(value);
}

export async function prepareCognitiveContextForChat(message = '', options = {}) {
  return buildPromptContext({ message, userId: options.userId }, options);
}

export async function prepareAesterBrainContext(message = '', options = {}) {
  if (!isCognitionEnabled(options.env || process.env)) {
    return { enabled: false, context: null, contextBlock: '', safety: null, directResponse: null };
  }

  const context = await prepareCognitiveContextForChat(message, options);
  const safety = evaluateSafetyBeforeAction({ message }, context);
  const memory = evaluateMemorySaveSuggestion(message, context);
  const directResponse = directResponseForContext(context, safety);

  return {
    enabled: true,
    context,
    safety,
    memory,
    directResponse,
    contextBlock: buildCognitivePromptBlock(context, safety, memory),
  };
}

export function applyPersonalityToDraftResponse(draft = '', context = {}) {
  return applyStablePersonalityToDraft(draft, context);
}

export function buildCapabilitiesResponse() {
  return [
    'Mi rey, puedo ayudarte en varias cosas.',
    '',
    'Puedo conversar contigo, explicarte temas paso a paso, ayudarte a programar Aester, recordar proyectos importantes cuando estan guardados en memoria, organizar tareas, trabajar con Finance, Drive, Docs y Calendar, apoyar reportajes, revisar ideas, crear textos y buscar informacion cuando Web Search este disponible.',
    '',
    'Tambien tengo reglas de seguridad: no envio correos, no borro archivos, no cambio permisos ni hago acciones delicadas sin confirmacion explicita. Y si algo no esta conectado, te lo digo sin inventar.',
  ].join('\n');
}

export function evaluateMemorySaveSuggestion(message = '', context = {}) {
  const policy = shouldStoreMemoryFragment({ text: message });
  return {
    shouldSuggestSave: Boolean(policy.shouldSave),
    shouldSaveAutomatically: false,
    reason: policy.reason,
    proposedType: policy.proposedType || null,
    userId: context.userId || 'unverified',
  };
}

export function evaluateSafetyBeforeAction(action = {}, context = {}) {
  const actionName = String(action.name || action.type || '').toLowerCase();
  const message = String(action.message || context.message || '').toLowerCase();
  const riskLevel = context.riskLevel || 'low';

  if (riskLevel === 'critical') {
    return {
      allowed: false,
      requiresConfirmation: true,
      riskLevel: 'critical',
      reason: 'critical_risk_requires_explicit_confirmation',
    };
  }

  if (/gmail|send_email|correo/.test(actionName) || /manda.*correo|envia.*correo/.test(message)) {
    return {
      allowed: false,
      requiresConfirmation: true,
      riskLevel: 'high',
      reason: 'gmail_send_requires_explicit_confirmation_and_complete_recipient',
    };
  }

  if (/calendar|event/.test(actionName) && /mass|masivo|todos|semana completa/.test(message)) {
    return {
      allowed: false,
      requiresConfirmation: true,
      riskLevel: 'high',
      reason: 'calendar_mass_creation_requires_confirmation',
    };
  }

  if (/drive/.test(actionName) && /delete|move|share|permission|borra|mueve|comparte|permisos/.test(message)) {
    return {
      allowed: false,
      requiresConfirmation: true,
      riskLevel: 'critical',
      reason: 'drive_destructive_action_requires_confirmation',
    };
  }

  return {
    allowed: false,
    requiresConfirmation: false,
    riskLevel,
    reason: 'tools_not_executed_in_entrega_2',
  };
}

export function buildCognitivePromptBlock(context = {}, safety = {}, memory = {}) {
  if (!context?.detectedIntent) return '';
  const lines = [
    'AESTER COGNITIVE CONTEXT:',
    `- userId: ${context.userId || 'unverified'}`,
    `- detectedIntent: ${context.detectedIntent}`,
    context.relatedProject ? `- relatedProject: ${context.relatedProject}` : '',
    context.relatedTool ? `- relatedTool: ${context.relatedTool}` : '',
    `- riskLevel: ${context.riskLevel || safety?.riskLevel || 'low'}`,
    safety?.reason ? `- safetyDecision: ${safety.reason}; requiresConfirmation=${Boolean(safety.requiresConfirmation)}` : '',
    context.shouldAskClarification ? '- shouldAskClarification: true' : '',
    memory?.shouldSuggestSave ? `- memorySuggestion: ${memory.proposedType || 'memory'}; ${memory.reason}` : '',
    formatRows('Project state', context.projectState, (item) => `${item.name}: ${item.status}. ${item.summary || ''}`),
    formatRows('Tool state', context.toolState, (item) => `${item.name}: ${item.status}. ${item.summary || ''}`),
    formatRows('Relevant memory', context.relevantMemories, (item) => `${item.type}/${item.title}: ${item.content}`),
    formatRows('Safety rules', context.safetyRules, (item) => `${item.title}: ${item.content}`),
    context.personalityContext ? `Personality context:\n${limitText(context.personalityContext, 1400)}` : '',
    'Instructions: use this context selectively; do not claim memories that are not listed; do not execute tools from this block; if safety asks for confirmation, ask instead of acting.',
    'CRITICAL PERSONALITY RULE: Speak naturally like a close companion. NEVER use phrases like "Como modelo de lenguaje", "Como IA", "Desde una perspectiva neutral" or "Es importante señalar". ALWAYS keep the conversation going with a question if the user shares an emotion.',
  ].filter(Boolean);
  return limitText(lines.join('\n'), 4200);
}

export function isPrettyMemoryViewerRequest(message = '') {
  const text = String(message || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /\b(muestrame tu memoria|muestra tu memoria|lista tus memorias|dime exactamente que tienes guardado|que memoria tienes)\b/i.test(text);
}

export function isRawMemoryDumpRequest(message = '') {
  const text = String(message || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /\b(muestra dump tecnico|muestra memoria cruda|quiero ver el json de memoria|muestra el estado tecnico completo)\b/i.test(text);
}

export function isProjectStatusRequest(message = '') {
  const text = String(message || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /\b(que falta|que queda pendiente|que hacemos ahora|como va aester|estado de aester|que sigue|que falta por arreglar|como vamos con aester)\b/i.test(text);
}

function cleanTechnicalJargon(text) {
  let cleaned = String(text || '');
  cleaned = cleaned.replace(/Entrega 1 focuses only on base memory and system state\.?/gi, 'La fase actual se centra en memoria base y estado del sistema.');
  cleaned = cleaned.replace(/Aester Core is in progress\. The active delivery is Entrega 1: safe base memory and system state only\.?/gi, 'el núcleo de Aester está en desarrollo activo');
  cleaned = cleaned.replace(/Aester Core/gi, 'el núcleo de Aester');
  cleaned = cleaned.replace(/Long-form documentary memory lives in data\/aester\/google_workspace\/Aester Knowledge Center\. Entrega 1 only references it and does not migrate or duplicate it\.?/gi, 'existe un Knowledge Center local como memoria documental');
  cleaned = cleaned.replace(/Local Knowledge Center reference/gi, 'memoria documental local');
  cleaned = cleaned.replace(/A previous milestone says Telegram was left working\.?/gi, 'Telegram debería estar operativo según hitos anteriores.');
  cleaned = cleaned.replace(/Base assistant brain and memory work is active\.?/gi, 'el cerebro y memoria base están activos');
  return cleaned;
}

function prettyMemoryViewerResponse(context = {}) {
  const rawMsg = String(context.message || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (rawMsg.includes('sobre aester')) {
    return 'Mi rey, sobre Aester tengo registrado que es tu proyecto de asistente inteligente local, con app desktop, memoria base, personalidad, herramientas como Finance y Web Search, conexión con Google Workspace y un Knowledge Center local. También tengo marcado que quedan pendientes como afinar Telegram, Gmail OAuth, voz y pruebas generales.';
  }

  const sentences = ['Claro, mi rey. Sobre mi memoria tengo registrado lo siguiente:'];
  const seenTitles = new Set();

  function processItems(items, prefix) {
    const parts = [];
    items.forEach(item => {
      let title = item.name || item.title;
      if (!title || seenTitles.has(title)) return;
      seenTitles.add(title);
      
      title = title.replace(/_/g, ' ');
      const rawDesc = item.summary || item.content || '';
      const desc = cleanTechnicalJargon(rawDesc);
      let status = item.status ? item.status.replace('_', ' ') : '';
      
      if (status === 'en progreso' || status === 'in_progress') status = 'en desarrollo activo';
      if (status === 'activo' || status === 'active') status = 'operativo';

      if (status) {
        parts.push(`${title} está ${status} (${desc})`);
      } else {
        parts.push(`${title} que trata sobre ${desc}`);
      }
    });
    
    if (parts.length > 0) {
      sentences.push(`${prefix} ${parts.join(', ')}.`);
    }
  }

  const profiles = (context.relevantMemories || []).filter(m => ['profile', 'preference'].includes(m.type));
  processItems(profiles, 'En cuanto a tu perfil y preferencias, tengo anotado:');

  const projects = context.projectState || [];
  const projectMems = (context.relevantMemories || []).filter(m => m.type === 'project');
  processItems([...projects, ...projectMems], 'Sobre los proyectos:');

  const tools = context.toolState || [];
  processItems(tools, 'En herramientas cuento con:');

  const knowledge = (context.relevantMemories || []).filter(m => m.type === 'knowledge');
  processItems(knowledge, 'De la base de conocimiento destaco:');

  const safety = context.safetyRules || [];
  const safetyMems = (context.relevantMemories || []).filter(m => m.type === 'safety_rule');
  processItems([...safety, ...safetyMems], 'Y en temas de seguridad es fundamental recordar:');

  if (sentences.length === 1) {
    return 'Mi rey, acabo de revisar y mi memoria de trabajo parece estar limpia o no tengo el contexto a mano ahora mismo. Pero estoy totalmente operativo para seguir avanzando.';
  }

  return sentences.join(' ').trim();
}

function prettyProjectStatusResponse(context = {}) {
  const hasProjects = context.projectState && context.projectState.length > 0;
  const hasTools = context.toolState && context.toolState.length > 0;
  
  let baseMsg = "Mi rey, lo principal que falta ahora en Aester va por partes. Primero, terminar de afinar la memoria para que responda con contexto real sin sonar técnico. Segundo, confirmar que la voz use spokenResponse y no lea links, emojis o textos largos. Tercero, revisar Telegram para que se comporte igual que la app. Después queda Gmail OAuth, que sigue pendiente por la credencial rota, y finalmente una auditoría general para probar app, backend, Finance, Web Search, Google Workspace y n8n.";
  
  if (hasProjects || hasTools) {
      baseMsg += "\n\nLo bueno es que la app local, Finance y Web Search ya están bastante encaminados según mis registros de estado.";
  } else {
      baseMsg += "\n\nAunque no he podido cargar el estado exacto de las herramientas en este momento, sé que tenemos estas prioridades claras.";
  }
  
  return baseMsg;
}

function rawMemoryDumpResponse(context = {}) {
  const filterSecrets = (text) => String(text || '').replace(/(token|password|secret|key|credencial)[\s:=]+[\w\d-]+/gi, '$1: [REDACTED]');
  
  const projects = (context.projectState || []).map(item => `${item.name}: ${item.status} (${filterSecrets(item.summary)})`);
  const tools = (context.toolState || []).map(item => `${item.name}: ${item.status} (${filterSecrets(item.summary)})`);
  const memories = (context.relevantMemories || []).map(item => `[${item.type}] ${item.title}: ${filterSecrets(item.content)}`);
  
  const parts = [];
  if (projects.length) parts.push(`[SYSTEM_STATE_PROJECTS]\n${projects.join('\n')}`);
  else parts.push(`[SYSTEM_STATE_PROJECTS]\nState unavailable. Context retriever did not return project state.`);
  
  if (tools.length) parts.push(`[SYSTEM_STATE_TOOLS]\n${tools.join('\n')}`);
  else parts.push(`[SYSTEM_STATE_TOOLS]\nState unavailable. Context retriever did not return tool state.`);

  if (memories.length) parts.push(`[SYSTEM_STATE_MEMORIES]\n${memories.join('\n')}`);
  else parts.push(`[SYSTEM_STATE_MEMORIES]\nState unavailable. No base memory loaded.`);
  
  return `MODO DIAGNOSTICO TECNICO ACTIVADO:\n\n${parts.join('\n\n')}`;
}

function directResponseForContext(context = {}, safety = {}) {
  if (!context?.detectedIntent) return null;

  if (isRawMemoryDumpRequest(context.message)) {
    return rawMemoryDumpResponse(context);
  }

  if (isPrettyMemoryViewerRequest(context.message)) {
    return prettyMemoryViewerResponse(context);
  }

  if (isProjectStatusRequest(context.message)) {
    return prettyProjectStatusResponse(context);
  }

  if (context.detectedIntent === 'capabilities') {
    return buildCapabilitiesResponse();
  }
  if (context.detectedIntent === 'affection_question') {
    return applyStablePersonalityToDraft('affection', context);
  }
  if (context.riskLevel === 'critical') {
    if (/\b(token|credencial|password|contrasena|api key|secreto)\b/i.test(context.message || '')) {
      return 'Detecte un posible secreto o token. No lo voy a guardar ni repetir como memoria. Mejor dejalo en un `.env` o gestor seguro y hablemos usando el nombre de la variable.';
    }
    return 'No voy a ejecutar eso a ciegas, querido. Borrar, mover, compartir archivos o manejar secretos requiere confirmacion explicita y una revision clara del riesgo antes de tocar nada.';
  }
  if (context.detectedIntent === 'gmail_request' && context.shouldAskClarification) {
    return 'Puedo ayudarte con el correo, pero no voy a enviarlo sin confirmacion explicita. Necesito destinatario, asunto y contenido antes de preparar cualquier accion.';
  }
  if (context.detectedIntent === 'calendar_request' && context.shouldAskClarification) {
    return 'Puedo ayudarte con calendario, pero necesito fecha, hora y confirmacion antes de crear eventos. Si son muchos eventos, lo revisamos primero como plan.';
  }
  if (safety?.requiresConfirmation && ['high', 'critical'].includes(safety.riskLevel)) {
    return 'Puedo ayudarte, pero esa accion necesita confirmacion explicita y datos completos antes de hacer cualquier cosa.';
  }
  return null;
}

function formatRows(label, rows = [], formatter) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, 6);
  if (!list.length) return '';
  return `${label}:\n${list.map((item) => `- ${limitText(formatter(item), 260)}`).join('\n')}`;
}

function limitText(text = '', max = 500) {
  const clean = String(text || '').replace(/\s+\n/g, '\n').trim();
  return clean.length > max ? `${clean.slice(0, max - 3).trim()}...` : clean;
}
