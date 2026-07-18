import { randomUUID } from 'crypto';

export const PREMIUM_ACTIONS = [
  'semantic_scholar_search',
  'create_word_document',
  'extract_document_text',
  'journalism_brief',
  'finance_personal',
  'creative_brief',
  'premium_memory_search',
];

function canonicalAction(definition) {
  return Object.freeze({
    canonical_name: definition.action,
    category: 'integration',
    parameters: {},
    required_parameters: [],
    handler: '',
    workflow: '',
    execution: definition.provider === 'n8n' ? 'n8n' : 'local',
    credential: 'none',
    risk: 'low',
    requires_confirmation: false,
    supports_dry_run: false,
    status: 'functional',
    last_test: '2026-07-15',
    error: '',
    real_capability: '',
    fallback: 'none',
    ...definition,
    aliases: Object.freeze([...(definition.aliases || [])]),
    required_parameters: Object.freeze([...(definition.required_parameters || [])]),
    parameters: Object.freeze({ ...(definition.parameters || {}) }),
  });
}

const ACTION_DEFINITIONS = {
  weather_request: {
    action: 'weather_request',
    provider: 'n8n',
    route: 'weather',
    aliases: ['clima', 'tiempo', 'temperatura', 'lluvia', 'pronostico'],
    category: 'weather',
    parameters: { location: 'string', weather_mode: 'status|current|forecast', forecast_days: '1..7', target_day: '0..6' },
    required_parameters: ['location'],
    handler: 'n8n:Aester Main Orchestrator/Action API - Weather API',
    workflow: 'AesterMainOrchestrator_344674767d',
    execution: 'n8n',
    credential: 'none',
    risk: 'read_only_external_provider',
    requires_confirmation: false,
    supports_dry_run: false,
    status: 'functional',
    last_test: '2026-07-15 live Open-Meteo',
    error: '',
    real_capability: 'Geocodificacion, clima actual y pronostico diario real mediante Open-Meteo.',
    fallback: 'none',
  },
  google_docs_create: {
    action: 'google_docs_create',
    provider: 'n8n',
    route: 'google_docs',
    aliases: ['google docs', 'documento de google', 'nota en docs', 'guarda en docs'],
    requires_confirmation: true,
    fallback: 'offer_local_after_failure',
  },
  google_docs_trash: {
    action: 'google_docs_trash',
    provider: 'n8n',
    route: 'google_docs',
    aliases: ['mueve documento temporal a papelera', 'papelera de google docs'],
    requires_confirmation: true,
    fallback: 'none',
  },
  gmail_draft: {
    action: 'gmail_draft',
    provider: 'n8n',
    route: 'gmail',
    aliases: ['borrador de correo', 'borrador de email', 'borrador en gmail'],
    category: 'gmail',
    parameters: { to: 'email', subject: 'string', message: 'string' },
    required_parameters: ['to', 'subject', 'message'],
    handler: 'n8n:Google Workspace Cloud Bridge/gmail_create_draft',
    workflow: 'AesterMainOrchestrator_344674767d',
    execution: 'n8n',
    credential: 'google_oauth2',
    risk: 'external_write_draft_only',
    requires_confirmation: true,
    supports_dry_run: false,
    status: 'functional',
    last_test: '2026-07-15 live Gmail draft',
    error: '',
    real_capability: 'Crea un borrador verificable en Gmail; no envia correo.',
    fallback: 'none',
  },
  gmail_list: {
    action: 'gmail_list',
    provider: 'n8n',
    route: 'gmail',
    aliases: ['revisa mi correo', 'muestra mis correos', 'lista gmail', 'bandeja de entrada'],
    category: 'gmail',
    parameters: { query: 'gmail query', limit: 'integer' },
    required_parameters: [],
    handler: 'n8n:Google Workspace Cloud Bridge/gmail_list',
    workflow: 'AesterMainOrchestrator_344674767d',
    execution: 'n8n',
    credential: 'google_oauth2',
    risk: 'read_only_private_data',
    requires_confirmation: false,
    supports_dry_run: false,
    status: 'functional',
    last_test: '2026-07-15 integration regression',
    error: '',
    real_capability: 'Lista mensajes reales de Gmail segun consulta y limite.',
    fallback: 'none',
  },
  google_calendar_create: {
    action: 'google_calendar_create',
    provider: 'n8n',
    route: 'google_calendar',
    aliases: ['evento', 'reunion', 'google calendar', 'calendario', 'agenda'],
    requires_confirmation: true,
    fallback: 'none',
  },
  google_calendar_list: {
    action: 'google_calendar_list',
    provider: 'n8n',
    route: 'google_calendar',
    aliases: ['muestrame el calendario', 'revisa mi agenda', 'que tengo en calendar'],
    requires_confirmation: false,
    fallback: 'none',
  },
  google_calendar_delete: {
    action: 'google_calendar_delete',
    provider: 'n8n',
    route: 'google_calendar',
    aliases: ['elimina evento temporal', 'borra evento de calendar'],
    requires_confirmation: true,
    fallback: 'none',
  },
  google_drive_list: {
    action: 'google_drive_list',
    provider: 'n8n',
    route: 'google_drive',
    aliases: ['muestra mis archivos de drive', 'lista google drive', 'revisa mi drive'],
    requires_confirmation: false,
    fallback: 'none',
  },
  google_drive_create_temp: {
    action: 'google_drive_create_temp',
    provider: 'n8n',
    route: 'google_drive',
    aliases: ['crea archivo temporal en drive'],
    requires_confirmation: true,
    fallback: 'none',
  },
  google_drive_trash: {
    action: 'google_drive_trash',
    provider: 'n8n',
    route: 'google_drive',
    aliases: ['mueve archivo temporal a papelera', 'papelera de google drive'],
    requires_confirmation: true,
    fallback: 'none',
  },
  'spotify.status': {
    action: 'spotify.status',
    provider: 'local',
    route: 'spotify',
    aliases: ['estado de spotify', 'spotify status'],
    category: 'spotify',
    parameters: { requested_operation: 'optional string' },
    required_parameters: [],
    handler: 'local:spotifyStatus',
    workflow: '',
    execution: 'local',
    credential: 'none for status; OAuth required for playback state',
    risk: 'read_only_local_status',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'partial',
    last_test: '2026-07-15',
    error: 'Playback/account control is unavailable without Spotify OAuth and an active device.',
    real_capability: 'Detecta proceso/aplicacion local y declara con precision que no controla reproduccion.',
    fallback: 'none',
  },
  'spotify.open': {
    action: 'spotify.open',
    provider: 'local',
    route: 'spotify',
    aliases: ['abre spotify', 'pon spotify', 'open_spotify_search'],
    category: 'spotify',
    parameters: {},
    required_parameters: [],
    handler: 'local:openSpotify',
    workflow: '',
    execution: 'local',
    credential: 'none',
    risk: 'open_external_app_or_url',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'functional',
    last_test: '2026-07-15',
    error: '',
    real_capability: 'Abre la aplicacion mediante URI spotify: y usa Spotify Web como fallback.',
    fallback: 'spotify_web',
  },
  'spotify.search': {
    action: 'spotify.search',
    provider: 'local',
    route: 'spotify',
    aliases: ['busca una cancion', 'busca un artista', 'play_spotify_search_safe'],
    category: 'spotify',
    parameters: { query: 'string', requested_operation: 'search|play' },
    required_parameters: ['query'],
    handler: 'local:searchSpotify',
    workflow: '',
    execution: 'local',
    credential: 'none for URL search; OAuth required for playback',
    risk: 'open_external_app_or_url',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'partial',
    last_test: '2026-07-15',
    error: 'Search is real; autoplay and playback controls are not configured.',
    real_capability: 'Abre una busqueda real; nunca afirma reproduccion sin OAuth/dispositivo.',
    fallback: 'spotify_web',
  },
  'youtube.status': {
    action: 'youtube.status',
    provider: 'local',
    route: 'youtube',
    aliases: ['estado de youtube', 'youtube status'],
    category: 'youtube',
    parameters: {},
    required_parameters: [],
    handler: 'local:youtubeStatus',
    workflow: '',
    execution: 'local',
    credential: 'none for URL mode; API key/OAuth absent',
    risk: 'read_only_provider_status',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'functional_basic',
    last_test: '2026-07-15',
    error: '',
    real_capability: 'Comprueba acceso basico al proveedor y declara modo URL sin API ni OAuth.',
    fallback: 'none',
  },
  'youtube.open': {
    action: 'youtube.open',
    provider: 'local',
    route: 'youtube',
    aliases: ['abre youtube', 'pon youtube', 'open_youtube_search'],
    category: 'youtube',
    parameters: {},
    required_parameters: [],
    handler: 'local:openYouTube',
    workflow: '',
    execution: 'local',
    credential: 'none',
    risk: 'open_external_url',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'functional_basic',
    last_test: '2026-07-15',
    error: '',
    real_capability: 'Abre YouTube en el navegador predeterminado.',
    fallback: 'none',
  },
  'youtube.search': {
    action: 'youtube.search',
    provider: 'local',
    route: 'youtube',
    aliases: ['busca un video', 'muestrame videos', 'play_youtube_search_safe'],
    category: 'youtube',
    parameters: { query: 'string' },
    required_parameters: ['query'],
    handler: 'local:searchYouTube',
    workflow: '',
    execution: 'local',
    credential: 'none',
    risk: 'open_external_url',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'functional_basic',
    last_test: '2026-07-15',
    error: '',
    real_capability: 'Abre una URL de busqueda real y conserva contexto temporal por sesion.',
    fallback: 'none',
  },
  'youtube.open_result': {
    action: 'youtube.open_result',
    provider: 'local',
    route: 'youtube',
    aliases: ['abre el primer resultado'],
    category: 'youtube',
    parameters: { index: 'positive integer' },
    required_parameters: [],
    handler: 'local:openYouTubeResult',
    workflow: '',
    execution: 'local',
    credential: 'none in URL mode',
    risk: 'open_external_url_from_current_context',
    requires_confirmation: false,
    supports_dry_run: true,
    status: 'functional_basic',
    last_test: '2026-07-15',
    error: 'Requires a current YouTube search context and provider response.',
    real_capability: 'Resuelve y abre un resultado real solo desde la busqueda vigente de la misma sesion.',
    fallback: 'none',
  },
};

