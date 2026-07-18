import { performance } from 'node:perf_hooks';

export const EXECUTIVE_INTENTS = Object.freeze({
  CHAT: 'chat',
  SIMPLE_QUERY: 'simple_query',
  MULTI_STEP_TASK: 'multi_step_task',
  DIRECT_TOOL_ACTION: 'direct_tool_action',
});

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function decision(intent, confidence, signals, started) {
  return {
    intent,
    confidence,
    signals,
    latency_ms: Number((performance.now() - started).toFixed(3)),
    classified_by: 'aester-executive-router-v1',
  };
}

export function classifyExecutiveIntent(message = '') {
  const started = performance.now();
  const text = fold(message);
  if (!text) return decision(EXECUTIVE_INTENTS.CHAT, 0.5, ['empty'], started);

  if (/^(hola|holi|buenas|hey|gracias|muchas gracias|ok|vale|dale|listo)(\b|[,.!])/i.test(text)
    || /\b(como estas|necesito hablar|me siento|estoy cansado|estoy triste|conversemos|cuentame algo)\b/.test(text)) {
    return decision(EXECUTIVE_INTENTS.CHAT, 0.96, ['social'], started);
  }

  const actionVerbs = text.match(/\b(abre|abrir|lista|listar|muestra|mostrar|crea|crear|guarda|guardar|mueve|mover|busca|buscar|envia|enviar|agenda|agendar|ejecuta|ejecutar|reproduce|reproducir|descarga|descargar|elimina|eliminar|borra|borrar|redacta|redactar|compara|comparar|resume|resumir)\b/g) || [];
  const connectors = text.match(/\b(y luego|despues|luego|tambien|finalmente|primero|segundo|por ultimo|ademas|y despues)\b/g) || [];
  const explicitPlan = /\b(planifica|planificar|paso a paso|varios pasos|flujo completo|investiga.+(?:compara|redacta|resume)|organiza.+(?:crea|agenda|prepara))\b/.test(text);
  if (explicitPlan || actionVerbs.length >= 2 || (actionVerbs.length >= 1 && connectors.length >= 1)) {
    return decision(EXECUTIVE_INTENTS.MULTI_STEP_TASK, 0.93, ['multiple-actions', ...connectors.slice(0, 2)], started);
  }

  if (actionVerbs.length === 1) {
    return decision(EXECUTIVE_INTENTS.DIRECT_TOOL_ACTION, 0.91, [`verb:${actionVerbs[0]}`], started);
  }

  if (/^(que|qué|cual|cuál|como|cómo|cuando|cuándo|donde|dónde|quien|quién|por que|por qué|explica|explicame|define|dime)\b/.test(text)
    || /[?]$/.test(String(message).trim())
    || /\b(informacion|datos|significa|capital de|temperatura|pronostico)\b/.test(text)) {
    return decision(EXECUTIVE_INTENTS.SIMPLE_QUERY, 0.9, ['information-request'], started);
  }

  return decision(EXECUTIVE_INTENTS.CHAT, 0.72, ['default-conversation'], started);
}
