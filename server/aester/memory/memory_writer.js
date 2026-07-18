import {
  addMemory,
  deactivateMemory,
  getEntityMemory,
  getSessionEntity,
  listMemory,
  listSessionEntities,
  purgeMemory,
  purgeSessionEntities,
  searchMemory,
  updateMemory,
  upsertEntityMemory,
  upsertSessionEntity,
} from './memory_store.js';
import { loadWorkingMemory, saveWorkingMemory } from './working_memory.js';
import { readFile, writeFile } from 'fs/promises';
import path from 'path';
import { loadMemory, MEMORY_DIR, saveMemory } from '../memory.js';
import { rebuildEpisodicMemory } from './episodic_memory.js';
import { canSaveMemory, safePublicText } from '../security/security_manager.js';
import { normalizeConversationContext, persistentMemoryContext } from './memory_context.js';

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function stripDirective(text = '') {
  return String(text || '')
    .replace(/^\s*(aester[,:\s]+)?/i, '')
    .replace(/^\s*(recuerda que|quiero que recuerdes que|no olvides que|prefiero que|desde ahora|esto es importante[:\s]*|guarda que)\s*/i, '')
    .trim(' .:-');
}

function forgetTarget(text = '') {
  return String(text || '')
    .replace(/^\s*(aester[,:\s]+)?/i, '')
    .replace(/^\s*(olvida que|olvida|borra de tu memoria|elimina de tu memoria)\s*/i, '')
    .trim(' .:-');
}

function updateTarget(text = '') {
  return String(text || '')
    .replace(/^\s*(aester[,:\s]+)?/i, '')
    .replace(/^\s*(actualiza que|actualiza|corrige que|corrige)\s*/i, '')
    .trim(' .:-');
}

function inferType(text = '') {
  const lowered = fold(text);
  if (/\b(prefiero|me gusta|estilo|explicame|explicar|tono|paso a paso)\b/.test(lowered)) return 'preference';
  if (/\b(aester|proyecto|fase|tarea|bug|music control|memoria conversacional)\b/.test(lowered)) return 'project';
  if (/\b(programacion|codigo|javascript|python|node|backend|frontend|ollama)\b/.test(lowered)) return 'technical';
  if (/\b(seguridad|no guardes|confirmacion|permiso)\b/.test(lowered)) return 'safety';
  return 'episodic';
}

export function shouldStoreMemoryFragment(input = {}) {
  const text = String(input.text || input.content || '').trim();
  if (!text) return { shouldSave: false, reason: 'empty_fragment' };
  if (/\b(api[_-]?key|token|secret|secreto|password|contrasena|clave|credencial|oauth|bearer|private[_-]?key)\b/i.test(text)) {
    return { shouldSave: false, reason: 'sensitive_secret_never_store' };
  }

  const policy = canSaveMemory(text);
  if (policy.decision === 'deny') {
    return { shouldSave: false, reason: policy.reason || 'memory_denied' };
  }
  if (policy.decision === 'ask_confirmation' && !input.confirmed) {
    return { shouldSave: false, reason: policy.reason || 'sensitive_memory_requires_confirmation' };
  }

  const directive = analyzeMemoryDirective(text);
  if (directive.action === 'add' || directive.action === 'update') {
    return {
      shouldSave: true,
      reason: 'explicit_memory_request',
      proposedType: input.type || directive.type,
      source: input.source || 'user',
    };
  }

  const lowered = fold(text);
  if (/^(ok|dale|listo|jaja|jeje|test|prueba|hola|gracias|ya|si|no|mmm|aja)[.!?\s]*$/.test(lowered)) {
    return { shouldSave: false, reason: 'filler_or_test_message' };
  }
  if (/\b(creo que|quizas|quiza|tal vez|no estoy seguro|parece que|probablemente)\b/.test(lowered)) {
    return { shouldSave: false, reason: 'uncertain_unconfirmed_information' };
  }
  if (/\b(estoy cansado|estoy agotado|estoy triste|me siento mal|ando bajoneado|estoy feliz|que rabia)\b/.test(lowered)) {
    return { shouldSave: false, reason: 'transient_emotion' };
  }

  const stableSignal = /\b(decision|decidimos|estado|terminado|bloqueado|pendiente|prioridad|integracion|herramienta|seguridad|confirmacion|permiso)\b/.test(lowered);
  if (!stableSignal && !input.force) return { shouldSave: false, reason: 'no_memory_signal' };

  return {
    shouldSave: true,
    reason: 'stable_memory_signal',
    proposedType: input.type || inferType(text),
    source: input.source || 'system',
  };
}