export const ACTION_REGISTRY = Object.freeze(Object.fromEntries(
  Object.entries(ACTION_DEFINITIONS).map(([key, definition]) => [key, canonicalAction(definition)]),
));

export const INTEGRATION_ACTIONS = Object.freeze(Object.fromEntries(
  Object.entries(ACTION_REGISTRY).filter(([, definition]) => definition.execution === 'n8n'),
));

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function clean(value = '', max = 1000) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function extractLocation(original = '') {
  const withoutDirective = String(original).replace(/\b(usando|usa|via|con)\s+n8n\b/gi, ' ').trim();
  const match = withoutDirective.match(/\b(?:en|de|para)\s+([\p{L}][\p{L}\s,-]{1,80}?)(?:[?.!]|$)/iu);
  if (match?.[1]) {
    const candidate = clean(match[1].replace(/\b(actual|ahora|hoy|manana)\b/gi, ' '), 100);
    if (candidate && !/^(?:uno|dos|tres|cuatro|cinco|seis|siete|\d+)\s+dias?$/i.test(fold(candidate))) return candidate;
  }
  if (/\bchile\b/i.test(withoutDirective)) return 'Chile';
  return 'Santiago, Chile';
}

function weatherParameters(original = '') {
  const lowered = fold(original);
  const wordDays = { uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7 };
  const daysMatch = lowered.match(/\b(uno|un|dos|tres|cuatro|cinco|seis|siete|[1-7])\s+dias?\b/);
  const requestedDays = daysMatch ? (wordDays[daysMatch[1]] || Number(daysMatch[1])) : 0;
  const tomorrow = /\bmanana\b/.test(lowered);
  const forecast = tomorrow || requestedDays > 0 || /\b(pronostico|llover|lluvia|estara)\b/.test(lowered);
  const status = /\b(?:estado|status)\b/.test(lowered) && /\b(?:proveedor|integracion|servicio)\b/.test(lowered);
  return {
    location: extractLocation(original),
    language: 'es',
    units: 'metric',
    forecast_days: Math.min(7, Math.max(1, requestedDays || (tomorrow ? 2 : forecast ? 3 : 1))),
    weather_mode: status ? 'status' : forecast ? 'forecast' : 'current',
    target_day: tomorrow ? 1 : 0,
  };
}

