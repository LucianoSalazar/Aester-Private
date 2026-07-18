function fold(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function decision(routeSelected, confidence, routeReason, extra = {}) {
  return {
    route_selected: routeSelected,
    route_confidence: confidence,
    route_reason: routeReason,
    category: routeSelected,
    model_policy: ['conversation', 'clarification'].includes(routeSelected) ? 'SMART' : 'DETERMINISTIC',
    memory_intent: null,
    conversation_intent: null,
    tool_candidate: null,
    journalism_template_candidate: false,
    web_search_candidate: false,
    ...extra,
  };
}

function explicitMemoryIntent(text) {
  if (/^(?:aester[,.: ]+)?(?:recuerda|memoriza|guarda(?:\s+de\s+forma\s+persistente)?|actualiza|cambia|reemplaza|corrige|olvida|borra\s+de\s+tu\s+memoria|elimina\s+de\s+tu\s+memoria|deja\s+de\s+recordar)\b/.test(text)) {
    if (/\b(olvida|borra|elimina|deja de recordar)\b/.test(text)) return 'forget';
    if (/\b(actualiza|cambia|reemplaza|corrige)\b/.test(text)) return 'update';
    return 'write';
  }
  if (/\b(que recuerdas de|que recuerdo guardaste|que tienes guardado sobre|cual era mi|quien era mi|cuando vencia|cuando vence)\b/.test(text)) return 'read';
  if (/\b(mi proyecto|mi reportaje)\b/.test(text) && /\b(cual|como se llama|quien|cuando|donde|que medio|fuente|fecha limite|vence)\b/.test(text)) return 'read';
  if (/\b(fuente principal|fecha limite|cuando vence|medio (?:elegi|elegimos)|donde (?:publique|publicare))\b/.test(text)
    && /\b(proyecto|reportaje|nota)\b/.test(text)) return 'read';
  if (/\b(para cuando|cuando (?:debo|tengo que) entregar|plazo|contacto|informante|con quien (?:hablo|debo hablar)|plataforma|canal|donde sale|que datos tienes)\b/.test(text)
    && /\b(proyecto|reportaje|informe|cronica|dossier|guion|nota|lo de(?:l| la)?|la del)\b/.test(text)) return 'read';
  return null;
}

function explicitSystemIntent(text) {
  if (/\b(que (?:hace|es)|explica|explicame|como se relaciona)\b/.test(text)) return null;
  if (/^(?:aester[,.: ]+)?orion\b.*\b(revisa|diagnostica|ejecuta|consulta|muestra|recupera|estado|informe|reporte)\b/.test(text)) return 'orion';
  if (/\b(revisa|diagnostica|ejecuta|consulta|muestra|recupera)\b.*\borion\b/.test(text)) return 'orion';
  return null;
}

function operationalCandidate(text) {
  const actionVerb = /\b(abre|abrir|crea|crear|agenda|agendar|programa|envia|enviar|manda|mandar|redacta|prepara|dime|muestra|muestrame|revisa|consulta|guarda en|busca en drive|reproduce|pon|inicia|deten|pausa|reanuda|registra|elimina|borra|mueve|comparte)\b/.test(text);
  const registeredTarget = /\b(gmail|correo|calendar|calendario|agenda|drive|google docs|docs|documento de google|documentos de google|spotify|youtube|clima|temperatura|pronostico|finance|finanzas|pomodoro|temporizador|carpeta|archivo)\b/.test(text);
  const forecastQuestion = /\bcomo estara (?:hoy|manana|pasado manana)(?:\s+el tiempo)?(?:\s+en\b|\b)/.test(text);
  const operationalQuestion = forecastQuestion || /\b(que tengo (?:hoy|manana)|como esta el clima|que temperatura|va a llover|pronostico|cuanto he gastado|muestrame mis gastos)\b/.test(text);
  if (!(operationalQuestion || (actionVerb && registeredTarget))) return null;
  if (forecastQuestion || /\b(clima|temperatura|pronostico|va a llover|como esta el tiempo)\b/.test(text)) return 'weather_request';
  if (/\b(gmail|correo)\b/.test(text)) return 'gmail';
  if (/\b(calendar|calendario|agenda)\b/.test(text)) return 'calendar';
  if (/\b(drive|google docs|docs|documento de google|documentos de google)\b/.test(text)) return 'google_workspace';
  if (/\b(spotify|youtube)\b/.test(text)) return 'media';
  if (/\b(finance|finanzas|gasto)\b/.test(text)) return 'finance';
  return 'registered_action';
}

function explicitWebIntent(text) {
  if (/\b(busca|buscar|investiga|consulta|verifica)\b.*\b(internet|web|online|fuentes externas|noticias actuales)\b/.test(text)) return true;
  if (/\b(busca|buscar|investiga|consulta|verifica)\b.*\b(noticias|precio|cotizacion|informacion)\b.*\b(hoy|actual|actuales|reciente|recientes|ultima|ultimas)\b/.test(text)) return true;
  return /\b(ultimas noticias|noticias de hoy|precio actual|cotizacion actual|informacion actualizada en internet)\b/.test(text);
}

function explicitJournalismIntent(text) {
  const explicitArtifact = /\b(pauta periodistica|propuesta de reportaje|estructura (?:de|para) (?:una )?(?:nota|noticia|reportaje)|titulares?(?: posibles)?|enfoque periodistico|planificacion editorial|borrador periodistico|preguntas para (?:una )?entrevista)\b/.test(text);
  const creationVerb = /\b(hazme|haz|crea|crear|redacta|redactar|escribe|escribir|prepara|preparar|genera|generar|arma|armar|dame|propone|propon)\b/.test(text);
  const journalismObject = /\b(noticia|reportaje|cronica|nota periodistica|articulo periodistico)\b/.test(text);
  return explicitArtifact || (creationVerb && journalismObject);
}

function conversationKind(text) {
  if (/\b(que deberia|que me recomiendas|aconsejame|consejo|opinas|ayudame a decidir)\b/.test(text)) return 'advice';
  if (/\b(planifica|organiza|ordena|prioriza|dependencias|pasos)\b/.test(text)) return 'planning';
  if (/\b(exactamente|menos de|como maximo|al menos|incompatib|contradic)\b/.test(text)) return 'reasoning';
  if (/\b(me siento|estoy frustrad|estoy triste|estoy cansad|no me sale|nada me esta saliendo)\b/.test(text)) return 'emotional_support';
  if (/\b(explica|explicame|por que|como funciona|quien eres|que eres)\b/.test(text)) return 'explanation';
  return 'conversation';
}

export function classifyCognitiveRoute(message = '') {
  const normalized = fold(message);
  if (!normalized) return decision('clarification', 0.99, 'empty_input', { conversation_intent: 'clarification' });

  const systemIntent = explicitSystemIntent(normalized);
  if (systemIntent) return decision('system', 0.98, 'explicit_system_command', { tool_candidate: systemIntent });

  const memoryIntent = explicitMemoryIntent(normalized);
  if (memoryIntent) return decision('memory', 0.99, `explicit_memory_${memoryIntent}`, { memory_intent: memoryIntent });

  const toolCandidate = operationalCandidate(normalized);
  if (toolCandidate) return decision('tool', 0.94, 'registered_operational_intent_with_action_evidence', { tool_candidate: toolCandidate });

  if (explicitWebIntent(normalized)) return decision('web', 0.94, 'explicit_or_time_sensitive_external_query', { web_search_candidate: true });

  if (explicitJournalismIntent(normalized)) {
    return decision('journalism', 0.96, 'explicit_journalism_artifact_request', {
      journalism_template_candidate: true,
      tool_candidate: 'journalism_brief',
    });
  }

  const kind = conversationKind(normalized);
  return decision('conversation', kind === 'conversation' ? 0.82 : 0.95, `conversational_${kind}`, {
    conversation_intent: kind,
    model_policy: /\b(responde solo con|di listo|abre|cierra)\b/.test(normalized) ? 'FAST' : 'SMART',
  });
}

export function normalizeCognitiveText(value = '') {
  return fold(value);
}