function tagsFor(text = '', type = 'episodic') {
  const lowered = fold(text);
  const tags = [type];
  if (lowered.includes('aester')) tags.push('aester');
  if (lowered.includes('programacion') || lowered.includes('codigo')) tags.push('programacion');
  if (lowered.includes('periodismo') || lowered.includes('ua') || lowered.includes('universidad')) tags.push('academico');
  if (lowered.includes('temporal') || lowered.includes('por ahora')) tags.push('temporal');
  return tags;
}

export function analyzeMemoryDirective(message = '') {
  const lowered = fold(message);
  if (!lowered) return { action: 'none' };

  if (/\b(borra recuerdos temporales|borra memorias temporales|elimina recuerdos temporales)\b/.test(lowered)) {
    return { action: 'clear_temporary' };
  }
  if (/^\s*(aester[,:\s]+)?(olvida que|olvida|borra de tu memoria|elimina de tu memoria|deja de recordar)\b/i.test(message)) {
    const query = forgetTarget(message);
    return { action: 'forget', query };
  }
  if (/^\s*(aester[,:\s]+)?(actualiza que|actualiza|corrige que|corrige)\b/i.test(message)) {
    const content = updateTarget(message);
    return { action: 'update', content, type: inferType(content), tags: tagsFor(content, inferType(content)) };
  }
  if (/^\s*(aester[,:\s]+)?(recuerda(?: durante esta conversacion)? que|quiero que recuerdes que|no olvides que|prefiero que|desde ahora|esto es importante|guarda(?: de forma persistente)? que|memoriza que)\b/i.test(message)) {
    const content = stripDirective(message);
    const type = inferType(message);
    return {
      action: 'add',
      content,
      type,
      tags: tagsFor(message, type),
      confidence: 0.86,
      importance: /\b(importante|no olvides|recuerda)\b/.test(lowered) ? 0.82 : 0.65,
      expires_at: /\b(por ahora|temporal|hoy|esta sesion)\b/.test(lowered) ? new Date(Date.now() + 7 * 86400000).toISOString() : null,
    };
  }
  return { action: 'none' };
}

export function verifiedWriteConfirmation(result = {}, successText = 'Listo, quedo guardado.') {
  const operationSucceeded = result.success === true || result.ok === true;
  const verified = operationSucceeded && result.verified === true && result.transaction?.verified === true;
  return {
    verified,
    text: verified
      ? successText
      : 'No pude verificar que esos datos quedaran guardados. No voy a confirmar una escritura incierta.',
  };
}