function extractDocTitle(original = '') {
  const patterns = [
    /\b(?:llamado|llamada|titulado|titulada|nombre)\s+["']?(.+?)["']?(?:\s+y\s+escribe|\s+que\s+escriba|\s+con\s+(?:texto|contenido)|[.:]|$)/i,
    /\bgoogle\s+docs?\s+["']?(.+?)["']?(?:\s+y\s+escribe|[.:]|$)/i,
  ];
  for (const pattern of patterns) {
    const match = String(original).match(pattern);
    if (match?.[1]?.trim()) return clean(match[1], 120);
  }
  return 'Documento Aester';
}

function extractContent(original = '') {
  const patterns = [
    /\b(?:escribe|escriba|contenido|texto|cuerpo|mensaje)\s*:?\s*([\s\S]+)$/i,
    /\bque\s+diga\s*:?\s*([\s\S]+)$/i,
  ];
  for (const pattern of patterns) {
    const match = String(original).match(pattern);
    if (match?.[1]?.trim()) return clean(match[1], 6000);
  }
  return '';
}

function extractEmail(original = '') {
  return String(original).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
}

function extractSubject(original = '') {
  const match = String(original).match(/\basunto\s+["']?(.+?)["']?(?:,|\s+(?:y|pero|con)\b|[.:]|$)/i);
  return clean(match?.[1] || 'Aester - borrador', 160);
}

function calendarParameters(original = '') {
  const lowered = fold(original);
  const timeMatch = lowered.match(/\b(?:a\s+las?|a\s+la|las?)\s*(\d{1,2})(?::(\d{2}))?/);
  const hour = Math.min(23, Math.max(0, Number(timeMatch?.[1] || 9)));
  const minute = Math.min(59, Math.max(0, Number(timeMatch?.[2] || 0)));
  const start = new Date();
  start.setSeconds(0, 0);
  if (/\bmanana\b/.test(lowered)) start.setDate(start.getDate() + 1);
  start.setHours(hour, minute, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const summary = clean(String(original)
    .replace(/\b(crea|crear|agrega|agregar|anota|agendar|agenda|programa)\b/gi, ' ')
    .replace(/\b(un|una|evento|reunion|en|mi|google|calendar|calendario|manana|a\s+las?\s+\d{1,2}(?::\d{2})?)\b/gi, ' '), 120) || 'Evento Aester';
  return { summary, description: 'Creado por Aester sin asistentes.', start: start.toISOString(), end: end.toISOString() };
}

function calendarListParameters(original = '') {
  const lowered = fold(original);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (/\bmanana\b/.test(lowered)) start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(end.getDate() + (/\bsemana\b/.test(lowered) ? 7 : 1));
  return { timeMin: start.toISOString(), timeMax: end.toISOString() };
}

function integrationRoute(definition, parameters, original) {
  const explicitConfirmation = /\b(confirmo|confirmado|autorizo|autorizado|si[, ]+(?:hazlo|crealo|agendalo|preparalo))\b/.test(fold(original));
  const confirmed = definition.requires_confirmation === true && explicitConfirmation;
  const requestId = randomUUID();
  return {
    kind: 'n8n_action',
    provider: 'n8n',
    confidence: 0.97,
    payload: clean(original, 600),
    data: {
      action: definition.action,
      provider: 'n8n',
      route: definition.route,
      parameters,
      request_id: requestId,
      payload: { ...parameters, confirmed, request_id: requestId },
      confirmed,
      requires_confirmation: definition.requires_confirmation,
      fallback: definition.fallback,
    },
    signals: ['specialized-tool', definition.route],
  };
}

export function classifyIntegrationAction(message = '') {
  const original = String(message || '').trim();
  const lowered = fold(original);
  if (!original || original.length > 6000) return null;

  if (/\b(clima|tiempo|temperatura|llover|lluvia|pronostico)\b/.test(lowered) || /\bcomo\s+estara\s+manana\b/.test(lowered)) {
    return integrationRoute(INTEGRATION_ACTIONS.weather_request, weatherParameters(original), original);
  }

  const gmailRead = /\b(revisa|revisar|muestra|muestrame|mostrar|lista|listame|listar|lee|leeme|leer|consulta|consultar|que tengo)\b/.test(lowered)
    && /\b(correo|correos|email|emails|gmail|mail|bandeja|inbox)\b/.test(lowered);
  if (gmailRead) {
    return integrationRoute(INTEGRATION_ACTIONS.gmail_list, { query: 'in:inbox', limit: 10 }, original);
  }

  const calendarRead = /\b(muestra|muestrame|mostrar|revisa|revisar|lista|listame|listar|consulta|consultar|que tengo|ver)\b/.test(lowered)
    && /\b(calendar|calendario|agenda|eventos|reuniones)\b/.test(lowered);
  if (calendarRead) {
    return integrationRoute(INTEGRATION_ACTIONS.google_calendar_list, calendarListParameters(original), original);
  }

  const driveRead = /\b(muestra|muestrame|mostrar|revisa|revisar|lista|listame|listar|consulta|consultar|que tengo|ver)\b/.test(lowered)
    && /\b(google drive|drive|archivos|documentos)\b/.test(lowered);
  if (driveRead) {
    return integrationRoute(INTEGRATION_ACTIONS.google_drive_list, { query: 'trashed = false', limit: 20 }, original);
  }

  const docsCommand = /\b(crea|crear|haz|hacer|escribe|guardar|guarda|nota)\b/.test(lowered)
    && /\b(google docs?|documento de google|nota en google|guarda en docs|documento en docs)\b/.test(lowered);
  if (docsCommand) {
    return integrationRoute(INTEGRATION_ACTIONS.google_docs_create, {
      title: extractDocTitle(original),
      content: extractContent(original),
    }, original);
  }

  const gmailCommand = /\b(prepara|preparar|crea|crear|escribe|redacta|redactar|haz)\b/.test(lowered)
    && /\b(borrador|correo|email|gmail|mail)\b/.test(lowered)
    && !/\b(envia|enviar|manda|mandar)\b/.test(lowered.replace(/\bno\s+(?:lo\s+)?(?:envies|envie|enviar|mandes|mande)\b/g, ''));
  if (gmailCommand) {
    const configuredSelf = process.env.AESTER_OWNER_EMAIL || process.env.AESTER_USER_EMAIL || process.env.GMAIL_DEFAULT_TO || '';
    return integrationRoute(INTEGRATION_ACTIONS.gmail_draft, {
      to: extractEmail(original) || (/\b(mi propia cuenta|mi cuenta|para mi)\b/.test(lowered) ? configuredSelf || 'me' : ''),
      subject: extractSubject(original),
      message: extractContent(original) || clean(original, 2000),
    }, original);
  }

  const calendarCommand = /\b(crea|crear|agrega|agregar|anota|agendar|agenda|programa|programar)\b/.test(lowered)
    && /\b(evento|reunion|calendar|calendario|agenda)\b/.test(lowered);
  if (calendarCommand) {
    return integrationRoute(INTEGRATION_ACTIONS.google_calendar_create, calendarParameters(original), original);
  }

  return null;
}

export function validateIntegrationParameters(action = '', input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error_type: 'INVALID_PARAMETERS', issues: ['parameters debe ser un objeto'], parameters: {} };
  }
  const parameters = { ...input };
  if (action === 'gmail_draft') {
    const to = clean(parameters.to, 320);
    const subject = clean(parameters.subject, 160);
    const message = clean(parameters.message || parameters.body, 6000);
    const issues = [];
    if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(to)) issues.push('destinatario Gmail valido requerido');
    if (!subject) issues.push('asunto Gmail requerido');
    if (!message) issues.push('mensaje Gmail requerido');
    return { ok: issues.length === 0, error_type: issues.length ? 'INVALID_PARAMETERS' : '', issues, parameters: { to, subject, message } };
  }
  if (action === 'weather_request') {
    const location = clean(parameters.location, 160);
    const latitude = Number(parameters.latitude);
    const longitude = Number(parameters.longitude);
    const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
      && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
    const issues = !location && !hasCoordinates ? ['ubicacion o coordenadas validas requeridas'] : [];
    return {
      ok: issues.length === 0,
      error_type: issues.length ? 'INVALID_PARAMETERS' : '',
      issues,
      parameters: {
        ...(location ? { location } : { latitude, longitude }),
        language: clean(parameters.language || 'es', 10),
        units: ['metric', 'imperial'].includes(parameters.units) ? parameters.units : 'metric',
        forecast_days: Math.min(7, Math.max(1, Number(parameters.forecast_days) || 1)),
        weather_mode: ['status', 'current', 'forecast'].includes(parameters.weather_mode) ? parameters.weather_mode : 'current',
        target_day: Math.min(6, Math.max(0, Number(parameters.target_day) || 0)),
      },
    };
  }
  return { ok: true, error_type: '', issues: [], parameters };
}

export function listIntegrationActions() {
  return Object.values(INTEGRATION_ACTIONS).map((item) => ({ ...item, aliases: [...item.aliases] }));
}

export function getCanonicalAction(action = '') {
  const key = String(action || '').trim();
  if (!key) return null;
  if (ACTION_REGISTRY[key]) return ACTION_REGISTRY[key];
  return Object.values(ACTION_REGISTRY).find((definition) => definition.aliases.includes(key)) || null;
}

export function listCanonicalActions() {
  return Object.values(ACTION_REGISTRY).map((item) => ({
    ...item,
    aliases: [...item.aliases],
    parameters: { ...item.parameters },
    required_parameters: [...item.required_parameters],
  }));
}

export function describePremiumActions() {
  return PREMIUM_ACTIONS.map((kind) => ({ kind, enabled: true, local: true }));
}
