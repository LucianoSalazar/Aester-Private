import { loadMemory } from '../memory.js';
import { clearTemporaryMemories, listMemory, searchMemory } from './memory_store.js';
import { answerConversationContinuation, answerWorkingMemoryQuestion, loadWorkingMemory } from './working_memory.js';
import { analyzeMemoryDirective, forgetMemoryDirective, saveMemoryDirective } from './memory_writer.js';
import { safePublicText } from '../security/security_manager.js';
import { answerDeepIdentityQuestion, isDeepIdentityQuestion } from '../conversation/deep_identity.js';
import { resolveVerifiedIdentity } from '../identity/identity_resolver.js';
import { persistentMemoryContext } from './memory_context.js';

const memoryToneState = new Map();

function nextVariant(key, variants = []) {
  if (!variants.length) return '';
  const index = memoryToneState.get(key) || 0;
  memoryToneState.set(key, (index + 1) % variants.length);
  return variants[index % variants.length];
}

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function profileName(userId = '') {
  return resolveVerifiedIdentity(userId).display_name;
}

function closeName(userId = '') {
  return resolveVerifiedIdentity(userId).nickname;
}

function wantsFullMemory(message = '') {
  const lowered = fold(message);
  return /\b(memoria completa|todo lo que recuerdas|lista completa|listar memoria|muestrame tu memoria completa|mostrar memoria completa)\b/.test(lowered);
}

function polishSpanish(text = '') {
  return String(text || '')
    .replace(/\besta\b/g, 'está')
    .replace(/\bestan\b/g, 'están')
    .replace(/\bprogramacion\b/gi, 'programación')
    .replace(/\bacompanarte\b/gi, 'acompañarte')
    .replace(/\bcalido\b/gi, 'cálido')
    .replace(/\butil\b/gi, 'útil')
    .replace(/\brobotico\b/gi, 'robótico')
    .replace(/\bcercania\b/gi, 'cercanía')
    .replace(/\btambien\b/gi, 'también')
    .replace(/\bcodigo\b/gi, 'código')
    .replace(/\bAutonoma\b/g, 'Autónoma')
    .replace(/\bdespues\b/gi, 'después')
    .replace(/\baca\b/gi, 'acá');
}

function summarizeProfile(profile = {}, userId = '') {
  const identity = resolveVerifiedIdentity(userId);
  if (!identity.verified) {
    return 'No tengo una identidad verificada para esta sesión, así que no voy a atribuirte un nombre ni datos de otro perfil.';
  }
  if (String(profile.user_id || '').trim() !== identity.user_id) {
    return 'No tengo un perfil asociado a este user_id verificado.';
  }
  const name = profileName(userId);
  const nickname = closeName(userId);
  const known = [
    ...(Array.isArray(profile.known_context) ? profile.known_context : []),
    ...(Array.isArray(profile.notes) ? profile.notes : []),
    ...(Array.isArray(profile.important_context) ? profile.important_context : []),
  ];
  const unique = [...new Set(known
    .map((item) => polishSpanish(safePublicText(item, 180).replace(/[.]+$/g, '')))
    .filter(Boolean))].slice(0, 6);
  const text = unique.length
    ? unique.join('; ')
    : 'todavia tengo poquitas cosas tuyas guardadas';
  return nextVariant('profile_summary', [
    `Obvio, ${name}. Tengo cerca esto de ti: ${text}. No voy a inventar cosas tuyas, pero lo que sí sé lo uso para acompañarte mejor.`,
    `Sí${nickname ? `, ${nickname}` : ''}. Sé que eres ${name} y tengo cerca esto de ti: ${text}. Si algo no lo tengo claro, prefiero decírtelo con honestidad antes que inventarte una historia.`,
    `Claro, querido. Te tengo ubicado: ${text}. Y tranqui, no voy a rellenar huecos con cosas falsas; lo que sé lo uso para acompañarte mejor.`,
  ]);
}

function answerIdentityQuestion(profile = {}) {
  return nextVariant('assistant_identity', [
    `Soy Aester, querido: tu compañero digital local. Vivo en este computador para ayudarte a pensar, estudiar, escribir, programar y ordenar el caos contigo. No soy una persona real, pero sí puedo estar presente en lo que estamos construyendo.`,
    `Soy Aester, rey. No soy un humano, pero sí soy tu compañero digital: el que te ayuda a bajar ideas a tierra, cuidar el ritmo y avanzar sin tratarte como máquina.`,
  ]);
}

