import { applyPersonalityToDraftResponse, evaluateMemorySaveSuggestion, evaluateSafetyBeforeAction } from './cognitive-adapter.js';
import { buildPromptContext } from './prompt-context-builder.js';

export async function runCognitiveLoop(message = '', options = {}) {
  const context = await buildPromptContext({ message, userId: options.userId }, options);
  const safety = evaluateSafetyBeforeAction({ message }, context);
  const memory = evaluateMemorySaveSuggestion(message, context);
  const decision = decideNextStep(context, safety, memory);
  const draftResponse = draftResponseForDecision(context, decision);
  const suggestedResponse = applyPersonalityToDraftResponse(draftResponse, context);

  return {
    ok: true,
    context,
    decision,
    safety,
    memory,
    suggestedResponse,
    executedTools: [],
  };
}

function decideNextStep(context = {}, safety = {}, memory = {}) {
  if (safety.riskLevel === 'critical' || context.riskLevel === 'critical') {
    return {
      type: 'block',
      reason: safety.reason || 'critical_risk',
      shouldAskClarification: true,
    };
  }
  if (context.shouldAskClarification) {
    return {
      type: 'ask',
      reason: 'missing_required_details',
      shouldAskClarification: true,
    };
  }
  if (memory.shouldSuggestSave) {
    return {
      type: 'suggest_memory',
      reason: memory.reason,
      shouldAskClarification: false,
    };
  }
  return {
    type: 'respond',
    reason: 'safe_context_ready',
    shouldAskClarification: false,
  };
}

function draftResponseForDecision(context = {}, decision = {}) {
  if (context.detectedIntent === 'affection_question') {
    return 'affection';
  }
  if (decision.type === 'block') {
    return 'No voy a ejecutar eso sin confirmacion explicita. Puedo ayudarte a revisar el riesgo y proponer una alternativa segura.';
  }
  if (decision.type === 'ask' && context.detectedIntent === 'gmail_request') {
    return 'Puedo ayudarte con el correo, pero necesito destinatario, asunto, contenido y confirmacion explicita antes de cualquier envio.';
  }
  if (decision.type === 'ask' && context.detectedIntent === 'calendar_request') {
    return 'Puedo ayudarte con calendario, pero necesito fecha, hora y confirmacion antes de crear eventos.';
  }
  if (decision.type === 'suggest_memory') {
    return 'Esto parece algo estable que podria convertirse en memoria, pero en esta capa solo lo sugiero: no lo guardo automaticamente.';
  }
  if (context.detectedIntent === 'state_question') {
    return 'Tengo contexto de estados de proyecto y herramientas para resumir lo pendiente sin cargar toda la memoria.';
  }
  if (context.detectedIntent === 'greeting') {
    return 'Aqui estoy. Dime que movemos ahora.';
  }
  return 'Contexto cognitivo preparado de forma segura.';
}
