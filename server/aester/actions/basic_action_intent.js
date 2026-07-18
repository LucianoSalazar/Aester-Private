function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function intent(action, confidence = 0.98, params = {}) {
  return {
    action,
    confidence,
    payload: { action, ...params },
  };
}

export function detectBasicActionIntent(message = '') {
  const text = fold(message);
  if (!text || text.length > 300) return null;

  if (/\b(abre|abrir|muestra|mostrar)\b.*\b(interfaz|panel|dashboard)\b.*\baester\b/.test(text)
    || /\b(abre|abrir|muestra|mostrar)\b.*\baester\b.*\b(interfaz|panel|dashboard)\b/.test(text)) {
    return intent('open_aester_interface');
  }
  if (/\b(abre|abrir|inicia|iniciar)\b.*\b(chrome|google chrome|navegador)\b/.test(text)) {
    return intent('open_chrome');
  }
  if (/\b(abre|abrir|entra|entrar)\b.*\b(gmail|correo de google)\b/.test(text)) {
    return intent('open_gmail');
  }
  if (/\b(abre|abrir|entra|entrar)\b.*\b(google calendar|calendar|calendario)\b/.test(text)) {
    return intent('open_calendar');
  }
  if (/\b(sube|subir|aumenta|aumentar)\b.*\bvolumen\b/.test(text)) {
    return intent('adjust_volume', 0.99, { direction: 'up', steps: 2 });
  }
  if (/\b(baja|bajar|reduce|reducir)\b.*\bvolumen\b/.test(text)) {
    return intent('adjust_volume', 0.99, { direction: 'down', steps: 2 });
  }
  if (/\b(silencia|silenciar|mutea|mutear)\b.*\b(volumen|audio|sonido)\b/.test(text)) {
    return intent('adjust_volume', 0.99, { direction: 'mute', steps: 1 });
  }
  if (/\b(que hora es|dime la hora|hora actual)\b/.test(text)) {
    return intent('get_local_time');
  }
  if (/\b(estado|salud|funciona|funcionando|disponible)\b.*\bn8n\b/.test(text)
    || /\bn8n\b.*\b(estado|salud|funciona|funcionando|disponible)\b/.test(text)) {
    return intent('get_n8n_status');
  }
  return null;
}
