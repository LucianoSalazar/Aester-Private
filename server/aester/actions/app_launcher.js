import { execFile } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';

const MAX_QUERY_LENGTH = 160;
const BLOCKED_QUERY_CHARS = /[\x00-\x1f\x7f;&|<>^$`\\]/;
const YOUTUBE_CONTEXT_TTL_MS = 10 * 60 * 1000;
const youtubeSearchContexts = new Map();

function execFileAsync(command, args = []) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, timeout: 8000 }, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function execFileOutput(command, args = []) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, timeout: 5000 }, (err, stdout = '') => {
      if (err) return reject(err);
      resolve(String(stdout));
    });
  });
}

function publicError(code, message, httpStatus = 500) {
  const error = new Error(message);
  error.code = code;
  error.error_type = code;
  error.http_status = httpStatus;
  error.publicMessage = message;
  return error;
}

function youtubeContextKey(context = {}) {
  return [context.source || 'chat', context.sessionId || context.session_id || 'local', context.userId || context.user_id || 'local'].join(':');
}

function pruneYouTubeContexts(now = Date.now()) {
  for (const [key, entry] of youtubeSearchContexts) {
    if (!entry || entry.expiresAt <= now) youtubeSearchContexts.delete(key);
  }
}

function isProtocolTarget(target = '') {
  return /^(https?:|mailto:|spotify:)/i.test(String(target || '').trim());
}

export function sanitizeQuery(query = '') {
  const clean = String(query || '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  if (!clean) return '';
  if (BLOCKED_QUERY_CHARS.test(clean)) {
    const error = new Error('Busqueda no permitida.');
    error.code = 'INVALID_QUERY';
    throw error;
  }
  return clean;
}

export function buildSpotifySearchUri(query = '') {
  const clean = sanitizeQuery(query);
  return clean ? `spotify:search:${encodeURIComponent(clean)}` : 'spotify:';
}

export function buildSpotifyWebSearchUrl(query = '') {
  const clean = sanitizeQuery(query);
  return clean
    ? `https://open.spotify.com/search/${encodeURIComponent(clean)}`
    : 'https://open.spotify.com/';
}