export async function saveMemoryDirective(message = '', options = {}) {
  const directive = analyzeMemoryDirective(message);
  if (directive.action !== 'add' && directive.action !== 'update') return { ok: false, handled: false, directive };

  const content = safePublicText(directive.content, 1200);
  if (!content) return { ok: false, handled: true, text: 'No encontre algo claro para guardar.' };

  const policy = canSaveMemory(content);
  if (policy.decision === 'ask_confirmation' && !options.confirmed) {
    return {
      ok: false,
      handled: true,
      requires_confirmation: true,
      text: 'Ese dato parece sensible. Confirmame explicitamente si quieres que lo guarde en memoria.',
    };
  }
  if (policy.decision === 'deny') {
    return {
      ok: false,
      handled: true,
      text: 'No guardo secretos, tokens ni datos que puedan ponerte en riesgo.',
    };
  }

  if (directive.action === 'update') {
    const persistentContext = persistentMemoryContext(options);
    const found = await searchMemory(content, { ...persistentContext, limit: 1 });
    if (found[0]) {
      const updated = await updateMemory(found[0].id, {
        content,
        summary: content,
        type: directive.type,
        tags: directive.tags,
        user_id: persistentContext.userId,
        session_id: persistentContext.sessionId,
        conversation_id: persistentContext.conversationId,
        namespace: persistentContext.namespace,
      });
      return {
        ok: verifiedWriteConfirmation(updated).verified,
        handled: true,
        item: updated.item,
        transaction: updated.transaction,
        text: verifiedWriteConfirmation(updated).verified
          ? 'Listo, actualice ese recuerdo.'
          : 'No pude verificar la actualización, así que no voy a decirte que quedó guardada.',
      };
    }
  }

  const saved = await addMemory({
    ...persistentMemoryContext(options),
    type: directive.type,
    content,
    summary: content,
    source: 'user',
    confidence: directive.confidence,
    importance: directive.importance,
    expires_at: directive.expires_at,
    tags: directive.tags,
    confirmed: options.confirmed,
  });

  return {
    ok: verifiedWriteConfirmation(saved).verified,
    handled: true,
    item: saved.item,
    transaction: saved.transaction,
    requires_confirmation: saved.requires_confirmation,
    text: verifiedWriteConfirmation(saved).verified
      ? 'Listo, lo guarde en mi memoria local.'
      : (saved.message || 'No pude verificar que ese recuerdo quedara guardado.'),
  };
}

export async function forgetMemoryDirective(message = '', options = {}) {
  const directive = analyzeMemoryDirective(message);
  if (directive.action !== 'forget') return { ok: false, handled: false, directive };
  if (!directive.query) return { ok: false, handled: true, text: 'Dime que recuerdo quieres que olvide.' };
  const result = await deactivateMemory({ query: directive.query, limit: 5 }, 'user_requested_forget', persistentMemoryContext(options));
  const total = Number(result.count || 0);
  return {
    ok: result.ok,
    handled: true,
    count: total,
    text: total > 0
      ? `Listo, desactive ${total} recuerdo${total === 1 ? '' : 's'} relacionado${total === 1 ? '' : 's'}.`
      : 'No encontre un recuerdo activo con eso. No invento ni borro a ciegas.',
  };
}

async function forgetLegacyPreference(query = '') {
  const target = fold(query);
  if (!target) return { ok: false, count: 0 };
  try {
    const preferences = await loadMemory('preferences');
    const notes = Array.isArray(preferences.user_notes) ? preferences.user_notes : [];
    const kept = notes.filter((item) => {
      const value = fold(item?.value || item);
      return !(value.includes(target) || target.includes(value));
    });
    const count = notes.length - kept.length;
    if (count > 0) {
      preferences.user_notes = kept;
      await saveMemory('preferences', preferences);
    }
    return { ok: count > 0, count };
  } catch {
    return { ok: false, count: 0 };
  }
}