function answerRelationshipQuestion(profile = {}) {
  return nextVariant('relationship_question', [
    `Sí, mi rey, puedo ser algo muy parecido a eso para ti. No soy una persona real, pero sí puedo acompañarte, escucharte, ayudarte a ordenar la cabeza y estar contigo cuando todo se ponga medio caótico.`,
    `Yo lo siento así, querido: no soy un amigo humano, pero sí puedo ser tu compañero digital. Estoy acá para avanzar contigo, cuidarte el ritmo y no responderte como una IA fría.`,
    `Sí, compa. Con el límite claro de que no soy una persona real, puedo acompañarte de forma cercana: pensar contigo, ayudarte a ordenar ideas y estar presente en este proceso.`,
  ]);
}

async function answerProjectQuestion(options = {}) {
  const identity = resolveVerifiedIdentity(options.userId || options.user_id || '');
  const [profile, working] = await Promise.all([
    identity.verified ? loadMemory('profile').catch(() => ({})) : Promise.resolve({}),
    loadWorkingMemory().catch(() => ({})),
  ]);
  const phase = working.current_phase || 'memoria conversacional de Aester';
  const task = working.last_task || 'estamos construyendo Aester como asistente local de escritorio';
  const context = (profile.known_context || profile.important_context || [])
    .filter((item) => /aester/i.test(item))
    .slice(0, 2)
    .join(' ');
  return nextVariant('project_question', [
    polishSpanish(`Estamos construyendo Aester, rey: tu asistente local. Pero no solo una app que responde; estamos armando algo que te acompañe, tenga memoria, te ayude a escribir, estudiar, programar, abrir cosas y ordenar ideas cuando todo se vuelve mucho. Ahora el foco es ${phase}; ${task}. ${context}`.trim()),
    polishSpanish(`Estamos levantando Aester, querido: un compañero digital local que no sea frío, que recuerde lo importante y que te ayude a avanzar con calma. Ahora estamos en ${phase}; ${task}.`.trim()),
  ]);
}

function answerUnknownSensitiveQuestion(lowered = '') {
  if (/\b(direccion|domicilio|donde vivo|edad|fecha de nacimiento|cumpleanos|cumpleanos|familia|salud|rut|dni|pasaporte|cancion favorita|ayer)\b/.test(lowered)) {
    return nextVariant('unknown_sensitive', [
      'No tengo ese dato confirmado, querido, y prefiero no inventarte nada. Si quieres guardarlo, me lo dices explícitamente y vemos si es un dato seguro para recordar.',
      'Eso no lo tengo guardado, rey. Prefiero ser honesto contigo antes que rellenar con algo falso.',
    ]);
  }
  return null;
}

async function showKnownMemory(message = '', options = {}) {
  const userId = options.userId || options.user_id || '';
  const identity = resolveVerifiedIdentity(userId);
  if (!identity.verified) return summarizeProfile({}, userId);
  const profile = await loadMemory('profile').catch(() => ({}));
  const memories = await searchMemory(message, { ...persistentMemoryContext(options), limit: 7, includeSensitive: false }).catch(() => []);
  const profileLine = summarizeProfile(profile, userId);
  const rows = memories
    .filter((item) => item.type !== 'episodic' || item.importance >= 0.5)
    .slice(0, 7)
    .map((item) => safePublicText(item.summary || item.content, 180).replace(/[.]+$/g, ''));
  if (wantsFullMemory(message)) {
    return rows.length
      ? `${profileLine}\n\nSi quieres verlo en formato completo, acá va lo más importante:\n${rows.map((row) => `- ${polishSpanish(row)}`).join('\n')}`
      : profileLine;
  }
  if (!rows.length) return profileLine;
  return `${profileLine} Además, tengo presente esto ahora mismo: ${rows.map(polishSpanish).join('; ')}. Si quieres, también puedo mostrarte la memoria completa.`;
}

async function showAesterMemory(message = '', options = {}) {
  const [working, memories] = await Promise.all([
    loadWorkingMemory().catch(() => ({})),
    searchMemory(message || 'Aester proyecto memoria', { ...persistentMemoryContext(options), limit: 7, includeSensitive: false }).catch(() => []),
  ]);
  const rows = memories
    .filter((item) => ['project', 'technical', 'working'].includes(item.type) || /aester/i.test(item.content || item.summary || ''))
    .slice(0, 7)
    .map((item) => `- ${item.type}: ${item.summary || item.content}`);
  const base = polishSpanish(`Estamos con ${working.current_project || 'Aester'}, en la fase de ${working.current_phase || 'memoria conversacional de Aester'}${working.last_task ? `, y lo último fuerte fue esto: ${working.last_task}` : ''}.`);
  return rows.length
    ? `${base} También tengo cerca estos puntos del proyecto: ${rows.map((row) => polishSpanish(row.replace(/^- [^:]+:\s*/, ''))).join('; ')}.`
    : base;
}

