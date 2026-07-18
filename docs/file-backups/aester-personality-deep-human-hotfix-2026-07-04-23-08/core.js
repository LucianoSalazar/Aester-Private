import { buildPromptContext, addConversationTurn, maybeCaptureMemory, searchMemory, loadMemory, rememberDecision, rememberPreference } from './memory.js';
import { buildSystemPrompt, buildUltraFastSystemPrompt, sanitizeAesterResponse } from './persona.js';
import { generateWithFallback, ollamaHealth } from './ollama.js';
import { routeMessage } from './brain/router.js';
import { recordBrainResult, selectBrain } from './brain/multi_brain.js';
import { runTool } from './tools.js';
import { detectSafeActionIntent } from './actions/chat_action_intent.js';
import { executeAction } from './actions/action_router.js';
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

async function buildUltraFastMemoryContext(maxChars = 360) {
  try {
    const profile = await loadMemory('profile');
    const preferences = await loadMemory('preferences');
    const lines = [
      `- Usuario: ${profile?.name || 'Luciano'}. Tono: ${profile?.tone_preference || preferences?.response_style || 'cercano y directo'}.`,
      preferences?.avoid?.length ? `- Evitar: ${preferences.avoid.slice(0, 3).join(', ')}.` : '',
    ].filter(Boolean);
    const context = lines.join('\n');
    return context.length > maxChars ? context.slice(0, maxChars).trim() : context;
  } catch {
    return '';
  }
}

function fallbackForOllamaError(errorType = '') {
  if (errorType === 'model_not_installed') {
    return 'No encontre un modelo rapido instalado. Recomendado: ollama pull qwen2.5:1.5b. Mientras tanto puedo intentar con el fallback disponible.';
  }
  if (errorType === 'ollama_offline') {
    return 'Ollama no esta activo. Abre Ollama o ejecuta `ollama serve`, y luego vuelve a intentar.';
  }
  if (errorType === 'ollama_local_only') {
    return 'El motor local esta lento. Puedo seguir en modo rapido mientras lo revisamos.';
  }
  if (errorType === 'generation_busy' || errorType === 'busy') {
    return 'Estoy terminando una respuesta anterior. Puedo seguir en modo rapido.';
  }
  return 'El motor local esta lento. Puedo seguir en modo rapido mientras lo revisamos.';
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
    .replace(/^(hola|holi|buenas|qué gusto verte por aquí|que gusto verte por aqui|me alegra volver a hablar contigo)[,!. ]+\s*(lucho|luciano|rey|mi rey|querido|compa|amigo|bro|genio)?[,!. ]*/i, '')
    .replace(/^(hola|holi|buenas)\s+(lucho|luciano|rey|mi rey|querido|compa|amigo|bro|genio)[,!. ]*/i, '')
    .trim();
  return clean || text;
}

function finalizeChatText(text = '', message = '', intent = {}) {
  let clean = applyContinuityGuard(sanitizeAesterResponse(text), message, intent);
  const deepFallback = answerDeepIdentityQuestion(message);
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
    return nextToneVariant('emotional_general', [
      'Te entiendo, compa. Respira un poquito y lo bajamos a tierra juntos: primero vemos qué está pasando, después elegimos el siguiente paso más chico.',
      'Ya, querido, estoy contigo. No hace falta resolver todo de golpe; ordenamos una pieza, después la siguiente.',
      'Tranqui, mi rey. Lo vemos con calma y sin castigarte por sentirte así.',
    ]);
  }
  if (intent.kind === 'technical_programming' && (/\b(no se programacion|no se programar|desde cero|explicame esto|explicame)\b/.test(text) || /programaci|explic/.test(text)) && text.length < 180) {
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

export async function handleAesterChat(message, options = {}) {
  const chatStarted = Date.now();
  const perf = performanceConfig();
  void ensureMemoryStore().catch((err) => console.warn('[AESTER_MEMORY] store init failed:', err.message));

  let conversationIntent = { kind: 'unknown', confidence: 0, data: {} };
  try {
    conversationIntent = classifyConversationIntent(message);
  } catch (err) {
    console.warn('[AESTER_ROUTER] conversation intent failed:', err.message);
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

  const financeIntentLikely = isFinanceIntentLikely(message);
  const googleWorkspaceIntentLikely = isGoogleWorkspaceIntentLikely(message);
  const webSearchIntentLikely = !financeIntentLikely && !googleWorkspaceIntentLikely && shouldUseWebSearch(message, conversationIntent);
  const bypassUltraFast = financeIntentLikely || googleWorkspaceIntentLikely || shouldBypassUltraFast(conversationIntent) || isNaturalMemoryOrIdentityQuestion(message) || webSearchIntentLikely;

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
      userId: options.userId || process.env.AESTER_DEFAULT_USER_ID || 'luciano',
    });
  } catch (err) {
    console.warn('[AESTER_COGNITION] disabled for this turn:', err.message);
    cognitiveBrainContext = { enabled: false, error: err.message, contextBlock: '' };
  }

  if (cognitiveBrainContext?.directResponse && !financeIntentLikely && !googleWorkspaceIntentLikely && !webSearchIntentLikely) {
    const text = cognitiveBrainContext.directResponse;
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

  const safeActionIntent = detectSafeActionIntent(message);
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
      source: 'chat',
      intent: 'safe_action',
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

  let route = routeMessage(message);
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
    || webSearchIntentLikely
    || ['finance_personal', 'google_workspace', 'web_search', 'search_web'].includes(route.kind);
  const memoryCommandResult = skipMemoryCommandForToolIntent
    ? { ok: true, handled: false, skippedForToolIntent: true }
    : await handleMemoryCommand(message, { intent: conversationIntent.kind }).catch((err) => ({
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

  if (route.kind === 'finance_personal' || route.kind === 'google_workspace') {
    const toolResult = await runTool(route);
    if (toolResult) {
      const text = toolResult.message || 'Listo.';
      await addConversationTurn(message, text, { intent: route.kind, tools: [route.kind], fallback_used: !toolResult.ok });
      return { ok: true, text, route, toolResult, model: 'aester-tools', provider: 'LOCAL', usage: usageFor(message, text) };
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
      ? finalizeChatText(result.text, message, conversationIntent)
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
    return { ok: true, text, route, toolResult, model: 'aester-tools', provider: 'LOCAL', usage: usageFor(message, text) };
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
    ? await buildUltraFastMemoryContext(perf.ultraFastContextChars)
    : await buildPromptContext(message, perf.promptContextChars);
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
    ? buildUltraFastSystemPrompt(combinedCognitiveMemoryContext)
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
      });
    } catch (err) {
      console.warn('[AESTER_PROMPT_BUILDER] fallback:', err.message);
      system = buildSystemPrompt(combinedCognitiveMemoryContext, mode, Boolean(options.voiceMode));
    }
  }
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
  });
  await recordBrainResult(brainSelection, result, Date.now() - chatStarted);

  const text = result.ok
    ? finalizeChatText(result.text, message, conversationIntent)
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
  void writeMemoryAfterResponse(message, text, { route, conversationIntent }).catch((err) => {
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
