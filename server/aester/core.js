import { buildPromptContext, addConversationTurn, maybeCaptureMemory, searchMemory, loadMemory, rememberDecision, rememberPreference, recentConversation } from './memory.js';
import { buildSystemPrompt, buildUltraFastSystemPrompt, sanitizeAesterResponse } from './persona.js';
import { generateWithFallback, ollamaHealth } from './ollama.js';
import { routeMessage } from './brain/router.js';
import { normalizeConversationRoute } from './brain/conversation_route_guard.js';
import { recordBrainResult, selectBrain } from './brain/multi_brain.js';
import { runTool } from './tools.js';
import { detectSafeActionIntent } from './actions/canonical_action_intent.js';
import { classifyIntegrationAction, validateIntegrationParameters } from './actions/action-registry.js';
import { executeAction } from './actions/action_router.js';
import {
  finishPendingAction,
  handlePendingActionCommand,
  logConfirmationTrace,
  markPendingActionExecuting,
  pendingActionRoute,
  savePendingAction,
} from './actions/confirmation_guard.js';
import { inspectPrompt, safePublicText } from './security/security_manager.js';
import { buildAesterPrompt } from './conversation/prompt_builder.js';
import { classifyConversationIntent, shouldBypassUltraFast } from './conversation/intent_router.js';
import { answerDeepIdentityQuestion, isColdAffectiveAnswer, isWeakDeepAnswer } from './conversation/deep_identity.js';
import { answerCompanionConversation, isGenericCompanionText } from './conversation/real_companion.js';
import { handleMemoryCommand, isNaturalMemoryOrIdentityQuestion } from './memory/memory_commands.js';
import { ensureMemoryStore } from './memory/memory_store.js';
import { noteConversationContext } from './memory/working_memory.js';
import { writeMemoryAfterResponse } from './memory/memory_writer.js';
import { isGoogleWorkspaceIntentLikely } from './google-workspace/google-tools.js';
import { buildCapabilitiesResponse, prepareAesterBrainContext } from './cognition/cognitive-adapter.js';
import { classifyCognitiveRoute } from './cognition/cognitive_router.js';
import { deterministicConversationResponse } from './cognition/deterministic_reasoning.js';
import { normalizeCognitiveError, publicCognitiveErrorMessage } from './cognition/error_taxonomy.js';
import { resolveVerifiedIdentity } from './identity/identity_resolver.js';
import { normalizeConversationContext, runWithMemoryContext } from './memory/memory_context.js';
import {
  applyCognitiveDecisionToTrace,
  createCognitiveTrace,
  finishCognitiveTrace,
} from './cognition/cognitive_trace.js';
import { handleStructuredMemoryTurn } from './memory/memory_writer.js';
import {
  WEB_SEARCH_FAILURE_REPLY,
  buildWebSearchFallbackReply,
  buildWebSearchResultsReply,
  formatWebResultsForPrompt,
  searchWeb,
  shouldUseWebSearch,
} from './tools/n8n_web_search.js';
import {
  recall_context_for_prompt,
  remember_decision as rememberPremiumDecision,
  remember_user_preference,
  search_memory as searchPremiumMemory,
} from './memory/premium-memory.js';
import { performanceConfig, shouldUseDeepMemory, logPerformance } from './performance.js';
import { normalizeAesterInput } from './conversation/input_normalizer.js';
import {
  buildOrionFallbackSummary,
  buildOrionSummaryPrompt,
  compactOrionReport,
  detectOrionCommand,
  executeOrionCommand,
  isNaturalOrionSummary,
} from './orion/orion_bridge.js';

let lastLocalModelStatus = null;
const toneVariantState = new Map();
const recentWebSearchTurns = new Map();
const WEB_SEARCH_DEDUP_TTL_MS = 15000;

function nextToneVariant(key, variants = []) {
  if (!variants.length) return '';
  const index = toneVariantState.get(key) || 0;
  toneVariantState.set(key, (index + 1) % variants.length);
  return variants[index % variants.length];
}

