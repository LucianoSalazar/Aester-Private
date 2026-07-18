const PUBLIC_MESSAGES = Object.freeze({
  LLM_TIMEOUT: 'El motor local tardó demasiado en responder. Puedo intentarlo nuevamente.',
  LLM_UNAVAILABLE: 'El motor local no está disponible en este momento. Puedo seguir con funciones deterministas mientras se recupera.',
  MEMORY_READ_FAILED: 'No pude consultar mi memoria en este momento. Prefiero no inventar la respuesta.',
  MEMORY_WRITE_FAILED: 'No pude guardar ese recuerdo. No voy a decirte que quedó guardado porque la operación falló.',
  MEMORY_DELETE_FAILED: 'No pude eliminar completamente ese recuerdo. La operación quedó pendiente.',
  ROUTING_FAILED: 'No pude determinar con seguridad qué necesitas. ¿Quieres que lo conversemos o que ejecute una acción?',
  TOOL_FAILED: 'No pude completar la acción. El servicio devolvió un error.',
  N8N_FAILED: 'No pude completar la acción porque n8n devolvió un error.',
  WEB_SEARCH_FAILED: 'No pude completar la búsqueda web en este momento.',
  INVALID_PARAMETERS: 'Me falta información concreta para ejecutar esa acción.',
  INTERNAL_ERROR: 'Ocurrió un error interno y no pude completar la solicitud.',
});

export function normalizeCognitiveError(errorType = '', context = {}) {
  const value = String(errorType || '').trim().toLowerCase();
  if (/timeout|timed_out|first_token/.test(value)) return 'LLM_TIMEOUT';
  if (/ollama_offline|ollama_unavailable|model_not_installed|connection|local_only/.test(value)) {
    return context.timeoutConfirmed || value.includes('local_only') ? 'LLM_TIMEOUT' : 'LLM_UNAVAILABLE';
  }
  if (/memory.*read/.test(value)) return 'MEMORY_READ_FAILED';
  if (/memory.*write|memory.*save/.test(value)) return 'MEMORY_WRITE_FAILED';
  if (/memory.*delete|memory.*forget|memory.*purge/.test(value)) return 'MEMORY_DELETE_FAILED';
  if (/routing|route_failed/.test(value)) return 'ROUTING_FAILED';
  if (/invalid.*param|missing.*param/.test(value)) return 'INVALID_PARAMETERS';
  if (/n8n/.test(value)) return 'N8N_FAILED';
  if (/web.*search/.test(value)) return 'WEB_SEARCH_FAILED';
  if (/tool|action_failed/.test(value)) return 'TOOL_FAILED';
  return value ? 'INTERNAL_ERROR' : '';
}

export function publicCognitiveErrorMessage(errorType = '', context = {}) {
  const code = PUBLIC_MESSAGES[errorType] ? errorType : normalizeCognitiveError(errorType, context);
  return PUBLIC_MESSAGES[code] || PUBLIC_MESSAGES.INTERNAL_ERROR;
}

export function cognitiveErrorMessages() {
  return { ...PUBLIC_MESSAGES };
}