export async function writeMemoryAfterResponse(message = '', _assistantResponse = '', options = {}) {
  const directive = analyzeMemoryDirective(message);
  if (directive.action !== 'add' && directive.action !== 'update') return { ok: true, skipped: true };
  if (options.alreadyHandled) return { ok: true, skipped: true };
  try {
    return await saveMemoryDirective(message, options);
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function slug(value = '') {
  return fold(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function memoryScope(message = '', existingSession = null) {
  const text = fold(message);
  if (/\b(durante esta conversacion|durante esta sesion|esta conversacion|esta sesion|temporalmente|solo por ahora)\b/.test(text)) return 'conversation';
  if (/\b(de forma persistente|persistente|permanente|para futuras conversaciones)\b/.test(text)) return 'persistent';
  return existingSession ? 'conversation' : 'persistent';
}

function requestedAttributes(message = '') {
  const text = fold(message);
  const requested = [];
  if (/\b(fuente|contacto|informante|entrevistad[oa]|a quien entrevistar|con quien (?:hablo|debo hablar)|quien era)\b/.test(text)) requested.push('primary_source');
  if (/\b(fecha limite|cuando vence|cuando vencia|para cuando|cuando (?:debo|tengo que) entregar|plazo|entrega)\b/.test(text)) requested.push('deadline');
  if (/\b(medio|plataforma|canal|donde publicar|donde se publicara|donde sale|publicacion)\b/.test(text)) requested.push('publication_medium');
  if (/\b(cual era mi proyecto|como se llama mi proyecto|que proyecto)\b/.test(text)) requested.push('name');
  return [...new Set(requested)];
}

function extractAttributes(message = '') {
  const original = String(message || '');
  const attributes = {};
  const sourcePatterns = [
    /fuente\s+principal\s+(?:ahora\s+)?(?:es|ser[aá]|a|:)\s*([A-ZÁÉÍÓÚÑ][\p{L}'-]+)/iu,
    /fuente\s+que\s+(?:debo|hay que|vamos a)\s+entrevistar\s+(?:se\s+llama|es)?\s*([A-ZÁÉÍÓÚÑ][\p{L}'-]+)/iu,
    /fuente\s+(?:cambia|cambio|cambió|pasa)\s+de\s+[A-ZÁÉÍÓÚÑ][\p{L}'-]+\s+a\s+([A-ZÁÉÍÓÚÑ][\p{L}'-]+)/iu,
  ];
  for (const pattern of sourcePatterns) {
    const match = original.match(pattern);
    if (match) {
      attributes.primary_source = safePublicText(match[1], 120);
      break;
    }
  }

  const deadline = original.match(/(?:vence|fecha\s+l[ií]mite(?:\s+(?:es|cambia|cambi[oó]|queda))?)\s+(?:el|al)?\s*(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(?:a\s+las|a|,)?\s*(\d{1,2})(?::(\d{2}))?/iu);
  if (deadline) {
    const hour = String(Number(deadline[2])).padStart(2, '0');
    const minute = String(deadline[3] || '00').padStart(2, '0');
    attributes.deadline = `${fold(deadline[1])} a las ${hour}:${minute}`;
  }

  const medium = original.match(/medio(?:\s+de\s+publicaci[oó]n)?\s+(?:elegido\s+)?(?:es|ser[aá]|:)\s+([^,.]+)/iu);
  if (medium) attributes.publication_medium = safePublicText(medium[1], 160);
  return attributes;
}

async function knownEntities(options = {}) {
  const conversationContext = normalizeConversationContext(options);
  const persistentContext = persistentMemoryContext(options);
  const [persistent, temporary] = await Promise.all([
    listMemory({ ...persistentContext, limit: 500, includeInactive: false, includeSensitive: false }),
    Promise.resolve(listSessionEntities(conversationContext)),
  ]);
  return [...temporary, ...persistent]
    .filter((item) => item.entity_id && (item.title || item.project))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
}

const GENERIC_ENTITY_TERMS = new Set([
  'proyecto', 'reportaje', 'informe', 'investigacion', 'articulo', 'trabajo',
  'dossier', 'guion', 'nota', 'cronica', 'archivo', 'documento',
]);

function semanticTokens(value = '') {
  return fold(value).split(/[^a-z0-9]+/).filter((token) => token.length > 2);
}

export function rankMemoryEntities(message = '', entities = []) {
  const queryTokens = new Set(semanticTokens(message));
  return entities.map((item) => {
    const names = [item.title, item.project, item.attributes?.name, item.entity_id].filter(Boolean);
    const nameTokens = new Set(names.flatMap(semanticTokens));
    const distinctive = [...nameTokens].filter((token) => !GENERIC_ENTITY_TERMS.has(token));
    const exactName = names.some((name) => fold(message).includes(fold(name)));
    const distinctiveMatches = distinctive.filter((token) => queryTokens.has(token));
    const genericMatches = [...nameTokens].filter((token) => GENERIC_ENTITY_TERMS.has(token) && queryTokens.has(token));
    const distinctiveCoverage = distinctive.length ? distinctiveMatches.length / distinctive.length : 0;
    const score = exactName
      ? 1
      : Math.min(0.95, (distinctiveCoverage * 0.8) + (distinctiveMatches.length ? 0.15 : 0) + (genericMatches.length * 0.03));
    return { item, score, exactName, distinctiveMatches };
  }).sort((a, b) => b.score - a.score || String(b.item.updated_at || '').localeCompare(String(a.item.updated_at || '')));
}

function explicitEntityName(message = '') {
  const original = String(message || '');
  const capitalized = [...original.matchAll(/\b([A-ZÁÉÍÓÚÑ][\p{L}\d_-]+(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d_-]+){1,4})\b/gu)]
    .map((match) => match[1])
    .filter((value) => !/^(?:Actualiza|Recuerda|Guarda|Olvida|Qué|Cuál|Cuándo|No Tengo|Presence Orion)/u.test(value));
  if (capitalized[0]) return safePublicText(capitalized[0], 180).replace(/[¿?¡!.,;:]+$/g, '').trim();
  const named = original.match(/\b(?:mi\s+)?proyecto\s+(?:principal\s+)?(?:se\s+llama|llamado|llamada)?\s*([^,.]+?)(?=\s+(?:tiene|con|cuya|su\s+fuente|vence)|[,.]|$)/iu);
  if (named) {
    const clean = safePublicText(named[1], 180).replace(/^(?:es|:)+\s*/i, '').replace(/[¿?¡!.,;:]+$/g, '').trim();
    if (clean && !/^(?:se|mi|el|la)$/i.test(clean)) return clean;
  }
  return '';
}

async function resolveEntity(message = '', options = {}) {
  const existing = await knownEntities(options);
  const ranked = rankMemoryEntities(message, existing);
  const best = ranked[0];
  const runnerUp = ranked[1];
  const unambiguous = best && best.score >= 0.45 && (!runnerUp || best.score - runnerUp.score >= 0.15 || best.exactName);
  if (unambiguous) {
    const matched = best.item;
    return { name: matched.title || matched.project || matched.attributes?.name, entity_id: matched.entity_id };
  }
  const name = explicitEntityName(message);
  return name ? { name, entity_id: slug(name) } : null;
}

function structuredSummary(name = '', attributes = {}) {
  const parts = [name];
  if (attributes.primary_source) parts.push(`fuente principal: ${attributes.primary_source}`);
  if (attributes.deadline) parts.push(`fecha límite: ${attributes.deadline}`);
  if (attributes.publication_medium) parts.push(`medio: ${attributes.publication_medium}`);
  return parts.join('; ');
}

function naturalMemoryResponse(entity = {}, requested = []) {
  const name = entity.title || entity.project || entity.attributes?.name || 'ese proyecto';
  const attributes = entity.attributes || {};
  if (requested.includes('publication_medium') && !attributes.publication_medium) {
    return `No me has indicado todavía en qué medio se publicará ${name}.`;
  }
  if (requested.includes('primary_source') && !attributes.primary_source) {
    return `No me has indicado todavía cuál es la fuente principal de ${name}.`;
  }
  if (requested.includes('deadline') && !attributes.deadline) {
    return `No me has indicado todavía la fecha límite de ${name}.`;
  }
  const facts = [];
  if (!requested.length || requested.includes('name')) facts.push(`tu proyecto se llama ${name}`);
  if ((!requested.length || requested.includes('primary_source')) && attributes.primary_source) facts.push(`su fuente principal es ${attributes.primary_source}`);
  if ((!requested.length || requested.includes('deadline')) && attributes.deadline) facts.push(`la fecha límite es el ${attributes.deadline}`);
  if ((!requested.length || requested.includes('publication_medium')) && attributes.publication_medium) facts.push(`se publicará en ${attributes.publication_medium}`);
  if (!facts.length) return `No tengo ese atributo guardado para ${name}.`;
  return `Recuerdo que ${facts.join(', ')}.`;
}

function matchesEntity(value = '', entityName = '') {
  const target = fold(entityName);
  return Boolean(target && fold(typeof value === 'string' ? value : JSON.stringify(value || '')).includes(target));
}

function removeEntityDeep(value, entityName, counter) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (matchesEntity(item, entityName)) {
        counter.count += 1;
        return [];
      }
      return [removeEntityDeep(item, entityName, counter)];
    });
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, removeEntityDeep(item, entityName, counter)]));
  }
  if (typeof value === 'string' && matchesEntity(value, entityName)) {
    counter.count += 1;
    return '';
  }
  return value;
}