export function buildYouTubeSearchUrl(query = '') {
  const clean = sanitizeQuery(query);
  return clean
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}`
    : 'https://www.youtube.com/';
}

function musicMetadata(platform, query, target, extras = {}) {
  return {
    action_type: 'music_control',
    platform,
    query: sanitizeQuery(query),
    opened_url_or_uri: target,
    ...extras,
  };
}

async function defaultProcessProbe(processName) {
  if (process.platform !== 'win32') return false;
  try {
    const output = await execFileOutput('tasklist.exe', ['/FI', `IMAGENAME eq ${processName}.exe`, '/FO', 'CSV', '/NH']);
    return output.toLowerCase().includes(`"${processName.toLowerCase()}.exe"`);
  } catch {
    return false;
  }
}

async function defaultSpotifyProtocolProbe() {
  if (process.platform !== 'win32') return false;
  try {
    await execFileOutput('reg.exe', ['query', 'HKCR\\spotify', '/ve']);
    return true;
  } catch {
    return false;
  }
}

function spotifyCandidatePaths() {
  return [
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Spotify', 'Spotify.exe') : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'Spotify.exe') : '',
  ].filter(Boolean);
}

async function spotifyRuntimeStatus(context = {}) {
  const processProbe = context.processProbe || defaultProcessProbe;
  const protocolProbe = context.spotifyProtocolProbe || defaultSpotifyProtocolProbe;
  const fileExists = context.fileExists || existsSync;
  const [running, protocolAvailable] = await Promise.all([
    processProbe('Spotify'),
    protocolProbe(),
  ]);
  const installedPath = spotifyCandidatePaths().find((candidate) => fileExists(candidate)) || '';
  return {
    running,
    protocol_available: protocolAvailable,
    desktop_available: running || protocolAvailable || Boolean(installedPath),
    installed_path_detected: Boolean(installedPath),
    web_available: true,
  };
}

async function launchTarget(target, payload = {}, context = {}) {
  const launcher = context.openExternal || openExternalTarget;
  try {
    return await launcher(target, { dry_run: payload.dry_run === true });
  } catch (error) {
    if (error?.publicMessage) throw error;
    throw publicError('BROWSER_UNAVAILABLE', 'No pude abrir la aplicacion ni el navegador predeterminado.', 503);
  }
}

function rememberYouTubeSearch(query, context = {}) {
  pruneYouTubeContexts();
  youtubeSearchContexts.set(youtubeContextKey(context), {
    query,
    createdAt: Date.now(),
    expiresAt: Date.now() + YOUTUBE_CONTEXT_TTL_MS,
  });
}

function currentYouTubeSearch(context = {}) {
  pruneYouTubeContexts();
  return youtubeSearchContexts.get(youtubeContextKey(context)) || null;
}

async function fetchYouTubeVideoIds(query, context = {}) {
  if (typeof context.youtubeSearchResolver === 'function') {
    const resolved = await context.youtubeSearchResolver(query);
    return Array.isArray(resolved) ? resolved : [];
  }
  const fetcher = context.fetch || globalThis.fetch;
  if (typeof fetcher !== 'function') throw publicError('PROVIDER_ERROR', 'No pude consultar resultados de YouTube porque no hay cliente de red disponible.', 502);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetcher(buildYouTubeSearchUrl(query), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 Aester/1.0' },
      signal: controller.signal,
    });
    if (!response?.ok) throw publicError('PROVIDER_ERROR', `YouTube respondio con HTTP ${response?.status || 0}.`, 502);
    const html = await response.text();
    const ids = [];
    const seen = new Set();
    for (const match of html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)) {
      if (!seen.has(match[1])) {
        seen.add(match[1]);
        ids.push(match[1]);
      }
      if (ids.length >= 20) break;
    }
    if (!ids.length) throw publicError('INVALID_PROVIDER_RESPONSE', 'YouTube no devolvio resultados de video utilizables.', 502);
    return ids;
  } catch (error) {
    if (error?.name === 'AbortError') throw publicError('PROVIDER_TIMEOUT', 'YouTube no respondio dentro del tiempo permitido.', 504);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function openExternalTarget(target, options = {}) {
  const value = String(target || '').trim();
  if (!value) {
    const error = new Error('Destino externo vacio.');
    error.code = 'EMPTY_TARGET';
    throw error;
  }
  if (options.dry_run === true) {
    return { ok: true, state: 'dry_run', target: value, opened: false };
  }
  if (process.platform === 'win32') {
    if (isProtocolTarget(value)) {
      await execFileAsync('rundll32.exe', ['url.dll,FileProtocolHandler', value]);
    } else {
      await execFileAsync('explorer.exe', [value]);
    }
  } else if (process.platform === 'darwin') {
    await execFileAsync('open', [value]);
  } else {
    await execFileAsync('xdg-open', [value]);
  }
  return { ok: true, state: 'executed', target: value, opened: true };
}

export async function spotifyStatus(payload = {}, context = {}) {
  const requestedOperation = String(payload.requested_operation || '').trim().toLowerCase();
  const runtime = await spotifyRuntimeStatus(context);
  const oauthConfigured = Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_REDIRECT_URI);
  if (requestedOperation && requestedOperation !== 'status') {
    return {
      ok: false,
      success: false,
      state: 'auth_required',
      action: 'spotify.status',
      error_type: 'AUTH_REQUIRED',
      error_code: 'AUTH_REQUIRED',
      http_status: 503,
      requested_operation: requestedOperation,
      ...runtime,
      oauth_configured: oauthConfigured,
      message: `No controle ${requestedOperation} en Spotify: la reproduccion requiere OAuth autorizado y un dispositivo activo.`,
    };
  }
  return {
    ok: true,
    success: true,
    state: 'observed',
    observed: true,
    action: 'spotify.status',
    capability_status: 'partial',
    ...runtime,
    oauth_configured: oauthConfigured,
    playback_control_available: false,
    message: runtime.desktop_available
      ? 'Spotify esta disponible para apertura y busqueda. El control de reproduccion no esta configurado.'
      : 'Spotify Desktop no fue detectado; Spotify Web esta disponible para apertura y busqueda. El control de reproduccion no esta configurado.',
  };
}

async function dispatchSpotify(query, payload = {}, context = {}) {
  const target = buildSpotifySearchUri(query);
  const fallbackTarget = buildSpotifyWebSearchUrl(query);
  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      action: query ? 'spotify.search' : 'spotify.open',
      ...musicMetadata('spotify', query, target, { fallback_target: fallbackTarget }),
      target,
      opened: false,
      message: 'Busqueda de Spotify preparada.',
    };
  }

  const runtime = await spotifyRuntimeStatus(context);
  let result;
  try {
    result = runtime.desktop_available
      ? await launchTarget(target, payload, context)
      : await launchTarget(fallbackTarget, payload, context);
    if (!runtime.desktop_available) result.fallback_used = true;
  } catch (err) {
    result = await launchTarget(fallbackTarget, payload, context);
    result.fallback_used = true;
    result.fallback_reason = err?.code || err?.message || 'spotify_uri_failed';
  }

  return {
    ...result,
    success: result.ok !== false,
    action: query ? 'spotify.search' : 'spotify.open',
    ...musicMetadata('spotify', query, result.target || target, {
      fallback_target: fallbackTarget,
      fallback_used: Boolean(result.fallback_used),
    }),
    message: result.opened
      ? query ? `Abri la busqueda de ${query} en Spotify.` : result.fallback_used ? 'Abri Spotify Web.' : 'Abri Spotify.'
      : query ? 'Busqueda de Spotify preparada.' : 'Apertura de Spotify preparada.',
  };
}

export async function openSpotify(payload = {}, context = {}) {
  return dispatchSpotify('', payload, context);
}

export async function searchSpotify(payload = {}, context = {}) {
  const query = sanitizeQuery(payload.query || payload.q || '');
  if (!query) throw publicError('INVALID_PARAMETERS', 'Indica que cancion, artista, album o playlist quieres buscar en Spotify.', 400);
  const result = await dispatchSpotify(query, payload, context);
  if (String(payload.requested_operation || '').toLowerCase() === 'play') {
    result.auto_played = false;
    result.capability_status = 'search_only';
    result.message = result.opened
      ? `Abri la busqueda de ${query} en Spotify. No afirme reproduccion porque no hay OAuth ni dispositivo controlado.`
      : `Prepare la busqueda de ${query} en Spotify; la reproduccion automatica no esta disponible.`;
  }
  return result;
}

export async function openSpotifySearch(payload = {}, context = {}) {
  return payload.query || payload.q ? searchSpotify(payload, context) : openSpotify(payload, context);
}

export async function youtubeStatus(payload = {}, context = {}) {
  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      observed: false,
      action: 'youtube.status',
      mode: 'url',
      api_configured: Boolean(process.env.YOUTUBE_API_KEY),
      oauth_configured: false,
      message: 'Comprobacion de YouTube preparada en modo URL.',
    };
  }
  const fetcher = context.fetch || globalThis.fetch;
  if (typeof fetcher !== 'function') throw publicError('PROVIDER_ERROR', 'No hay cliente de red disponible para comprobar YouTube.', 502);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetcher('https://www.youtube.com/generate_204', { method: 'GET', redirect: 'manual', signal: controller.signal });
    const available = Boolean(response && (response.ok || response.status === 204 || (response.status >= 300 && response.status < 400)));
    if (!available) throw publicError('PROVIDER_ERROR', `YouTube respondio con HTTP ${response?.status || 0}.`, 502);
    return {
      ok: true,
      success: true,
      state: 'observed',
      observed: true,
      action: 'youtube.status',
      mode: 'url',
      provider_available: true,
      api_configured: Boolean(process.env.YOUTUBE_API_KEY),
      oauth_configured: false,
      message: 'YouTube responde y esta disponible en modo basico por URL; no se usa API ni OAuth.',
    };
  } catch (error) {
    if (error?.name === 'AbortError') throw publicError('PROVIDER_TIMEOUT', 'YouTube no respondio dentro del tiempo permitido.', 504);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function dispatchYouTube(query, payload = {}, context = {}) {
  const target = buildYouTubeSearchUrl(query);
  const result = await launchTarget(target, payload, context);
  return {
    ...result,
    success: result.ok !== false,
    action: query ? 'youtube.search' : 'youtube.open',
    ...musicMetadata('youtube', query, result.target || target),
    mode: 'url',
    message: result.opened
      ? query ? `Abri la busqueda de ${query} en YouTube.` : 'Abri YouTube en el navegador predeterminado.'
      : query ? 'Busqueda de YouTube preparada.' : 'Apertura de YouTube preparada.',
  };
}

export async function openYouTube(payload = {}, context = {}) {
  return dispatchYouTube('', payload, context);
}

export async function searchYouTube(payload = {}, context = {}) {
  const query = sanitizeQuery(payload.query || payload.q || '');
  if (!query) throw publicError('INVALID_PARAMETERS', 'Indica que video o tema quieres buscar en YouTube.', 400);
  const result = await dispatchYouTube(query, payload, context);
  if (result.ok !== false) rememberYouTubeSearch(query, context);
  if (String(payload.requested_operation || '').toLowerCase() === 'play') {
    result.auto_played = false;
    result.capability_status = 'search_only';
    result.message = result.opened
      ? `Abri la busqueda de ${query} en YouTube. No afirme reproduccion automatica.`
      : `Prepare la busqueda de ${query} en YouTube; la reproduccion automatica no fue ejecutada.`;
  }
  return result;
}

export async function openYouTubeResult(payload = {}, context = {}) {
  const current = currentYouTubeSearch(context);
  if (!current) throw publicError('NO_SEARCH_CONTEXT', 'No hay una busqueda vigente de YouTube en esta sesion. Busca un video primero.', 409);
  const index = Math.min(20, Math.max(1, Number(payload.index) || 1));
  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      action: 'youtube.open_result',
      query: current.query,
      index,
      opened: false,
      mode: 'url_resolved_result',
      message: `Apertura del resultado ${index} de YouTube preparada.`,
    };
  }
  const videoIds = await fetchYouTubeVideoIds(current.query, context);
  const videoId = videoIds[index - 1];
  if (!videoId) throw publicError('RESULT_NOT_FOUND', `YouTube no devolvio un resultado ${index} util para la busqueda vigente.`, 404);
  const target = `https://www.youtube.com/watch?v=${videoId}`;
  const result = await launchTarget(target, payload, context);
  return {
    ...result,
    success: result.ok !== false,
    action: 'youtube.open_result',
    platform: 'youtube',
    query: current.query,
    index,
    target: result.target || target,
    opened_url_or_uri: result.target || target,
    mode: 'url_resolved_result',
    message: result.opened ? `Abri el resultado ${index} de la busqueda vigente en YouTube.` : `Apertura del resultado ${index} preparada.`,
  };
}

export async function openYouTubeSearch(payload = {}, context = {}) {
  return payload.query || payload.q ? searchYouTube(payload, context) : openYouTube(payload, context);
}

export async function playSpotifySearchSafe(payload = {}, context = {}) {
  const query = payload.query || payload.q || 'musica para estudiar';
  const result = await searchSpotify({ ...payload, query, requested_operation: 'play' }, context);
  return {
    ...result,
    action: 'play_spotify_search_safe',
    auto_played: false,
    message: result.opened
      ? 'No pude reproducir automaticamente, pero deje Spotify listo con esa busqueda.'
      : 'Busqueda de Spotify preparada para reproducir manualmente.',
  };
}

export async function playYouTubeSearchSafe(payload = {}, context = {}) {
  const query = payload.query || payload.q || 'musica para estudiar';
  const result = await searchYouTube({ ...payload, query }, context);
  return {
    ...result,
    action: 'play_youtube_search_safe',
    auto_played: false,
    message: result.opened
      ? 'No pude reproducir automaticamente, pero deje YouTube listo con esa busqueda.'
      : 'Busqueda de YouTube preparada para reproducir manualmente.',
  };
}
