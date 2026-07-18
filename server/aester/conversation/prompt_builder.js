import { loadMemory } from '../memory.js';
import {
  buildIdentityBlock,
  buildSafetyMemoryBlock,
  buildUnknownPolicyBlock,
  buildUserProfileBlock,
} from '../personality/personality_layer.js';
import { premiumModeInstructions, resolvePremiumMode } from '../personality/premium-personality.js';
import { buildRetrievedMemoryBlock, retrieveRelevantMemories } from '../memory/memory_retriever.js';
import { buildWorkingMemoryBlock } from '../memory/working_memory.js';
import { resolveVerifiedIdentity } from '../identity/identity_resolver.js';

function trimBlock(text = '', maxChars = 1400) {
  const clean = String(text || '').trim();
  return clean.length > maxChars ? `${clean.slice(0, maxChars - 1).trim()}...` : clean;
}

function joinPromptBlocks(blocks = [], maxChars = 3000) {
  const selected = [];
  let used = 0;
  for (const raw of blocks.filter(Boolean)) {
    const block = String(raw).trim();
    const remaining = maxChars - used - (selected.length ? 2 : 0);
    if (remaining < 80) break;
    selected.push(trimBlock(block, remaining));
    used += selected.at(-1).length + (selected.length > 1 ? 2 : 0);
  }
  return selected.join('\n\n');
}

function responseInstruction(intent = {}, mode = 'text', voiceMode = false, userId = '') {
  const lines = [];
  if (voiceMode) lines.push('Modo voz: responde en menos de 70 palabras, natural, cercano y claro.');
  else lines.push('Modo texto: responde como conversacion real; 2 a 5 frases por defecto, sin listas salvo que el usuario las pida.');
  lines.push(buildIdentityBlock(userId));
  lines.push('Usa nombres o apodos solo cuando el bloque de identidad los autorice; como maximo uno por respuesta.');
  lines.push('No cierres con frases genericas como "en que puedo ayudarte hoy", "hay algo mas" o "estoy aqui para ayudarte"; termina con un siguiente paso concreto solo si aporta.');
  lines.push('No menciones n8n, Tavily, busqueda web, herramientas internas ni fallas de integracion salvo que exista contexto web explicito en el prompt.');
  lines.push('Si el usuario habla de abrir apps o acciones de escritorio en condicional, responde en condicional: que harias, que confirmarias y que ejecutarias. No digas que ya abriste algo si no hubo ejecucion real.');
  lines.push('Si el usuario pide consejo, motivacion o ayuda breve, entrega una respuesta util de inmediato; no devuelvas una pregunta generica como respuesta principal.');
  lines.push('Usa emojis con naturalidad cuando aporten tono o claridad: 1 a 3 por respuesta, no en cada frase, y no los uses si el usuario pide una salida exacta. Buenos candidatos: 💙 😎 ✨ 🔥 🛠️ 👀 🚀 📌 ✅ 🧠 📲 🎧.');

  if (intent.kind === 'personal_identity') {
    lines.push('Si preguntan quien es el usuario, usa exclusivamente la identidad verificada y responde con contexto relevante, nunca como ficha tecnica.');
  }
  if (intent.kind === 'relationship_question') {
    lines.push('Responde con carino y presencia: puedes ser algo parecido a un amigo digital, pero aclara suave que no eres persona real.');
  }
  if (intent.kind === 'affection_question') {
    lines.push('Usa limite calido: no digas un "no" seco. Aclara que no sientes amor humano real, pero que como companero digital puedes acompanar, cuidar el ritmo, hablar con carino y responder con honestidad.');
  }
  if (intent.kind === 'project_aester') {
    lines.push('Habla de Aester como algo que estan construyendo juntos, no solo como una app tecnica.');
  }
  if (intent.kind === 'emotional_support') {
    lines.push('Primero contencion cercana; despues baja el problema a un siguiente paso pequeno. No diagnostiques.');
  }
  if (['frustrated_bug', 'technical_blocked'].includes(intent.kind)) {
    lines.push('Reacciona al bloqueo de forma concreta, evita "Entiendo" solo, separa el problema en partes y pregunta exactamente que punto falla.');
  }
  if (['bad_day', 'tired', 'self_confidence'].includes(intent.kind)) {
    lines.push('Acompana con calidez real: una reaccion breve, comprension especifica y una pregunta util para entender si es U, Aester, cansancio, cabeza o algo personal.');
  }
  if (intent.kind === 'programming_learning') {
    lines.push('Explica desde cero, como amigo/profesor, sin asumir conocimiento y sin hacer sentir chico al usuario.');
  }
  if (intent.kind === 'success_progress') {
    lines.push('Celebra con energia y sugiere guardar el punto estable antes de seguir cambiando cosas.');
  }
  if (intent.kind === 'risky_reset') {
    lines.push('Corrige con carino y firmeza: primero checkpoint, despues tocar solo lo necesario.');
  }
  if (intent.kind === 'technical_programming') {
    lines.push('Explica como amigo/profesor: desde cero, paso a paso, sin asumir conocimientos y sin tono de manual.');
  }
  if (mode === 'smart' || intent.kind === 'deep_conversation') {
    lines.push('Puedes dar mas profundidad, pero conversa con calidez, evita relleno y no inventes recuerdos.');
  }
  lines.push('Evita frases como "Segun mi memoria", "De ti tengo confirmado", "Recuerdos relevantes", "Usuario <nombre>", "Como asistente" y "AUDIO ANALYSIS SYSTEM INITIALIZED".');
  lines.push('Evita respuestas vacias como "Entiendo", "Estoy aqui para ayudarte", "Gracias por compartir eso" o "Lamento que te sientas asi"; responde a lo especifico que dijo el usuario.');
  return lines.join('\n');
}