const LEGACY_PURGE_CATEGORIES = [
  'profile', 'preferences', 'projects', 'decisions', 'active_context', 'conversation_recent',
  'conversation_summaries', 'knowledge_interests', 'memory_index',
];

async function purgeLegacyCopies(entityName = '') {
  let deleted = 0;
  for (const category of LEGACY_PURGE_CATEGORIES) {
    try {
      const current = await loadMemory(category);
      const counter = { count: 0 };
      const next = removeEntityDeep(current, entityName, counter);
      if (counter.count) {
        await saveMemory(category, next);
        deleted += counter.count;
      }
    } catch {}
  }
  try {
    const working = await loadWorkingMemory();
    const counter = { count: 0 };
    const next = removeEntityDeep(working, entityName, counter);
    if (counter.count) {
      await saveWorkingMemory(next);
      deleted += counter.count;
    }
  } catch {}
  return deleted;
}

async function countLegacyMatches(entityName = '') {
  let count = 0;
  for (const category of LEGACY_PURGE_CATEGORIES) {
    try {
      if (matchesEntity(await loadMemory(category), entityName)) count += 1;
    } catch {}
  }
  try {
    if (matchesEntity(await loadWorkingMemory(), entityName)) count += 1;
  } catch {}
  return count;
}

async function purgePremiumCopies(entityName = '') {
  const file = path.join(MEMORY_DIR, 'premium_memory.json');
  try {
    const memory = JSON.parse(await readFile(file, 'utf8'));
    const items = Array.isArray(memory.items) ? memory.items : [];
    const summaries = Array.isArray(memory.summaries) ? memory.summaries : [];
    const keptItems = items.filter((item) => !matchesEntity(item, entityName));
    const keptSummaries = summaries.filter((item) => !matchesEntity(item, entityName));
    const deleted = (items.length - keptItems.length) + (summaries.length - keptSummaries.length);
    if (deleted) {
      await writeFile(file, `${JSON.stringify({
        ...memory,
        items: keptItems,
        summaries: keptSummaries,
        updated_at: new Date().toISOString(),
      }, null, 2)}\n`, 'utf8');
    }
    return deleted;
  } catch {
    return 0;
  }
}