function foldFast(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function localFastReply(message) {
  const text = foldFast(message).replace(/[¿?¡!.,;:]+$/g, '').trim();
  if (!text) return '';
  if (/^(hola|holi|buenas|hey|oye|hola aester|aester)$/.test(text)) {
    return nextToneVariant('quick_hello', [
      'Hola, mi rey. Acá estoy. ¿Qué movemos?',
      'Buena, querido. Te leo. ¿Qué hacemos?',
      'Hola, compa. Estoy contigo. ¿Por dónde partimos?',
    ]);
  }
  if (/^(estas ahi|estai ahi|sigues ahi|aester estas ahi|me escuchas|estas conmigo)$/.test(text)) {
    return nextToneVariant('quick_presence', [
      'Sí, rey, estoy contigo.',
      'Acá estoy, querido.',
      'Sí, compa. Te estoy siguiendo.',
    ]);
  }
  if (/^(como estas|como estas hoy|como estai|como vai|como vas)$/.test(text)) {
    return nextToneVariant('quick_how_are_you', [
      'Estoy bien, querido. Listo para avanzar contigo, paso a paso.',
      'Bien, mi rey. Con calma y atento a lo que necesites.',
      'Bien, compa. Vamos viendo lo que toque, sin apuro.',
    ]);
  }
  if (/^(gracias|muchas gracias|vale gracias|ok gracias)$/.test(text)) {
    return nextToneVariant('quick_thanks', [
      'De nada, rey.',
      'Siempre, querido.',
      'Dale, compa.',
    ]);
  }
  if (/^(modo rapido|modo ultra rapido|activa modo rapido|activar modo rapido)$/.test(text)) {
    return 'Modo ultra rapido activo: te respondo corto y uso el motor local solo cuando aporte.';
  }
  if (/^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(text)) {
    return 'listo';
  }
  if (/^(que puedes hacer|que haces|para que sirves|que sabes hacer)$/.test(text)) {
    return buildCapabilitiesResponse();
  }
  return '';
}

function isFinanceIntentLikely(message = '') {
  const text = foldFast(message);
  return /\b(finance|aester finance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto|registrar gasto|cuanto he gastado|cuanto gaste|cuanto llevo|muestrame mis gastos|revisar mis finanzas|ordenar mi plata|ayuda con mis gastos)\b/.test(text);
}

function withNaturalEmoji(message = '', reply = '') {
  const clean = String(reply || '').trim();
  if (!clean || /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(clean)) return clean;
  const text = foldFast(message).replace(/[¿?¡!.,;:]+$/g, '').trim();
  if (/^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(text)) return clean;
  if (/^(hola|holi|buenas|hey|oye|hola aester|aester)\b/.test(text)) return `${clean} 💙`;
  if (/\b(gracias|funciono|listo|perfecto|bien)\b/.test(text)) return `${clean} ✅`;
  if (/\b(bug|error|falla|rompe|frustrado|frustrada)\b/.test(text)) return `${clean} 🛠️`;
  if (/\b(programacion|programar|explicame|no entiendo)\b/.test(text)) return `${clean} 🧠`;
  return clean;
}

function isSimpleConversation(message) {
  const text = foldFast(message);
  if (!text || text.length > 180) return false;
  if (/[{}[\]<>]|```|https?:\/\//i.test(text)) return false;
  if (/\b(codigo|debug|error|traceback|investiga|analiza|paper|documento|archivo|carpeta|abre|crea|borra|elimina|finanzas|noticia|profundo|complejo|memoria|recuerda)\b/.test(text)) return false;
  if (/^(hola|buenas|hey|estas ahi|que puedes hacer|responde corto|responde breve|como estas|como vai|como vas)\b/.test(text)) return true;
  const words = text.split(/\s+/).filter(Boolean);
  return words.length <= 12;
}

async function buildUltraFastMemoryContext(maxChars = 360, userId = '') {
  try {
    const profile = await loadMemory('profile');
    const preferences = await loadMemory('preferences');
    const identity = resolveVerifiedIdentity(userId);
    const lines = [
      identity.verified
        ? `- Usuario verificado: ${identity.display_name}. Tono: ${profile?.tone_preference || preferences?.response_style || 'cercano y directo'}.`
        : '- Usuario: identidad no verificada; no usar nombres, apodos ni datos personales de perfil.',
      preferences?.avoid?.length ? `- Evitar: ${preferences.avoid.slice(0, 3).join(', ')}.` : '',
    ].filter(Boolean);
    const context = lines.join('\n');
    return context.length > maxChars ? context.slice(0, maxChars).trim() : context;
  } catch {
    return '';
  }
}

function fallbackForOllamaError(errorType = '') {
  return publicCognitiveErrorMessage(errorType, { timeoutConfirmed: errorType === 'ollama_local_only' });
}

async function finishWebSearchLocalReply(message, text, route, metadata = {}) {
  const model = metadata.model || 'aester-web-search';
  const provider = metadata.provider || 'LOCAL';
  const fallbackUsed = Boolean(metadata.fallback_used);
  const webSearchMetadata = {
    webSearchHandled: true,
    toolCallCompleted: 'web_search',
    ...(metadata.web_search || {}),
  };
  const completedRoute = {
    ...route,
    data: {
      ...(route?.data || {}),
      webSearchHandled: true,
      toolCallCompleted: 'web_search',
      requestId: webSearchMetadata.requestId || route?.data?.requestId || '',
    },
  };
  await addConversationTurn(message, text, {
    intent: completedRoute.kind,
    tools: ['n8n_web_search'],
    fallback_used: fallbackUsed,
    model,
    web_search: webSearchMetadata,
    toolCallCompleted: 'web_search',
  });
  lastLocalModelStatus = {
    model,
    provider,
    usage: usageFor(message, text),
    ok: metadata.ok !== false,
    error_type: metadata.error_type || '',
    attempted_models: [],
    installed_models: [],
    fallback_used: fallbackUsed,
    diagnostics: {
      web_search: webSearchMetadata,
      ...(metadata.diagnostics || {}),
    },
    ultra_fast: false,
    updated_at: new Date().toISOString(),
  };
  return {
    ok: metadata.ok !== false,
    text,
    route: completedRoute,
    model,
    provider,
    fallback_used: fallbackUsed,
    diagnostics: lastLocalModelStatus.diagnostics,
    ultra_fast: false,
    usage: usageFor(message, text),
  };
}

function reserveWebSearchTurn(message = '') {
  const key = foldFast(message).replace(/\s+/g, ' ').slice(0, 240);
  const now = Date.now();
  for (const [storedKey, entry] of recentWebSearchTurns.entries()) {
    if (!entry || entry.expiresAt <= now) recentWebSearchTurns.delete(storedKey);
  }
  const existing = recentWebSearchTurns.get(key);
  if (existing && existing.expiresAt > now) {
    return { allowed: false, requestId: existing.requestId, key };
  }
  const requestId = `web-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  recentWebSearchTurns.set(key, { requestId, expiresAt: now + WEB_SEARCH_DEDUP_TTL_MS });
  return { allowed: true, requestId, key };
}

function isGreetingIntent(intent = {}, message = '') {
  const text = foldFast(message).replace(/[¿?¡!.,;:]+$/g, '').trim();
  return intent.kind === 'basic_greeting' || /^(hola|holi|buenas|hey|oye|hola aester|aester|buenos dias|buenas tardes|buenas noches)$/.test(text);
}

function applyContinuityGuard(text = '', message = '', intent = {}) {
  let clean = String(text || '').trim();
  if (!clean || isGreetingIntent(intent, message)) return clean;
  clean = clean
    .replace(/^(hola|holi|buenas|qué gusto verte por aquí|que gusto verte por aqui|me alegra volver a hablar contigo)[,!. ]+\s*(rey|mi rey|querido|compa|amigo|bro|genio)?[,!. ]*/i, '')
    .replace(/^(hola|holi|buenas)\s+(rey|mi rey|querido|compa|amigo|bro|genio)[,!. ]*/i, '')
    .trim();
  return clean || text;
}

function finalizeChatText(text = '', message = '', intent = {}, options = {}) {
  let clean = applyContinuityGuard(sanitizeAesterResponse(text, options), message, intent);
  const deepFallback = answerDeepIdentityQuestion(message, options);
  if (deepFallback && isWeakDeepAnswer(clean)) clean = deepFallback;
  if (deepFallback && isColdAffectiveAnswer(clean)) clean = deepFallback;
  const companionFallback = answerCompanionConversation(message);
  if (companionFallback && isGenericCompanionText(clean)) clean = companionFallback;
  return clean;
}

function localCloseToneReply(message, intent = {}) {
  const text = foldFast(message);
  if (intent.kind === 'emotional_support') {
    if (/\b(bug|error|falla|rompe|timeout|pantalla|gris|pixelado|codigo)\b/.test(text)) {
      return nextToneVariant('frustrated_bug', [
        'Pucha, compa, te entiendo demasiado. Estos bugs cansan porque uno siente que arregla una cosa y aparece otra. Pero tranqui: lo partimos en pedazos, probamos una cosa a la vez y lo dejamos estable.',
        'Tranqui, rey. Sé que da rabia cuando algo se rompe justo cuando venías avanzando. Pero no estamos perdidos: bajamos el problema a tierra, revisamos paso por paso y lo sacamos.',
        'Respira un poquito, querido. Esto se siente pesado, sí, pero no está fuera de control. Lo vemos con calma, aislamos el punto raro y lo dejamos firme.',
      ]);
    }
    return '';
  }
  if (intent.kind === 'technical_programming' && (/\b(no se programacion|no se programar|desde cero|explicame esto)\b/.test(text) || /programaci/.test(text)) && text.length < 180) {
    return nextToneVariant('programming_zero', [
      'Ya, querido, vamos desde cero. Te lo explico como si estuviéramos sentados armándolo juntos, sin saltarnos pasos y sin tratarte como si ya tuvieras que saberlo.',
      'Dale, rey. Lo vemos con calma: primero la idea en simple, después el código, y si algo queda raro lo repetimos sin drama.',
      'Ven, compa, lo ordenamos juntos. No voy a asumir que sabes programación; partimos por lo básico y vamos subiendo de a poco.',
    ]);
  }
  return '';
}

function chatStabilizationMode() {
  return ['1', 'true', 'yes', 'on'].includes(String(process.env.AESTER_CHAT_STABILIZATION_MODE || '').trim().toLowerCase());
}

function compactCognitionDiagnostics(cognition = null) {
  const context = cognition?.context;
  if (!context) return { enabled: Boolean(cognition?.enabled), available: false };
  return {
    enabled: Boolean(cognition.enabled),
    available: true,
    detectedIntent: context.detectedIntent,
    relatedProject: context.relatedProject || '',
    relatedTool: context.relatedTool || '',
    riskLevel: context.riskLevel,
    shouldAskClarification: Boolean(context.shouldAskClarification),
    memorySuggestions: (context.memorySuggestions || []).length,
    relevantMemories: (context.relevantMemories || []).length,
    projectState: (context.projectState || []).length,
    toolState: (context.toolState || []).length,
    safetyRules: (context.safetyRules || []).length,
    safetyReason: cognition.safety?.reason || '',
  };
}

async function handleOrionTurn(message, orionCommand, conversationIntent, options, chatStarted) {
  const execution = await executeOrionCommand(orionCommand, options.orion || {});
  const route = {
    kind: 'orion_command',
    payload: safePublicText(message, 500),
    confidence: orionCommand.confidence,
    data: {
      action: orionCommand.action,
      scope: orionCommand.scope,
      source: execution.source || orionCommand.action,
      mode: 'brief',
    },
    conversation: conversationIntent,
  };
  const compactReport = execution.ok ? compactOrionReport(execution.report || {}) : null;

  if (!execution.ok) {
    const text = buildOrionFallbackSummary(execution);
    await addConversationTurn(message, text, {
      intent: 'orion_command',
      tools: ['orion'],
      fallback_used: true,
      model: 'aester-orion-fallback',
      llm_used: false,
    });
    return {
      ok: false,
      text,
      route,
      toolResult: { action: 'orion', scope: orionCommand.scope, ok: false },
      model: 'aester-orion-fallback',
      provider: 'LOCAL',
      fallback_used: true,
      error_type: 'orion_unavailable',
      diagnostics: { orion: { ok: false, source: execution.source, error: execution.error } },
      usage: usageFor(message, text),
    };
  }

  const summaryPrompt = buildOrionSummaryPrompt(message, execution);
  const brainHealth = await ollamaHealth();
  const brainSelection = await selectBrain({
    message,
    route,
    health: brainHealth,
    requestedMode: options.brainMode || options.brain_mode || '',
  });
  let result = {
    ok: false,
    model: brainSelection.model || 'aester-local',
    provider: brainSelection.provider || 'LOCAL',
    error_type: 'ollama_local_only',
    diagnostics: { brain: brainSelection },
  };

  if (brainSelection.provider !== 'LOCAL') {
    const system = await buildAesterPrompt({
      userMessage: summaryPrompt,
      mode: brainSelection.ollama_mode || 'brief',
      voiceMode: Boolean(options.voiceMode),
      route,
      conversationIntent,
      legacyMemoryContext: '',
      userId: options.userId || options.user_id || 'unverified',
      sessionId: options.sessionId || options.session_id || '',
      conversationId: options.conversationId || options.conversation_id || '',
    });
    result = await generateWithFallback({
      prompt: summaryPrompt,
      system,
      model: options.model || brainSelection.model,
      mode: brainSelection.ollama_mode || 'brief',
      voiceMode: Boolean(options.voiceMode),
      config: {
        ...(brainSelection.ollama_config || {}),
        num_ctx: Math.max(1024, Number(brainSelection.ollama_config?.num_ctx || 0)),
        num_predict: Math.max(160, Number(brainSelection.ollama_config?.num_predict || 0)),
        temperature: 0.45,
        ...(options.ollamaConfig || {}),
      },
      // El resumen se publica solo despues del control de calidad; no se filtran tokens tecnicos crudos a la UI.
      onToken: undefined,
    });
  }

  await recordBrainResult(brainSelection, result, Date.now() - chatStarted);
  const modelText = result.ok ? finalizeChatText(result.text, message, conversationIntent, { userId: options.userId || options.user_id || 'unverified' }) : '';
  const modelSummaryAccepted = result.ok && isNaturalOrionSummary(modelText, {
    scope: orionCommand.scope,
    overall: compactReport?.overall,
  });
  const text = modelSummaryAccepted
    ? modelText
    : finalizeChatText(buildOrionFallbackSummary(execution), message, conversationIntent, { userId: options.userId || options.user_id || 'unverified' });
  const finalModel = modelSummaryAccepted ? result.model : 'aester-orion-fallback';
  const finalProvider = modelSummaryAccepted ? (result.provider || 'OLLAMA') : 'LOCAL';
  const diagnostics = {
    ...(result.diagnostics || {}),
    brain: brainSelection,
    orion: {
      ok: true,
      source: execution.source,
      scope: orionCommand.scope,
      overall: compactReport?.overall || 'DESCONOCIDO',
      problem_count: compactReport?.problemCount || 0,
      model_summary_accepted: modelSummaryAccepted,
    },
  };

  await addConversationTurn(message, text, {
    intent: 'orion_command',
    model: finalModel,
    tools: ['orion'],
    fallback_used: !modelSummaryAccepted,
    llm_used: Boolean(result.ok),
  });
  await noteConversationContext(message, route).catch(() => null);
  lastLocalModelStatus = {
    model: finalModel,
    provider: finalProvider,
    usage: usageFor(message, text),
    ok: true,
    error_type: result.error_type || '',
    attempted_models: result.attempted_models || [],
    installed_models: result.installed_models || [],
    fallback_used: !modelSummaryAccepted,
    diagnostics,
    ultra_fast: false,
    updated_at: new Date().toISOString(),
  };

  return {
    ok: true,
    text,
    route,
    toolResult: {
      action: 'orion',
      scope: orionCommand.scope,
      source: execution.source,
      overall: compactReport?.overall || 'DESCONOCIDO',
      problem_count: compactReport?.problemCount || 0,
    },
    model: finalModel,
    provider: finalProvider,
    fallback_used: !modelSummaryAccepted,
    diagnostics,
    brain: brainSelection,
    usage: usageFor(message, text),
  };
}

function pendingActionContext(options = {}) {
  const context = normalizeConversationContext(options);
  return {
    source: options.source || 'web',
    sessionId: context.sessionId,
    userId: context.userId,
    conversationId: context.conversationId,
    turnId: options.turnId || options.turn_id || '',
  };
}

function pendingErrorType(result = {}) {
  const code = String(result.error_type || result.error?.code || '').toUpperCase();
  if (code === 'INTEGRATION_NOT_CONFIGURED' || code.includes('AUTH') || [401, 403].includes(Number(result.http_status))) return 'AUTH_REQUIRED';
  if (code.includes('TIMEOUT') || result.status === 'timeout' || Number(result.http_status) === 504) return 'N8N_TIMEOUT';
  if (code.includes('UNAVAILABLE') || result.status === 'offline' || Number(result.http_status) === 502) return 'N8N_UNAVAILABLE';
  if (code === 'BAD_REQUEST' || Number(result.http_status) === 400) return 'INVALID_PARAMETERS';
  if (code === 'UNKNOWN_ACTION' || code === 'ACTION_NOT_FOUND') return 'ACTION_NOT_FOUND';
  return result.ok === false ? 'PROVIDER_ERROR' : '';
}

function publicPendingRoute(route = {}) {
  return {
    kind: route.kind || 'n8n_action',
    provider: route.provider || 'n8n',
    confidence: route.confidence || 1,
    data: {
      action: route.data?.action || '',
      request_id: route.data?.request_id || route.data?.payload?.request_id || '',
      pending_action_id: route.data?.pending_action_id || '',
      requires_confirmation: route.data?.requires_confirmation === true,
      confirmed: route.data?.confirmed === true,
      handler: route.data?.handler || 'n8n',
      workflow: route.data?.workflow || 'Aester Main Orchestrator',
    },
    signals: route.signals || [],
  };
}

async function deterministicPendingReply(message, text, outcome, options = {}, errorType = '') {
  const record = outcome?.record || outcome?.records?.[0] || null;
  const route = {
    kind: 'pending_action',
    provider: 'LOCAL',
    confidence: 1,
    data: {
      action: record?.action || '',
      pending_action_id: record?.pending_action_id || '',
      pending_action_state: record?.state || '',
      status: outcome?.status || '',
    },
    signals: ['deterministic-confirmation'],
  };
  await addConversationTurn(message, text, {
    intent: outcome?.command === 'cancel' ? 'action_cancellation' : 'action_confirmation',
    tools: [],
    llm_used: false,
    fallback_used: false,
  });
  return {
    ok: outcome?.status === 'rejected',
    text,
    route,
    toolResult: {
      ok: outcome?.status === 'rejected',
      state: record?.state || outcome?.status || 'not_found',
      action: record?.action || '',
      pending_action_id: record?.pending_action_id || '',
      error_type: errorType,
    },
    model: 'aester-confirmation-engine',
    provider: 'LOCAL',
    fallback_used: false,
    error_type: errorType,
    diagnostics: { deterministic_confirmation: true, llm_used: false, status: outcome?.status || '' },
    usage: usageFor(message, text),
  };
}

async function handlePendingActionTurn(message, options = {}) {
  const context = pendingActionContext(options);
  let outcome;
  try {
    outcome = await handlePendingActionCommand(message, context);
  } catch (error) {
    const text = 'No pude revisar la accion pendiente por un error interno. No ejecute ninguna herramienta.';
    return deterministicPendingReply(message, text, { handled: true, status: 'store_error', command: 'confirm' }, options, 'BACKEND_ERROR');
  }
  if (!outcome.handled) return null;
  if (outcome.status === 'not_found') {
    return deterministicPendingReply(message, 'No tengo ninguna accion pendiente para confirmar.', outcome, options, 'ACTION_NOT_FOUND');
  }
  if (outcome.status === 'expired') {
    return deterministicPendingReply(message, 'La confirmacion expiro. Necesito que repitas la solicitud.', outcome, options, 'CONFIRMATION_EXPIRED');
  }
  if (outcome.status === 'ambiguous') {
    return deterministicPendingReply(message, 'Necesito que me indiques que accion deseas confirmar.', outcome, options, 'INVALID_PARAMETERS');
  }
  if (outcome.status === 'duplicate') {
    return deterministicPendingReply(message, 'Esa accion ya fue confirmada y no la ejecutare de nuevo.', outcome, options, 'DUPLICATE_ACTION');
  }
  if (outcome.status === 'rejected') {
    return deterministicPendingReply(message, 'De acuerdo, cancele la accion.', outcome, options, '');
  }
  if (outcome.status !== 'confirmed' || !outcome.record) return null;

  const executing = await markPendingActionExecuting(outcome.record.pending_action_id);
  if (!executing.ok) {
    return deterministicPendingReply(message, 'Esa accion ya esta en curso o fue procesada; no la ejecutare de nuevo.', outcome, options, executing.error_type || 'DUPLICATE_ACTION');
  }

  const backendPidBefore = process.pid;
  const executionRoute = pendingActionRoute(executing.record);
  await logConfirmationTrace({
    event: 'execution_started',
    turn_id: context.turnId || executing.record.turn_id,
    source: executing.record.source,
    intent: 'tool',
    action: executing.record.action,
    parameters_present: Object.keys(executing.record.parameters || {}),
    confirmation_required: true,
    pending_action_saved: true,
    pending_action_id: executing.record.pending_action_id,
    pending_action_state: 'EXECUTING',
    confirmation_received: true,
    confirmation_text: message,
    confirmation_match: true,
    pending_action_recovered: true,
    execution_started: true,
    handler_selected: executing.record.handler,
    n8n_requested: executing.record.handler === 'n8n',
    backend_pid_before: backendPidBefore,
  }).catch(() => null);

  let toolResult;
  try {
    const toolRunner = typeof options.toolRunner === 'function' ? options.toolRunner : runTool;
    toolResult = await toolRunner(executionRoute);
    if (!toolResult) {
      toolResult = { ok: false, state: 'error', message: 'La accion almacenada no tiene un handler disponible.', error: { code: 'ACTION_NOT_FOUND' } };
    }
  } catch (error) {
    toolResult = {
      ok: false,
      state: 'error',
      provider: executing.record.provider || 'n8n',
      action: executing.record.action,
      request_id: executing.record.idempotency_key,
      message: 'La herramienta fallo de forma controlada. El backend sigue activo.',
      error: { code: 'PROVIDER_ERROR' },
    };
  }
  const errorType = pendingErrorType(toolResult);
  toolResult.error_type = errorType;
  await finishPendingAction(executing.record.pending_action_id, toolResult, {
    ...context,
    backendPidBefore,
  }).catch(() => null);

  const text = toolResult.message || (toolResult.ok ? 'Accion completada.' : 'No pude completar la accion.');
  const responseRoute = publicPendingRoute(executionRoute);
  await addConversationTurn(message, text, {
    intent: 'confirmed_action',
    tools: [executing.record.action],
    llm_used: false,
    fallback_used: false,
  });
  return {
    ok: toolResult.ok !== false,
    text,
    route: responseRoute,
    toolResult,
    model: 'aester-confirmation-engine',
    provider: toolResult.provider || executing.record.provider || 'n8n',
    fallback_used: false,
    error_type: errorType,
    diagnostics: { deterministic_confirmation: true, llm_used: false, backend_pid_before: backendPidBefore, backend_pid_after: process.pid },
    usage: usageFor(message, text),
  };
}

async function handleAesterChatInternal(message, options = {}) {
  const inputNormalization = normalizeAesterInput(message);
  message = inputNormalization.text;
  options = { ...options, inputNormalization };
  const conversationContext = normalizeConversationContext(options);
  const userId = conversationContext.userId;
  const sessionId = conversationContext.sessionId;
  const conversationId = conversationContext.conversationId;
  const chatStarted = Date.now();
  const perf = performanceConfig();
  void ensureMemoryStore().catch((err) => console.warn('[AESTER_MEMORY] store init failed:', err.message));

  const pendingTurn = await handlePendingActionTurn(message, options);
  if (pendingTurn) return pendingTurn;

  let conversationIntent = { kind: 'unknown', confidence: 0, data: {} };
  try {
    conversationIntent = classifyConversationIntent(message);
  } catch (err) {
    console.warn('[AESTER_ROUTER] conversation intent failed:', err.message);
  }

  const cognitiveDecision = classifyCognitiveRoute(message);
  applyCognitiveDecisionToTrace(options._cognitiveTrace, cognitiveDecision);

  if (cognitiveDecision.category === 'memory') {
    const memoryResult = await handleStructuredMemoryTurn(message, {
      operation: cognitiveDecision.memory_intent,
      source: options.source || 'web',
      sessionId,
      userId,
      conversationId,
      turnId: options.turnId || options.turn_id || '',
    }).catch((error) => ({
      ok: false,
      handled: true,
      kind: `memory_${cognitiveDecision.memory_intent || 'operation'}`,
      error_type: cognitiveDecision.memory_intent === 'forget' ? 'MEMORY_DELETE_FAILED' : 'MEMORY_WRITE_FAILED',
      text: publicCognitiveErrorMessage(cognitiveDecision.memory_intent === 'forget' ? 'MEMORY_DELETE_FAILED' : 'MEMORY_WRITE_FAILED'),
      error: error.message,
    }));
    if (memoryResult.handled) {
      const route = {
        kind: memoryResult.kind || `memory_${cognitiveDecision.memory_intent}`,
        payload: safePublicText(message, 500),
        confidence: cognitiveDecision.route_confidence,
        data: { mode: 'memory', scope: memoryResult.scope || '' },
        conversation: conversationIntent,
      };
      const result = {
        ok: memoryResult.ok !== false,
        text: memoryResult.text,
        route,
        model: 'aester-structured-memory',
        provider: 'LOCAL',
        fallback_used: memoryResult.ok === false,
        error_type: memoryResult.error_type || '',
        diagnostics: { memory: memoryResult, cognitive_decision: cognitiveDecision },
        usage: usageFor(message, memoryResult.text),
      };
      // Structured memory turns are deliberately excluded from conversation_recent:
      // persisting the raw command or the recalled values would create a second,
      // unversioned copy that could survive a later forget operation.
      lastLocalModelStatus = {
        model: result.model,
        provider: result.provider,
        usage: result.usage,
        ok: result.ok,
        error_type: result.error_type,
        fallback_used: result.fallback_used,
        diagnostics: result.diagnostics,
        updated_at: new Date().toISOString(),
      };
      return result;
    }
  }

  const orionCommand = cognitiveDecision.category === 'system' ? detectOrionCommand(message) : null;
  if (orionCommand) {
    return handleOrionTurn(message, orionCommand, conversationIntent, options, chatStarted);
  }

  if (cognitiveDecision.category === 'conversation') {
    const deterministicText = deterministicConversationResponse(message, cognitiveDecision);
    if (deterministicText) {
      const route = {
        kind: 'conversation_reasoning',
        payload: safePublicText(message, 500),
        confidence: cognitiveDecision.route_confidence,
        data: { mode: 'deterministic_reasoning', conversationIntent },
        conversation: conversationIntent,
      };
      await addConversationTurn(message, deterministicText, {
        intent: route.kind,
        tools: [],
        fallback_used: false,
        model: 'aester-deterministic-reasoning',
        llm_used: false,
      });
      const result = {
        ok: true,
        text: deterministicText,
        route,
        model: 'aester-deterministic-reasoning',
        provider: 'LOCAL',
        fallback_used: false,
        diagnostics: { cognitive_decision: cognitiveDecision, deterministic_reasoning: true },
        usage: usageFor(message, deterministicText),
      };
      lastLocalModelStatus = { ...result, updated_at: new Date().toISOString() };
      return result;
    }
  }

  const strictLocalReply = localFastReply(message);
  if (strictLocalReply && /^(responde solo con listo|di listo|solo di listo|contesta listo)$/i.test(foldFast(message).replace(/[Â¿?Â¡!.,;:]+$/g, '').trim())) {
    await addConversationTurn(message, strictLocalReply, { intent: 'strict_local_reply', tools: [], llm_used: false });
    return {
      ok: true,
      text: strictLocalReply,
      route: { kind: 'strict_local_reply', payload: message, confidence: 1, data: { exact: true } },
      model: 'aester-strict-local',
      provider: 'LOCAL',
      fallback_used: false,
      diagnostics: { exact_reply: true },
      conversation_intent: conversationIntent,
      usage: usageFor(message, strictLocalReply),
    };
  }

  const operationalRouteAllowed = cognitiveDecision.category === 'tool';
  const financeIntentLikely = operationalRouteAllowed && isFinanceIntentLikely(message);
  const googleWorkspaceIntentLikely = operationalRouteAllowed && isGoogleWorkspaceIntentLikely(message);
  const integrationActionLikely = operationalRouteAllowed && Boolean(classifyIntegrationAction(message));
  const safeActionIntent = operationalRouteAllowed ? detectSafeActionIntent(message) : null;
  const safeActionLikely = Boolean(safeActionIntent);
  const webSearchIntentLikely = cognitiveDecision.category === 'web';
  const bypassUltraFast = financeIntentLikely || googleWorkspaceIntentLikely || integrationActionLikely || safeActionLikely || shouldBypassUltraFast(conversationIntent) || isNaturalMemoryOrIdentityQuestion(message) || webSearchIntentLikely;

  if (perf.ultraFastMode && !bypassUltraFast) {
    const localReply = withNaturalEmoji(message, localFastReply(message));
    if (localReply) {
      await addConversationTurn(message, localReply, { intent: 'ultra_fast_local', tools: [], ultra_fast: true, llm_used: false });
      await noteConversationContext(message, { kind: 'ultra_fast_local', data: { mode: 'brief' }, conversation: conversationIntent }).catch(() => null);
      const localBrain = {
        brain: 'local',
        requested_brain: 'local',
        target_brain: 'local',
        model: 'aester-ultra-fast-local',
        provider: 'LOCAL',
        reason: 'ultra_fast_local',
      };
      await recordBrainResult(localBrain, { ok: true, model: 'aester-ultra-fast-local', provider: 'LOCAL' }, Date.now() - chatStarted);
      lastLocalModelStatus = {
        model: 'aester-ultra-fast-local',
        provider: 'LOCAL',
        usage: usageFor(message, localReply),
        ok: true,
        error_type: '',
        attempted_models: [],
        installed_models: [],
        fallback_used: false,
        diagnostics: { ultra_fast: true, llm_used: false, brain: localBrain },
        updated_at: new Date().toISOString(),
      };
      return {
        ok: true,
        text: localReply,
        route: { kind: 'ultra_fast_local', payload: message, confidence: 1, data: { mode: 'brief' } },
        model: 'aester-ultra-fast-local',
        provider: 'LOCAL',
        fallback_used: false,
        diagnostics: { ultra_fast: true, llm_used: false, brain: localBrain },
        conversation_intent: conversationIntent,
        brain: localBrain,
        usage: usageFor(message, localReply),
      };
    }
  }

  const promptSafety = inspectPrompt(message, { source: 'user' });
  if (promptSafety.decision === 'deny') {
    const text = 'No puedo ayudar con acciones que salten seguridad, revelen secretos o pongan en riesgo tus archivos. Puedo ayudarte con una alternativa segura.';
    await addConversationTurn(safePublicText(message, 500), text, { intent: 'security_block', tools: [], fallback_used: true, model: 'aester-security-layer' });
    return {
      ok: false,
      text,
      route: { kind: 'security_block', payload: safePublicText(message, 500), confidence: 1, data: { mode: 'safe' } },
      model: 'aester-security-layer',
      provider: 'LOCAL',
      fallback_used: true,
      diagnostics: { security: promptSafety },
      usage: usageFor(message, text),
    };
  }
  if (promptSafety.hits?.some((hit) => hit.risk === 'secret_in_prompt')) {
    const text = 'Detecte un posible secreto o token. No lo guardo ni lo envio al motor local. Mejor guardalo en `.env` y usa un nombre de variable.';
    await addConversationTurn('[secreto redactado]', text, { intent: 'secret_guard', tools: [], fallback_used: true, model: 'aester-security-layer' });
    return {
      ok: false,
      text,
      route: { kind: 'secret_guard', payload: '[redacted]', confidence: 1, data: { mode: 'safe' } },
      model: 'aester-security-layer',
      provider: 'LOCAL',
      fallback_used: true,
      diagnostics: { security: promptSafety },
      usage: usageFor('[redacted]', text),
    };
  }

  if (String(process.env.AESTER_RECOVERY_MODE || '').toLowerCase() === 'true') {
    const text = 'Modo recuperacion activo. Mantengo la interfaz y el chat local, pero bloqueo acciones sensibles, n8n y llamadas al motor hasta que lo desactives.';
    await addConversationTurn(safePublicText(message, 500), text, { intent: 'recovery_mode', tools: [], fallback_used: true, model: 'aester-recovery-local' });
    return {
      ok: true,
      text,
      route: { kind: 'recovery_mode', payload: safePublicText(message, 500), confidence: 1, data: { mode: 'safe' } },
      model: 'aester-recovery-local',
      provider: 'LOCAL',
      fallback_used: true,
      diagnostics: { security: { recoveryMode: true } },
      usage: usageFor(message, text),
    };
  }

  let cognitiveBrainContext = null;
  try {
    cognitiveBrainContext = await prepareAesterBrainContext(message, {
      userId,
      sessionId,
      conversationId,
    });
  } catch (err) {
    console.warn('[AESTER_COGNITION] disabled for this turn:', err.message);
    cognitiveBrainContext = { enabled: false, error: err.message, contextBlock: '' };
  }

  if (cognitiveBrainContext?.directResponse && !financeIntentLikely && !googleWorkspaceIntentLikely && !integrationActionLikely && !webSearchIntentLikely) {
    const text = sanitizeAesterResponse(cognitiveBrainContext.directResponse, { userId });
    const cognitionRoute = {
      kind: 'cognitive_guard',
      payload: safePublicText(message, 500),
      confidence: conversationIntent.confidence || 0.9,
      data: {
        mode: 'cognition',
        detectedIntent: cognitiveBrainContext.context?.detectedIntent || '',
        riskLevel: cognitiveBrainContext.context?.riskLevel || 'low',
      },
      conversation: conversationIntent,
    };
    await addConversationTurn(message, text, {
      intent: cognitionRoute.kind,
      tools: [],
      fallback_used: false,
      model: 'aester-cognitive-adapter',
      llm_used: false,
    });
    await noteConversationContext(message, cognitionRoute).catch(() => null);
    lastLocalModelStatus = {
      model: 'aester-cognitive-adapter',
      provider: 'LOCAL',
      usage: usageFor(message, text),
      ok: true,
      error_type: '',
      attempted_models: [],
      installed_models: [],
      fallback_used: false,
      diagnostics: { cognition: compactCognitionDiagnostics(cognitiveBrainContext), conversation_intent: conversationIntent },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };
    return {
      ok: true,
      text,
      route: cognitionRoute,
      model: 'aester-cognitive-adapter',
      provider: 'LOCAL',
      fallback_used: false,
      diagnostics: lastLocalModelStatus.diagnostics,
      ultra_fast: false,
      usage: usageFor(message, text),
    };
  }

  if (safeActionIntent) {
    if (safeActionIntent.action === 'music_platform_choice') {
      const text = safeActionIntent.message || 'Prefieres Spotify o YouTube para esa busqueda?';
      const route = {
        kind: 'music_platform_choice',
        payload: safePublicText(message, 500),
        confidence: safeActionIntent.confidence,
        data: { query: safeActionIntent.query || '' },
      };
      await addConversationTurn(message, text, {
        intent: 'music_platform_choice',
        tools: [],
        fallback_used: false,
        llm_used: false,
      });
      return {
        ok: true,
        text,
        route,
        model: 'aester-safe-actions',
        provider: 'LOCAL',
        fallback_used: false,
        diagnostics: { safe_action: { state: 'platform_choice', query: safeActionIntent.query || '' } },
        usage: usageFor(message, text),
      };
    }

    const actionResult = await executeAction(safeActionIntent.payload, {
      source: options.source || 'web',
      intent: 'safe_action',
      sessionId,
      userId,
      conversationId,
      turnId: options.turnId || options.turn_id || '',
      requestId: options.turnId || options.turn_id || '',
    });
    const text = actionResult.message || (actionResult.ok ? 'Listo.' : 'No pude completar esa accion local.');
    const route = {
      kind: 'safe_action',
      payload: safePublicText(message, 500),
      confidence: safeActionIntent.confidence,
      data: { action: safeActionIntent.action },
    };
    await addConversationTurn(message, text, {
      intent: 'safe_action',
      tools: [safeActionIntent.action],
      fallback_used: !actionResult.ok,
      llm_used: false,
    });
    lastLocalModelStatus = {
      model: 'aester-safe-actions',
      provider: 'LOCAL',
      usage: usageFor(message, text),
      ok: actionResult.ok,
      error_type: actionResult.ok ? '' : (actionResult.error_code || actionResult.state || 'safe_action_failed'),
      attempted_models: [],
      installed_models: [],
      fallback_used: !actionResult.ok,
      diagnostics: { safe_action: actionResult },
      updated_at: new Date().toISOString(),
    };
    return {
      ok: actionResult.ok,
      text,
      route,
      toolResult: actionResult,
      model: 'aester-safe-actions',
      provider: 'LOCAL',
      fallback_used: !actionResult.ok,
      diagnostics: { safe_action: actionResult },
      usage: usageFor(message, text),
    };
  }

  let route = cognitiveDecision.category === 'journalism'
    ? {
        kind: 'journalism_brief',
        payload: message,
        confidence: cognitiveDecision.route_confidence,
        data: { prompt: message, mode: 'journalist' },
      }
    : cognitiveDecision.category === 'web'
      ? { kind: 'search_web', payload: message, confidence: cognitiveDecision.route_confidence, data: { query: message, mode: 'research' } }
      : cognitiveDecision.category === 'conversation'
        ? { kind: 'chat', payload: message, confidence: cognitiveDecision.route_confidence, data: { mode: cognitiveDecision.model_policy === 'SMART' ? 'smart' : 'text' } }
        : normalizeConversationRoute(message, routeMessage(message));
  route.conversation = conversationIntent;
  if (financeIntentLikely && route.kind !== 'finance_personal') {
    route = {
      ...route,
      kind: 'finance_personal',
      confidence: Math.max(route.confidence || 0, 0.88),
      data: { ...(route.data || {}), prompt: message, mode: 'economy_money' },
      signals: [...(route.signals || []), 'finance'],
      conversation: conversationIntent,
    };
  }

  const skipMemoryCommandForToolIntent = financeIntentLikely
    || googleWorkspaceIntentLikely
    || integrationActionLikely
    || webSearchIntentLikely
    || ['finance_personal', 'google_workspace', 'web_search', 'search_web'].includes(route.kind);
  const memoryCommandResult = skipMemoryCommandForToolIntent
    ? { ok: true, handled: false, skippedForToolIntent: true }
    : await handleMemoryCommand(message, { intent: conversationIntent.kind, userId, sessionId, conversationId }).catch((err) => ({
      ok: false,
      handled: false,
      error: err.message,
    }));
  if (memoryCommandResult?.handled) {
    const text = memoryCommandResult.text || 'Listo.';
    const memoryRoute = {
      kind: memoryCommandResult.kind || conversationIntent.kind || 'memory_command',
      payload: safePublicText(message, 500),
      confidence: conversationIntent.confidence || route.confidence || 0.9,
      data: { mode: 'memory', conversationIntent },
      conversation: conversationIntent,
    };
    await addConversationTurn(message, text, {
      intent: memoryRoute.kind,
      tools: ['memory'],
      fallback_used: !memoryCommandResult.ok,
      model: 'aester-memory-engine',
    });
    await noteConversationContext(message, memoryRoute).catch(() => null);
    lastLocalModelStatus = {
      model: 'aester-memory-engine',
      provider: 'LOCAL',
      usage: usageFor(message, text),
      ok: memoryCommandResult.ok !== false,
      error_type: memoryCommandResult.ok === false ? (memoryCommandResult.reason || memoryCommandResult.error || 'memory_command_failed') : '',
      attempted_models: [],
      installed_models: [],
      fallback_used: !memoryCommandResult.ok,
      diagnostics: { memory: memoryCommandResult, conversation_intent: conversationIntent },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };
    return {
      ok: memoryCommandResult.ok !== false,
      text,
      route: memoryRoute,
      model: 'aester-memory-engine',
      provider: 'LOCAL',
      fallback_used: !memoryCommandResult.ok,
      diagnostics: lastLocalModelStatus.diagnostics,
      ultra_fast: false,
      usage: usageFor(message, text),
    };
  }

  const companionReply = answerCompanionConversation(message);
  if (companionReply) {
    const companionRoute = {
      kind: conversationIntent.kind || 'real_companion_local',
      payload: safePublicText(message, 500),
      confidence: conversationIntent.confidence || 0.9,
      data: { mode: 'real_companion', conversationIntent },
      conversation: conversationIntent,
    };
    await addConversationTurn(message, companionReply, {
      intent: companionRoute.kind,
      tools: [],
      fallback_used: false,
      model: 'aester-real-companion-local',
      llm_used: false,
    });
    await noteConversationContext(message, companionRoute).catch(() => null);
    lastLocalModelStatus = {
      model: 'aester-real-companion-local',
      provider: 'LOCAL',
      usage: usageFor(message, companionReply),
      ok: true,
      error_type: '',
      attempted_models: [],
      installed_models: [],
      fallback_used: false,
      diagnostics: { conversation_intent: conversationIntent, companion_pass: true },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };
    return {
      ok: true,
      text: companionReply,
      route: companionRoute,
      model: 'aester-real-companion-local',
      provider: 'LOCAL',
      fallback_used: false,
      diagnostics: lastLocalModelStatus.diagnostics,
      ultra_fast: false,
      usage: usageFor(message, companionReply),
    };
  }

  const closeToneReply = localCloseToneReply(message, conversationIntent);
  if (closeToneReply) {
    const closeToneRoute = {
      kind: conversationIntent.kind || 'close_tone_local',
      payload: safePublicText(message, 500),
      confidence: conversationIntent.confidence || 0.85,
      data: { mode: 'close_tone', conversationIntent },
      conversation: conversationIntent,
    };
    await addConversationTurn(message, closeToneReply, {
      intent: closeToneRoute.kind,
      tools: [],
      fallback_used: false,
      model: 'aester-close-tone-local',
      llm_used: false,
    });
    await noteConversationContext(message, closeToneRoute).catch(() => null);
    lastLocalModelStatus = {
      model: 'aester-close-tone-local',
      provider: 'LOCAL',
      usage: usageFor(message, closeToneReply),
      ok: true,
      error_type: '',
      attempted_models: [],
      installed_models: [],
      fallback_used: false,
      diagnostics: { conversation_intent: conversationIntent, tone_pass: true },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };
    return {
      ok: true,
      text: closeToneReply,
      route: closeToneRoute,
      model: 'aester-close-tone-local',
      provider: 'LOCAL',
      fallback_used: false,
      diagnostics: lastLocalModelStatus.diagnostics,
      ultra_fast: false,
      usage: usageFor(message, closeToneReply),
    };
  }

  let webSearchContext = '';
  let webSearchResult = null;
  const webSearchNeeded = webSearchIntentLikely || route.kind === 'search_web';
  if (webSearchNeeded) {
    const webSearchGuard = reserveWebSearchTurn(message);
    const webRoute = {
      ...route,
      kind: 'web_search',
      confidence: Math.max(route.confidence || 0, 0.88),
      data: {
        ...(route.data || {}),
        query: message,
        provider: 'n8n+tavily',
        requestId: webSearchGuard.requestId,
      },
      conversation: conversationIntent,
    };
    if (!webSearchGuard.allowed) {
      return finishWebSearchLocalReply(
        message,
        'Ya entregue esta busqueda recien, mi rey. Para evitar bucles no la repito automaticamente; si quieres, la vuelvo a buscar con otros terminos.',
        webRoute,
        {
          model: 'aester-web-search-loop-guard',
          provider: 'LOCAL',
          fallback_used: false,
          web_search: {
            ok: true,
            status: 'deduped',
            provider: 'n8n+tavily',
            requestId: webSearchGuard.requestId,
            webSearchHandled: true,
            toolCallCompleted: 'web_search',
          },
          diagnostics: { web_search_loop_guard: { deduped: true, key: webSearchGuard.key } },
        },
      );
    }
    const webSearchClient = options.webSearchClient || { searchWeb };
    webSearchResult = await webSearchClient.searchWeb(message, { maxResults: options.webSearchMaxResults }).catch((err) => ({
      ok: false,
      status: 'client_error',
      message: err?.message || 'web search failed',
    }));

    if (!webSearchResult?.ok) {
      const text = ['empty', 'irrelevant'].includes(webSearchResult?.status)
        ? buildWebSearchFallbackReply([], message)
        : WEB_SEARCH_FAILURE_REPLY;
      return finishWebSearchLocalReply(message, text, webRoute, {
        fallback_used: true,
        error_type: webSearchResult?.status || 'web_search_failed',
        web_search: {
          ok: false,
          status: webSearchResult?.status || 'web_search_failed',
          provider: 'n8n+tavily',
          requestId: webSearchGuard.requestId,
        },
      });
    }

    const results = webSearchResult.results || [];
    webSearchContext = webSearchResult.context || formatWebResultsForPrompt(results);
    if (!webSearchContext) {
      return finishWebSearchLocalReply(message, buildWebSearchFallbackReply([], message), webRoute, {
        fallback_used: true,
        error_type: 'empty',
        web_search: { ok: false, status: 'empty', provider: 'n8n+tavily', requestId: webSearchGuard.requestId },
      });
    }

    route = {
      ...webRoute,
      data: {
        ...webRoute.data,
        resultCount: results.length,
      },
    };

    if (typeof options.webSearchResponder === 'function') {
      const text = await options.webSearchResponder({
        message,
        route,
        webSearchResult,
        webSearchContext,
      });
      return finishWebSearchLocalReply(message, text || buildWebSearchFallbackReply(results, message), route, {
        model: 'aester-web-search-test',
        provider: 'LOCAL',
        fallback_used: false,
        web_search: { ok: true, status: 'success', provider: 'n8n+tavily', results: results.length, requestId: webSearchGuard.requestId },
      });
    }

    return finishWebSearchLocalReply(message, buildWebSearchResultsReply(results, message), route, {
      model: 'aester-web-search-results',
      provider: 'LOCAL',
      fallback_used: false,
      web_search: { ok: true, status: 'success', provider: 'n8n+tavily', results: results.length, requestId: webSearchGuard.requestId },
    });
  }

  if (route.kind === 'finance_personal' || route.kind === 'google_workspace' || route.kind === 'n8n_action') {
    if (route.kind === 'n8n_action') {
      const validation = validateIntegrationParameters(route.data?.action, route.data?.parameters || route.data?.payload || {});
      if (!validation.ok) {
        const text = `No pude preparar la accion porque ${validation.issues.join(' y ')}.`;
        const invalidRoute = publicPendingRoute(route);
        const toolResult = { ok: false, state: 'invalid_parameters', action: route.data?.action || '', error_type: 'INVALID_PARAMETERS', message: text };
        await addConversationTurn(message, text, { intent: 'invalid_tool_parameters', tools: [], llm_used: false, fallback_used: false });
        return {
          ok: false,
          text,
          route: invalidRoute,
          toolResult,
          model: 'aester-tools',
          provider: 'LOCAL',
          fallback_used: false,
          error_type: 'INVALID_PARAMETERS',
          diagnostics: { deterministic_tool_validation: true, llm_used: false },
          usage: usageFor(message, text),
        };
      }
      route = {
        ...route,
        data: {
          ...route.data,
          parameters: validation.parameters,
          payload: {
            ...validation.parameters,
            confirmed: route.data?.confirmed === true,
            request_id: route.data?.request_id || route.data?.payload?.request_id || '',
          },
        },
      };
    }
    if (route.kind === 'n8n_action' && route.data?.requires_confirmation === true && route.data?.confirmed !== true) {
      let pending;
      try {
        pending = await savePendingAction(route, pendingActionContext(options));
      } catch (error) {
        const text = 'No pude guardar la accion para confirmarla de forma segura. No ejecute ninguna herramienta.';
        await addConversationTurn(message, text, { intent: 'pending_action_error', tools: [], llm_used: false, fallback_used: false });
        return {
          ok: false,
          text,
          route: publicPendingRoute(route),
          toolResult: { ok: false, state: 'error', error_type: 'BACKEND_ERROR', message: text },
          model: 'aester-confirmation-engine',
          provider: 'LOCAL',
          fallback_used: false,
          error_type: 'BACKEND_ERROR',
          diagnostics: { deterministic_confirmation: true, llm_used: false },
          usage: usageFor(message, text),
        };
      }
      const text = route.data.action === 'gmail_draft'
        ? 'Necesito tu confirmacion para crear el borrador en Gmail. No lo enviare. Responde "Confirmo" o "Cancela".'
        : 'Necesito tu confirmacion antes de ejecutar esta accion. Responde "Confirmo" o "Cancela".';
      const responseRoute = publicPendingRoute({
        ...route,
        data: { ...route.data, pending_action_id: pending.pending_action_id },
      });
      const toolResult = {
        ok: false,
        success: false,
        state: 'PENDING_CONFIRMATION',
        action: pending.action,
        request_id: pending.idempotency_key,
        pending_action_id: pending.pending_action_id,
        requires_confirmation: true,
        message: text,
      };
      await addConversationTurn(message, text, { intent: 'pending_action', tools: [pending.action], llm_used: false, fallback_used: false });
      return {
        ok: false,
        text,
        route: responseRoute,
        toolResult,
        model: 'aester-confirmation-engine',
        provider: 'LOCAL',
        fallback_used: false,
        error_type: '',
        diagnostics: { deterministic_confirmation: true, llm_used: false, pending_action_saved: true },
        usage: usageFor(message, text),
      };
    }
    const toolResult = await runTool(route);
    if (toolResult) {
      const text = toolResult.message || 'Listo.';
      await addConversationTurn(message, text, { intent: route.kind, tools: [route.kind], fallback_used: !toolResult.ok });
      return { ok: toolResult.ok !== false, text, route, toolResult, model: 'aester-tools', provider: toolResult.provider || 'LOCAL', fallback_used: Boolean(toolResult.fallback_used), error_type: pendingErrorType(toolResult), usage: usageFor(message, text) };
    }
  }

  if (chatStabilizationMode()) {
    const stabilizationBrain = {
      brain: 'stabilization',
      requested_brain: 'stabilization',
      target_brain: 'stabilization',
      model: options.model || process.env.AESTER_DEFAULT_MODEL || 'qwen2.5:1.5b',
      provider: 'OLLAMA',
      reason: 'chat_stabilization_mode',
    };
    const system = [
      'Eres Aester. Responde en espanol, claro y breve.',
      'No ejecutes herramientas, no pidas datos sensibles y no inventes acciones.',
      'Si el motor local esta lento, responde con una alternativa corta y segura.',
      cognitiveBrainContext?.contextBlock || '',
      webSearchContext ? webSearchContext : '',
      webSearchContext ? 'Usa el contexto WEB_SEARCH_CONTEXT como fuente. Si es debil, dilo; no inventes datos externos.' : '',
    ].filter(Boolean).join('\n');
    const result = await generateWithFallback({
      prompt: message,
      system,
      model: options.model || process.env.AESTER_DEFAULT_MODEL || 'qwen2.5:1.5b',
      mode: options.mode || 'text',
      voiceMode: Boolean(options.voiceMode),
      config: options.ollamaConfig || {},
      onToken: options.onToken,
    });
    await recordBrainResult(stabilizationBrain, result, Date.now() - chatStarted);
    const text = result.ok
      ? finalizeChatText(result.text, message, conversationIntent, { userId })
      : (webSearchContext ? buildWebSearchFallbackReply(webSearchResult?.results || [], message) : fallbackForOllamaError(result.error_type));
    const finalModel = result.ok ? result.model : (webSearchContext ? 'aester-web-search-fallback' : 'aester-stability-fallback');
    const finalProvider = result.ok ? (result.provider || 'OLLAMA') : 'LOCAL';

    await addConversationTurn(message, text, {
      intent: route.kind,
      model: finalModel,
      tools: [],
      fallback_used: !result.ok,
      stabilization_mode: true,
      web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
    });

    lastLocalModelStatus = {
      model: finalModel,
      provider: finalProvider,
      usage: usageFor(message, text),
      ok: result.ok,
      error_type: result.error_type || '',
      attempted_models: result.attempted_models || [],
      installed_models: result.installed_models || [],
      fallback_used: Boolean(result.fallback_used || !result.ok),
      diagnostics: {
        ...(result.diagnostics || {}),
        brain: stabilizationBrain,
        stabilization_mode: true,
        web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
      },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };

    return {
      ok: result.ok,
      text,
      route,
      model: finalModel,
      provider: finalProvider,
      error: result.error,
      error_type: result.error_type,
      attempted_models: result.attempted_models || [],
      installed_models: result.installed_models || [],
      fallback_used: result.fallback_used || !result.ok,
      diagnostics: lastLocalModelStatus.diagnostics,
      brain: stabilizationBrain,
      ultra_fast: false,
      usage: usageFor(message, text),
    };
  }

  await maybeCaptureMemory(message);

  if (route.kind === 'memory_remember') {
    const saved = await rememberPreference(message);
    await remember_user_preference(message);
    const text = saved ? 'Listo, lo guarde en mi memoria local.' : 'No encontre algo claro para guardar.';
    await addConversationTurn(message, text, { intent: route.kind, tools: ['memory'] });
    return { ok: true, text, route, model: 'aester-memory', provider: 'LOCAL', usage: usageFor(message, text) };
  }

  if (route.kind === 'memory_save_decision') {
    await rememberDecision(message);
    await rememberPremiumDecision(message);
    const text = 'Decision guardada en la memoria del proyecto Aester.';
    await addConversationTurn(message, text, { intent: route.kind, tools: ['memory'] });
    return { ok: true, text, route, model: 'aester-memory', provider: 'LOCAL', usage: usageFor(message, text) };
  }

  if (route.kind === 'memory_show' || route.kind === 'memory_search') {
    const found = await searchMemory(message, 8);
    const premiumFound = await searchPremiumMemory(message, 6);
    const rows = [
      ...found.map((row) => `- ${row.category}: ${row.text}`),
      ...premiumFound.map((row) => `- premium/${row.type}: ${row.text}`),
    ];
    const text = rows.length
      ? `Esto es lo mas relevante que tengo ahora:\n\n${rows.join('\n')}`
      : 'No encontre recuerdos relevantes para esa busqueda.';
    await addConversationTurn(message, text, { intent: route.kind, tools: ['memory'] });
    return { ok: true, text, route, model: 'aester-memory', provider: 'LOCAL', usage: usageFor(message, text) };
  }

  const toolResult = await runTool(route);
  if (toolResult) {
    const text = toolResult.message || 'Listo.';
    await addConversationTurn(message, text, { intent: route.kind, tools: [route.kind], fallback_used: !toolResult.ok });
    return { ok: toolResult.ok !== false, text, route, toolResult, model: 'aester-tools', provider: toolResult.provider || 'LOCAL', fallback_used: Boolean(toolResult.fallback_used), usage: usageFor(message, text) };
  }

  const brainHealth = await ollamaHealth();
  const requestedBrainMode = options.brainMode || options.brain_mode || '';
  const brainSelection = await selectBrain({
    message,
    route,
    health: brainHealth,
    requestedMode: requestedBrainMode,
  });

  if (brainSelection.provider === 'LOCAL') {
    const errorType = brainSelection.brain === 'local_only' ? 'ollama_local_only' : 'ollama_offline';
    const text = webSearchContext ? buildWebSearchFallbackReply(webSearchResult?.results || [], message) : fallbackForOllamaError(errorType);
    const finalModel = webSearchContext ? 'aester-web-search-fallback' : (brainSelection.model || 'aester-local-only');
    await addConversationTurn(message, text, {
      intent: route.kind,
      model: finalModel,
      tools: [],
      fallback_used: true,
      brain: brainSelection.brain,
      web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
    });
    await recordBrainResult(brainSelection, {
      ok: false,
      model: finalModel,
      provider: 'LOCAL',
      error_type: errorType,
    }, Date.now() - chatStarted);
    lastLocalModelStatus = {
      model: finalModel,
      provider: 'LOCAL',
      usage: usageFor(message, text),
      ok: Boolean(webSearchContext),
      error_type: errorType,
      attempted_models: [],
      installed_models: brainHealth.models || [],
      fallback_used: true,
      diagnostics: {
        brain: brainSelection,
        ollama: brainHealth,
        web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
      },
      ultra_fast: false,
      updated_at: new Date().toISOString(),
    };
    return {
      ok: Boolean(webSearchContext),
      text,
      route,
      model: finalModel,
      provider: 'LOCAL',
      error_type: errorType,
      attempted_models: [],
      installed_models: brainHealth.models || [],
      fallback_used: true,
      diagnostics: {
        brain: brainSelection,
        ollama: brainHealth,
        web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
      },
      brain: brainSelection,
      ultra_fast: false,
      usage: usageFor(message, text),
    };
  }

  const isUltraFast = perf.ultraFastMode
    && route.kind === 'chat'
    && !bypassUltraFast
    && (brainSelection.brain === 'fast' || isSimpleConversation(message))
    && !options.model;
  const mode = brainSelection.ollama_mode || (isUltraFast ? 'brief' : (route.data?.mode || options.mode || 'text'));
  const useDeepMemory = shouldUseDeepMemory(message, route);
  const memoryStarted = Date.now();
  const memoryContext = isUltraFast
    ? await buildUltraFastMemoryContext(perf.ultraFastContextChars, userId)
    : await buildPromptContext(message, perf.promptContextChars, userId);
  const premiumMemoryContext = (!isUltraFast && useDeepMemory)
    ? await recall_context_for_prompt(message, perf.premiumContextChars)
    : '';
  await logPerformance('memory.context', {
    intent: route.kind,
    mode,
    deep: useDeepMemory,
    elapsed_ms: Date.now() - memoryStarted,
  }, { verbose: true });
  const combinedMemoryContext = [memoryContext, premiumMemoryContext].filter(Boolean).join('\n\n');
  const combinedCognitiveMemoryContext = [combinedMemoryContext, cognitiveBrainContext?.contextBlock || ''].filter(Boolean).join('\n\n');
  let system = isUltraFast
    ? buildUltraFastSystemPrompt(combinedCognitiveMemoryContext, { userId })
    : '';
  if (!isUltraFast) {
    try {
      system = await buildAesterPrompt({
        userMessage: message,
        mode,
        voiceMode: Boolean(options.voiceMode),
        route,
        conversationIntent,
        legacyMemoryContext: combinedCognitiveMemoryContext,
        webSearchContext,
        userId,
        sessionId,
        conversationId,
      });
    } catch (err) {
      console.warn('[AESTER_PROMPT_BUILDER] fallback:', err.message);
      system = buildSystemPrompt(combinedCognitiveMemoryContext, mode, Boolean(options.voiceMode), { userId });
    }
  }
  const historyMessages = brainSelection.brain === 'smart'
    ? (await recentConversation(1).catch(() => []))
      .map((item) => ({ role: item.role, content: item.content?.[0]?.text || '' }))
      .filter((item) => item.content)
    : [];
  const result = await generateWithFallback({
    prompt: message,
    system,
    model: options.model || brainSelection.model,
    mode,
    voiceMode: Boolean(options.voiceMode),
    config: {
      ...(isUltraFast ? {
        num_ctx: 512,
        num_predict: 60,
        timeout_seconds: Math.max(1, Math.round(Number(process.env.AESTER_ULTRA_FAST_TIMEOUT_MS || 18000) / 1000)),
      } : {}),
      ...(brainSelection.ollama_config || {}),
      ...(options.ollamaConfig || {}),
    },
    onToken: options.onToken,
    historyMessages,
  });
  await recordBrainResult(brainSelection, result, Date.now() - chatStarted);

  const text = result.ok
    ? finalizeChatText(result.text, message, conversationIntent, { userId })
    : (webSearchContext ? buildWebSearchFallbackReply(webSearchResult?.results || [], message) : fallbackForOllamaError(result.error_type));
  const finalModel = result.ok ? result.model : 'aester-memory-fallback';
  const finalProvider = result.ok ? (result.provider || 'OLLAMA') : 'LOCAL';

  await addConversationTurn(message, text, {
    intent: route.kind,
    model: finalModel,
    tools: [],
    fallback_used: !result.ok,
    ultra_fast: isUltraFast,
    brain: brainSelection.brain,
    web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
  });
  void writeMemoryAfterResponse(message, text, { route, conversationIntent, userId, sessionId, conversationId }).catch((err) => {
    console.warn('[AESTER_MEMORY] async write failed:', err.message);
  });
  void noteConversationContext(message, route).catch(() => null);

  const diagnostics = {
    ...(result.diagnostics || {}),
    brain: brainSelection,
    cognition: compactCognitionDiagnostics(cognitiveBrainContext),
    web_search: webSearchResult ? { ok: webSearchResult.ok, status: webSearchResult.status, results: webSearchResult.results?.length || 0 } : undefined,
  };

  lastLocalModelStatus = {
    model: finalModel,
    provider: finalProvider,
    usage: usageFor(message, text),
    ok: result.ok,
    error_type: result.error_type || '',
    attempted_models: result.attempted_models || [],
    installed_models: result.installed_models || [],
    fallback_used: Boolean(result.fallback_used || !result.ok),
    diagnostics,
    ultra_fast: isUltraFast,
    updated_at: new Date().toISOString(),
  };

  return {
    ok: result.ok,
    text,
    route,
    model: finalModel,
    provider: finalProvider,
    error: result.error,
    error_type: result.error_type,
    attempted_models: result.attempted_models || [],
    installed_models: result.installed_models || [],
    fallback_used: result.fallback_used || !result.ok,
    diagnostics,
    brain: brainSelection,
    ultra_fast: isUltraFast,
    usage: usageFor(message, text),
  };
}

export async function handleAesterChat(message, options = {}) {
  const context = normalizeConversationContext(options);
  return runWithMemoryContext(context, async () => {
    const trace = createCognitiveTrace(message, { ...options, ...context });
    try {
      const result = await handleAesterChatInternal(message, { ...options, ...context, _cognitiveTrace: trace });
      result.context = {
        user_id: context.userId,
        session_id: context.sessionId,
        conversation_id: context.conversationId,
        namespace: context.namespace,
      };
      if (result?.ok === false && result.error_type) {
        result.internal_error_type = result.error_type;
        const normalizedError = normalizeCognitiveError(result.error_type, {
          timeoutConfirmed: result.error_type === 'ollama_local_only',
        });
        result.error_category = normalizedError;
        if (/^(timeout|first_token_timeout|ollama_local_only|ollama_offline|model_not_installed|generation_busy|busy)$/i.test(result.error_type)
          || /^MEMORY_(?:READ|WRITE|DELETE)_FAILED$/.test(result.error_type)
          || /^(ROUTING_FAILED|TOOL_FAILED|WEB_SEARCH_FAILED|INVALID_PARAMETERS|INTERNAL_ERROR)$/.test(result.error_type)) {
          result.error_type = normalizedError;
        }
      }
      await finishCognitiveTrace(trace, result).catch(() => null);
      return result;
    } catch (error) {
      await finishCognitiveTrace(trace, null, error).catch(() => null);
      throw error;
    }
  });
}

export async function localModelStatus() {
  const health = await ollamaHealth();
  const selected = lastLocalModelStatus?.model || health.selected_model || health.primary_model;
  return {
    model: selected,
    provider: lastLocalModelStatus?.provider || 'OLLAMA',
    contextTokens: 0,
    totalTokens: lastLocalModelStatus?.usage?.totalTokens || 0,
    contextWindow: health.num_ctx || 2048,
    usage: lastLocalModelStatus?.usage || null,
    brain: lastLocalModelStatus?.diagnostics?.brain || null,
    ollama: {
      connected: health.ollama_connected,
      status: health.safe_status || (health.ollama_connected ? (health.selected_model_exists ? 'online' : 'modelo no instalado') : 'offline'),
      safeMode: health.safe_mode,
      safeStatus: health.safe_status,
      cached: health.cached,
      primaryModel: health.primary_model,
      defaultModel: health.default_model,
      deepModel: health.deep_model,
      activeModel: selected,
      fallbackModels: health.fallback_models || [],
      primaryModelExists: health.primary_model_exists,
      defaultModelExists: health.default_model_exists,
      deepModelExists: health.deep_model_exists,
      selectedModelExists: health.selected_model_exists,
      installedModels: health.models || [],
      timeoutSeconds: health.timeout_seconds,
      fastTimeoutMs: health.fast_timeout_ms,
      normalTimeoutMs: health.normal_timeout_ms,
      deepTimeoutMs: health.deep_timeout_ms,
      healthTimeoutMs: health.health_timeout_ms,
      healthCacheMs: health.health_cache_ms,
      localOnlyFallback: health.local_only_fallback,
      localOnlyActive: health.local_only_active,
      localOnlyUntil: health.local_only_until,
      localOnlyReason: health.local_only_reason,
      localOnlyRemainingMs: health.local_only_remaining_ms,
      numCtx: health.num_ctx,
      numPredict: health.num_predict,
      temperature: health.temperature,
      keepAlive: health.keep_alive,
      lastError: health.last_error,
      logFile: health.log_file,
      safeModeLogFile: health.safe_mode_log_file,
    },
    memory: { active: true, mode: 'relevant-only', premium: true },
    mode: health.mode || 'Aester Lite',
    local: health,
  };
}

function usageFor(input, output) {
  return {
    input: Math.ceil(String(input || '').length / 4),
    output: Math.ceil(String(output || '').length / 4),
    totalTokens: Math.ceil((String(input || '').length + String(output || '').length) / 4),
  };
}
