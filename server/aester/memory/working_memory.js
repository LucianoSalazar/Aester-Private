import { readFile, writeFile } from 'fs/promises';
import { WORKING_FILE, ensureMemoryStore } from './memory_store.js';
import { safePublicText } from '../security/security_manager.js';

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

function defaultWorkingMemory() {
  return {
    current_project: 'Aester',
    current_phase: 'memoria conversacional de Aester',
    last_task: 'cerramos Music Control y pasamos a memoria conversacional de Aester',
    last_bug: '',
    conversation_started: false,
    last_user_intent: '',
    last_topic: '',
    last_deep_question: '',
    last_response_type: '',
    should_greet: true,
    last_user_message: '',
    topics: ['Aester', 'Music Control', 'memoria conversacional'],
    updated_at: nowIso(),
  };
}

export async function loadWorkingMemory() {
  await ensureMemoryStore();
  try {
    const parsed = JSON.parse(await readFile(WORKING_FILE, 'utf8'));
    return { ...defaultWorkingMemory(), ...parsed };
  } catch {
    return defaultWorkingMemory();
  }
}

export async function saveWorkingMemory(data = {}) {
  await ensureMemoryStore();
  const next = {
    ...defaultWorkingMemory(),
    ...data,
    current_project: safePublicText(data.current_project || data.project || 'Aester', 120),
    current_phase: safePublicText(data.current_phase || data.phase || defaultWorkingMemory().current_phase, 180),
    last_task: safePublicText(data.last_task || defaultWorkingMemory().last_task, 260),
    last_bug: safePublicText(data.last_bug || '', 220),
    conversation_started: Boolean(data.conversation_started),
    last_user_intent: safePublicText(data.last_user_intent || '', 80),
    last_topic: safePublicText(data.last_topic || '', 160),
    last_deep_question: safePublicText(data.last_deep_question || '', 220),
    last_response_type: safePublicText(data.last_response_type || '', 80),
    should_greet: data.should_greet !== false ? Boolean(data.should_greet ?? true) : false,
    last_user_message: safePublicText(data.last_user_message || '', 220),
    topics: [...new Set([].concat(data.topics || defaultWorkingMemory().topics).map((topic) => safePublicText(topic, 80)).filter(Boolean))].slice(0, 12),
    updated_at: nowIso(),
  };
  await writeFile(WORKING_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

export async function updateWorkingMemory(updates = {}) {
  const current = await loadWorkingMemory();
  return saveWorkingMemory({
    ...current,
    ...updates,
    topics: [...new Set([...(current.topics || []), ...([].concat(updates.topics || []))])],
  });
}

export async function noteConversationContext(message = '', route = {}) {
  const text = fold(message);
  const conversationKind = route?.conversation?.kind || '';
  const routeKind = route?.kind || '';
  const intent = conversationKind && conversationKind !== 'unknown' ? conversationKind : routeKind || conversationKind;
  const updates = {
    conversation_started: true,
    should_greet: false,
    last_user_intent: intent,
    last_response_type: route?.data?.mode || route?.kind || '',
    last_user_message: safePublicText(message, 220),
  };
  const topics = [];

  if (/\baester\b/.test(text)) {
    updates.current_project = 'Aester';
    topics.push('Aester');
  }
  if (/\b(memoria|recuerdo|recuerdos|personality|personalidad|conversacional)\b/.test(text)) {
    updates.current_phase = 'memoria conversacional de Aester';
    updates.last_task = 'estamos implementando memoria conversacional e identidad humana de Aester';
    topics.push('memoria conversacional');
  }
  if (/\b(music control|spotify|youtube|musica)\b/.test(text)) {
    topics.push('Music Control');
  }
  if (/\b(bug|error|falla|rompe|timeout|gris|pixelado|no funciona|no anda|se cae)\b/.test(text)) {
    updates.last_bug = safePublicText(message, 220);
    updates.last_topic = 'bug tecnico';
    topics.push('bug');
  }
  if (/\b(hoy me fue mal|me fue mal|estoy cansado|estoy agotado|estoy saturado|no doy mas)\b/.test(text)) {
    updates.last_topic = 'acompanamiento personal';
    topics.push('acompanamiento personal');
  }
  if (/\b(que quieres|proposito|suenos|quien eres|que eres|me entiendes|que eres para mi)\b/.test(text)) {
    updates.last_deep_question = safePublicText(message, 220);
    updates.last_topic = 'identidad profunda de Aester';
    topics.push('identidad profunda');
  }
  if (!updates.last_topic && intent && !['unknown', 'conversation_continuation', 'quick_reply', 'basic_greeting'].includes(intent)) {
    updates.last_topic = intent;
  }
  if (route?.kind && route.kind !== 'chat') topics.push(route.kind);

  return updateWorkingMemory({ ...updates, topics });
}

export async function buildWorkingMemoryBlock() {
  const working = await loadWorkingMemory();
  return [
    'Working memory actual:',
    `- Proyecto activo: ${working.current_project || 'Aester'}.`,
    `- Fase actual: ${working.current_phase || 'sin fase registrada'}.`,
    working.last_task ? `- Ultima tarea: ${working.last_task}.` : '',
    working.last_bug ? `- Ultimo bug: ${working.last_bug}.` : '',
    `- Conversacion iniciada: ${working.conversation_started ? 'si' : 'no'}; saludar de nuevo: ${working.should_greet ? 'si' : 'no'}.`,
    working.last_user_intent ? `- Ultima intencion: ${working.last_user_intent}.` : '',
    working.last_topic ? `- Ultimo tema: ${working.last_topic}.` : '',
    working.last_deep_question ? `- Ultima pregunta profunda: ${working.last_deep_question}.` : '',
    (working.topics || []).length ? `- Temas recientes: ${working.topics.slice(0, 8).join(', ')}.` : '',
  ].filter(Boolean).join('\n');
}

export async function answerWorkingMemoryQuestion(message = '') {
  const text = fold(message);
  if (!/\b(que estabamos haciendo|que estabamos trabajando|en que estabamos|que venia ahora|que sigue)\b/.test(text)) {
    return null;
  }
  const working = await loadWorkingMemory();
  if (!working.current_project && !working.last_task && !working.current_phase) {
    return 'No tengo un registro claro de lo ultimo que estabamos haciendo. Podemos fijarlo ahora si quieres.';
  }
  const lastTask = working.last_task || `estabamos trabajando en ${working.current_project || 'Aester'}`;
  const phase = working.current_phase ? ` La fase activa es ${working.current_phase}.` : '';
  const project = working.current_project || 'Aester';
  const projectLine = /\baester\b/i.test(`${lastTask} ${phase}`) ? '' : ` Proyecto activo: ${project}.`;
  return `${lastTask.charAt(0).toUpperCase()}${lastTask.slice(1)}.${phase}${projectLine}`.replace(/\.\./g, '.');
}

export async function answerConversationContinuation(message = '') {
  const text = fold(message);
  if (!/\b(y ahora que hacemos|ahora que hacemos|que hacemos ahora|y ahora|sigamos|continuemos|que sigue|por donde seguimos|siguiente paso)\b/.test(text)) {
    return null;
  }
  const working = await loadWorkingMemory();
  const topic = working.last_topic || working.last_user_intent || 'lo que veniamos viendo';
  if (/identidad profunda|purpose|identity|relationship|project_meaning/.test(fold(topic))) {
    return 'Sigamos con eso, mi rey. El punto es mantener a Aester cercano, util y honesto: con proposito claro, memoria sin invadir y limites sanos para no fingir humanidad.';
  }
  if (/bug|error|falla|tecnico/.test(fold(topic)) || working.last_bug) {
    return 'Ahora vamos a separar el problema, querido. Primero vemos si el fallo viene del frontend, del backend o del motor local. Nada de tocar todo a la vez: una prueba chica, resultado claro y recien ahi movemos la siguiente pieza.';
  }
  return `Ya, sigamos con eso. Lo ultimo que tenia como hilo era ${topic}; lo bajamos a una accion concreta y avanzamos paso a paso.`;
}