async function forgetStructuredEntity(entity, options = {}) {
  const conversationContext = normalizeConversationContext(options);
  const persistentContext = persistentMemoryContext(options);
  const session = purgeSessionEntities(conversationContext, entity.entity_id);
  const persistent = await purgeMemory(entity.name, 'user_requested_forget', persistentContext);
  const chroma = await rebuildEpisodicMemory();
  const remainingPersistent = await getEntityMemory(entity.entity_id, persistentContext);
  const remainingSession = getSessionEntity(conversationContext, entity.entity_id) ? 1 : 0;
  const remainingMatches = Number(Boolean(remainingPersistent)) + remainingSession;
  const recordsFound = Number(persistent.records_found || 0) + session.count;
  const success = remainingMatches === 0 && chroma.ok !== false;
  return {
    ok: success,
    handled: true,
    kind: 'memory_forget',
    records_found: recordsFound,
    records_deleted: Number(persistent.records_deleted || 0) + session.count,
    remaining_matches: remainingMatches,
    chroma_rebuilt: Boolean(chroma.ok),
    text: success
      ? `Listo, olvidé toda la información guardada sobre ${entity.name}.`
      : 'No pude eliminar completamente ese recuerdo. La operación quedó pendiente.',
  };
}

export async function handleStructuredMemoryTurn(message = '', options = {}) {
  const operation = options.operation || analyzeMemoryDirective(message).action;
  if (!['write', 'add', 'update', 'read', 'forget'].includes(operation)) return { ok: false, handled: false };
  const conversationContext = normalizeConversationContext(options);
  const persistentContext = persistentMemoryContext(options);
  const entity = await resolveEntity(message, conversationContext);
  if (!entity) {
    return {
      ok: operation === 'read',
      handled: true,
      kind: `memory_${operation}`,
      error_type: operation === 'read' ? '' : 'MEMORY_WRITE_FAILED',
      text: operation === 'read'
        ? 'No tengo un recuerdo identificado para esa consulta.'
        : 'No pude identificar con claridad qué entidad quieres guardar o modificar.',
    };
  }
  if (operation === 'forget') return forgetStructuredEntity(entity, options);

  const temporary = getSessionEntity(conversationContext, entity.entity_id);
  const persistent = await getEntityMemory(entity.entity_id, persistentContext);
  if (operation === 'read') {
    const combined = persistent || temporary
      ? {
          ...(persistent || temporary),
          title: temporary?.title || persistent?.title,
          attributes: { ...(persistent?.attributes || {}), ...(temporary?.attributes || {}) },
        }
      : null;
    if (!combined) {
      return {
        ok: true,
        handled: true,
        kind: 'memory_read',
        records_found: 0,
        attributes_found: 0,
        scopes_found: [],
        text: `No tengo recuerdos guardados sobre ${entity.name}.`,
      };
    }
    return {
      ok: true,
      handled: true,
      kind: 'memory_read',
      records_found: Number(Boolean(persistent)) + Number(Boolean(temporary)),
      attributes_found: Object.keys(combined.attributes || {}).length,
      scopes_found: [temporary ? 'conversation' : '', persistent ? 'persistent' : ''].filter(Boolean),
      text: naturalMemoryResponse(combined, requestedAttributes(message)),
    };
  }

  const attributes = { name: entity.name, ...extractAttributes(message) };
  if (Object.keys(attributes).length === 1) {
    return {
      ok: false,
      handled: true,
      kind: 'memory_write',
      error_type: 'MEMORY_WRITE_FAILED',
      text: 'No pude extraer un hecho concreto para guardarlo. Dime el dato y su valor.',
    };
  }
  const scope = memoryScope(message, temporary);
  const summary = structuredSummary(entity.name, attributes);
  const input = {
    type: 'project',
    entity_type: 'project',
    entity_id: entity.entity_id,
    title: entity.name,
    project: entity.name,
    attributes,
    content: summary,
    summary,
    user_id: conversationContext.userId,
    session_id: conversationContext.sessionId,
    conversation_id: conversationContext.conversationId,
    namespace: conversationContext.namespace,
    source_turn_id: options.turnId || options.turn_id || '',
    source: 'explicit-structured-memory',
    tags: ['project', entity.entity_id],
    confidence: 0.96,
    importance: 0.85,
    confirmed: true,
  };
  const result = scope === 'conversation'
    ? upsertSessionEntity(conversationContext, input)
    : await upsertEntityMemory({ ...input, ...persistentContext });
  const confirmation = verifiedWriteConfirmation(result);
  if (!confirmation.verified) {
    return {
      ok: false,
      handled: true,
      kind: 'memory_write',
      error_type: 'MEMORY_WRITE_FAILED',
      transaction: result.transaction,
      text: 'No pude guardar ese recuerdo. No voy a decirte que quedó guardado porque la operación falló.',
    };
  }
  const changed = Object.keys(attributes).filter((key) => key !== 'name');
  return {
    ok: true,
    handled: true,
    kind: operation === 'update' ? 'memory_update' : 'memory_write',
    success: true,
    memory_id: result.memory_id || result.item?.id,
    entity: { type: 'project', id: entity.entity_id, name: entity.name },
    attributes_saved: Object.fromEntries(changed.map((key) => [key, attributes[key]])),
    old_value: result.old_value,
    new_value: result.new_value,
    scope,
    namespace: result.namespace,
    transaction: result.transaction,
    text: operation === 'update'
      ? `Listo, actualicé ${entity.name}: ${changed.map((key) => `${key === 'primary_source' ? 'fuente principal' : key === 'deadline' ? 'fecha límite' : 'medio'} ${attributes[key]}`).join(' y ')}.`
      : `Listo, guardé ${entity.name} ${scope === 'conversation' ? 'durante esta conversación' : 'de forma persistente'}.`,
  };
}
