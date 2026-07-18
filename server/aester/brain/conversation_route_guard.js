function fold(text = '') {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeConversationRoute(message = '', route = {}) {
  const text = fold(message);
  const planningWithJournalismNoun = route.kind === 'journalism_brief'
    && /\b(debo|tengo que|necesito|manana|hoy)\b/.test(text)
    && /\b(priorizar|organizar|alcanzar|estudiar|tiempo|tambien)\b/.test(text)
    && !/\b(redacta|escribe|crea|prepara|genera|hazme|dame)\b/.test(text);
  const conversationalTimeReference = route.kind === 'n8n_action'
    && route?.data?.action === 'weather_request'
    && /\b(cuanto tiempo|lo segundo|lo primero|le darias|dedicarias|priorizar)\b/.test(text)
    && !/\b(clima|temperatura|pronostico|hace|santiago|ciudad)\b/.test(text);

  if (!planningWithJournalismNoun && !conversationalTimeReference) return route;
  return {
    kind: 'chat',
    payload: String(message || '').trim(),
    confidence: 0.96,
    data: { mode: 'smart' },
    premium: {
      ...(route.premium || {}),
      original_kind: route.kind,
      guarded_as_conversation: true,
    },
  };
}