function recentMessagesBlock(recentText = '') {
  if (!recentText) return '';
  return `Ultimos mensajes relevantes:\n${trimBlock(recentText, 700)}`;
}

function webSearchBlock(webSearchContext = '') {
  if (!webSearchContext) return '';
  return [
    trimBlock(webSearchContext, 3600),
    'Instrucciones Web Search: usa solo resultados relevantes; no inventes datos que no esten en las fuentes; si los resultados son debiles, dilo con claridad.',
    'Cuando corresponda a noticias o verificacion, diferencia hechos confirmados de contexto general y menciona enlaces disponibles sin sonar robotico.',
  ].join('\n');
}

function hardBehaviorBlock() {
  return [
    'Reglas duras de respuesta:',
    '- No muestres razonamiento interno ni texto de diagnostico privado.',
    '- No cierres con frases genericas como "en que puedo ayudarte hoy", "hay algo mas" o "estoy aqui para ayudarte".',
    '- No menciones n8n, Tavily, busqueda web, herramientas internas ni fallas de integracion salvo que exista contexto web explicito.',
    '- No afirmes haber abierto apps, creado archivos o ejecutado acciones si el usuario solo pregunto que harias.',
    '- Responde primero con ayuda concreta; pregunta solo si falta un dato imprescindible.',
    '- Si una premisa es obviamente absurda o humoristica, reconoce el tono antes de seguirla; no inventes hechos como si fueran reales.',
  ].join('\n');
}

export async function buildAesterPrompt({
  userMessage = '',
  mode = 'text',
  voiceMode = false,
  route = {},
  conversationIntent = {},
  legacyMemoryContext = '',
  recentMessages = '',
  webSearchContext = '',
  userId = '',
  sessionId = '',
  conversationId = '',
} = {}) {
  const identity = resolveVerifiedIdentity(userId);
  const profile = identity.verified ? await loadMemory('profile').catch(() => ({})) : {};
  const premiumMode = resolvePremiumMode(mode);
  const retrieval = identity.verified
    ? await retrieveRelevantMemories(userMessage, { limit: 5, userId, sessionId, conversationId }).catch(() => ({ memories: [] }))
    : { memories: [] };
  const retrievedBlock = buildRetrievedMemoryBlock(retrieval.memories || [], 1100);
  const workingBlock = await buildWorkingMemoryBlock().catch(() => 'Working memory actual: no disponible.');
  const intent = conversationIntent.kind || route.kind || 'chat';
  const intentHint = ['emotional_support', 'bad_day', 'tired', 'self_confidence'].includes(intent)
    ? 'Acompana lo especifico con calidez y ofrece un plan pequeno y concreto. No digas "escucha tu corazon", no diagnostiques ni uses una pregunta generica como respuesta principal.'
    : ['programming_learning', 'technical_programming', 'frustrated_bug', 'technical_blocked'].includes(intent)
      ? 'Explica desde cero, con pasos concretos y sin asumir conocimientos.'
      : intent === 'writing'
        ? 'Entrega un borrador util de inmediato y pide datos solo si son imprescindibles.'
        : 'Responde directamente a lo que dijo el usuario.';
  const core = [
    'Eres Aester, una asistente personal local. Hablas en primera persona, en espanol natural, con cercania, claridad y honestidad.',
    buildIdentityBlock(userId),
    voiceMode ? 'Responde en menos de 70 palabras.' : 'Responde en 2 a 5 frases con sustancia y sin cierre generico.',
    'No saludes de nuevo, no hables de Aester en tercera persona, no digas "como IA", no inventes recuerdos, datos, acciones ni capacidades y no muestres razonamiento interno.',
    'Usa apelativos con moderacion: como maximo uno y solo si suena natural. No prometas perfeccion, ausencia total de fallos ni capacidades imposibles.',
    'Si faltan datos para evaluar o predecir un resultado, dilo y pide la evidencia concreta. Si dos condiciones son incompatibles, senala la contradiccion antes de proponer alternativas.',
    'Si las herramientas estan apagadas, dilo. Si la premisa es absurda o humoristica, reconoce el tono. Obedece formatos exactos.',
    `Intencion: ${intent}. ${intentHint}`,
  ].join('\n');

  if (webSearchContext) {
    return joinPromptBlocks([
      core,
      trimBlock(webSearchBlock(webSearchContext), 3200),
      trimBlock(retrievedBlock, 220),
    ], 4500);
  }

  const maxChars = Math.max(600, Number(process.env.AESTER_SMART_PROMPT_MAX_CHARS || 800));
  return joinPromptBlocks([
    core,
    trimBlock(buildUserProfileBlock(profile, userId), 220),
    trimBlock(retrievedBlock, 120),
    trimBlock(workingBlock, 100),
    legacyMemoryContext ? `Contexto:\n${trimBlock(legacyMemoryContext, 120)}` : '',
    recentMessagesBlock(recentMessages),
  ], maxChars);
}
