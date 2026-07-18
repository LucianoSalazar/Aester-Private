import { routeMessage } from './router.js';

function fold(text = '') {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanSearchQuery(message = '', service = '') {
  const servicePattern = service ? new RegExp(`\\b${service}\\b`, 'ig') : null;
  let text = String(message || '').replace(/[.!?]+$/g, '').trim();
  const search = text.match(/\b(?:busca|buscar|buscame)\s+(.+)$/i);
  if (search?.[1]) text = search[1].trim();
  if (servicePattern) text = text.replace(servicePattern, ' ').replace(/\s+/g, ' ').trim();
  return text.replace(/^y\s+/i, '').trim();
}

function folderParameters(message = '', route = {}) {
  const match = String(message).match(/carpeta\s+(?:llamada\s+)?(.+?)\s+dentro\s+de\s+(.+?)[.!?]*$/i);
  if (match) return { name: match[1].trim(), parent: match[2].trim() };
  return {
    name: String(route?.data?.name || '').trim(),
    parent: String(route?.data?.location || '').trim(),
  };
}

function weatherLocation(message = '', route = {}) {
  const fromRoute = String(route?.data?.payload?.location || '').split(',')[0].trim();
  if (fromRoute) return fromRoute;
  return String(message).match(/\ben\s+([\p{L} .'-]+?)[?!.]*$/iu)?.[1]?.trim() || '';
}

function decision(intent, action = null, parameters = {}, requiresConfirmation = false) {
  return {
    intent,
    action,
    parameters,
    requires_confirmation: Boolean(requiresConfirmation),
  };
}

export function buildFastDecision(message = '', suppliedRoute = null) {
  const route = suppliedRoute || routeMessage(message);
  const text = fold(message);

  if (/\b(mueve|mover|traslada|trasladar)\b/.test(text) && /\barchivo\b/.test(text)) {
    return decision('clarify', null, {}, true);
  }
  if (/^pon\s+algo\b/.test(text) && !/\b(spotify|youtube|lista|playlist|cancion|musica)\b/.test(text)) {
    return decision('clarify');
  }
  if (/\b(estoy|me siento|necesito hablar|ando)\b/.test(text) && /\b(cansad|triste|agotad|perdid|hablar)\b/.test(text)) {
    return decision('conversation');
  }
  if (/clasifica\s+como\s+conversacion/.test(text)) {
    return decision('conversation');
  }

  if (route.kind === 'open_youtube') {
    const searching = /\b(busca|buscar|buscame|pon|reproduce)\b/.test(text);
    return decision('tool', searching ? 'youtube.search' : 'youtube.open', searching ? { query: cleanSearchQuery(message, 'youtube') } : {});
  }
  if (route.kind === 'open_spotify') {
    const searching = /\b(busca|buscar|buscame|pon|reproduce)\b/.test(text);
    return decision('tool', searching ? 'spotify.search' : 'spotify.open', searching ? { query: cleanSearchQuery(message, 'spotify') } : {});
  }
  if (route.kind === 'create_folder') {
    return decision('tool', 'create_folder', folderParameters(message, route));
  }
  if (route.kind === 'n8n_action' && route?.data?.action === 'weather_request') {
    return decision('tool', 'get_weather', { location: weatherLocation(message, route) });
  }
  if (route.kind !== 'chat') {
    return decision('tool', route.kind, route.data || {});
  }
  return decision('conversation');
}

export function serializeFastDecision(message = '', route = null) {
  return JSON.stringify(buildFastDecision(message, route));
}