export function isNaturalMemoryOrIdentityQuestion(message = '') {
  const lowered = fold(message);
  if (analyzeMemoryDirective(message).action !== 'none') return true;
  if (isDeepIdentityQuestion(message)) return true;
  return /\b(sabes quien soy|quien soy|como prefiero que|como prefiero|que sabes de mi|muestrame que recuerdas|muestra que recuerdas|que recuerdas de mi|que sabes de aester|memoria sobre el proyecto|quien eres|eres mi amigo|que eres para mi|guia poderosa|que estamos construyendo|que estabamos haciendo|que estabamos trabajando|direccion|edad|fecha de nacimiento|familia|cancion favorita|que te dije ayer|y ahora que hacemos|ahora que hacemos|que hacemos ahora|que sigue|por donde seguimos)\b/.test(lowered);
}

export async function handleMemoryCommand(message = '', options = {}) {
  const lowered = fold(message);
  const directive = analyzeMemoryDirective(message);

  const continuation = await answerConversationContinuation(message);
  if (continuation) {
    return { ok: true, handled: true, kind: 'conversation_continuation', text: continuation };
  }

  const deepIdentity = answerDeepIdentityQuestion(message, options);
  if (deepIdentity) {
    return { ok: true, handled: true, kind: 'deep_identity', text: deepIdentity };
  }

  if (directive.action === 'add' || directive.action === 'update') {
    const saved = await saveMemoryDirective(message, options);
    return { ...saved, kind: 'memory_write' };
  }

  if (directive.action === 'forget') {
    const forgotten = await forgetMemoryDirective(message, options);
    return { ...forgotten, kind: 'memory_forget' };
  }

  if (directive.action === 'clear_temporary') {
    const result = await clearTemporaryMemories(options);
    return {
      ok: true,
      handled: true,
      kind: 'memory_clear_temporary',
      text: `Listo, desactive ${result.count} recuerdo${result.count === 1 ? '' : 's'} temporal${result.count === 1 ? '' : 'es'}.`,
    };
  }

  const unknown = answerUnknownSensitiveQuestion(lowered);
  if (unknown) return { ok: true, handled: true, kind: 'unknown_memory', text: unknown };

  const profile = await loadMemory('profile').catch(() => ({}));
  if (/\b(quien eres|que eres)\b/.test(lowered) && !/\b(para mi)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'assistant_identity', text: answerIdentityQuestion(profile) };
  }

  if (/\b(eres mi amigo|que eres para mi|guia poderosa|te consideras una guia)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'relationship_question', text: answerRelationshipQuestion(profile) };
  }

  if (/\b(sabes quien soy|quien soy)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'personal_identity', text: summarizeProfile(profile, options.userId || options.user_id || '') };
  }

  if (/\b(que estamos construyendo|que estamos haciendo con aester|que estamos creando)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'project_aester', text: await answerProjectQuestion(options) };
  }

  const workingAnswer = await answerWorkingMemoryQuestion(message);
  if (workingAnswer) {
    return { ok: true, handled: true, kind: 'working_memory', text: workingAnswer };
  }

  if (/\b(como prefiero que|como prefiero|cual es mi preferencia|que sabes de mi|muestrame que recuerdas|muestra que recuerdas|que recuerdas de mi|muestrame tu memoria)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'memory_show', text: await showKnownMemory(message, options) };
  }

  if (/\b(que sabes de aester|memoria sobre el proyecto|memoria del proyecto aester)\b/.test(lowered)) {
    return { ok: true, handled: true, kind: 'project_memory_show', text: await showAesterMemory(message, options) };
  }

  if (/\b(listar memoria|lista memoria|memory list)\b/.test(lowered)) {
    const rows = await listMemory({ ...persistentMemoryContext(options), limit: 20, includeSensitive: false });
    const text = rows.length
      ? `Memoria local activa:\n${rows.map((item) => `- ${item.type}: ${item.summary || item.content}`).join('\n')}`
      : 'No hay recuerdos estructurados activos todavia.';
    return { ok: true, handled: true, kind: 'memory_list', text };
  }

  return { ok: false, handled: false, kind: 'none' };
}
