import { callN8nAction } from '../n8n-client.js';
import { logModuleEvent, publicError } from './module-logger.js';

export async function spotifyStatus() {
  return { ok: true, configured: true, state: 'ready', title: 'Spotify', message: 'Spotify disponible mediante Aester.' };
}

export async function spotifyControl(action, query = '') {
  const cleanQuery = String(query || '').trim();
  const n8nAction = action === 'play' ? 'play_spotify_search_safe' : 'open_spotify_search';
  if (!['open', 'search', 'play'].includes(action)) return { ok: false, state: 'bad_action', message: 'Accion Spotify no soportada.' };
  try {
    const result = await callN8nAction(n8nAction, { query: cleanQuery, confirmed: true });
    if (!result.ok) throw new Error(result.message || 'n8n spotify failed');
    await logModuleEvent('spotify.control', { action, query: cleanQuery });
    return { ok: true, state: 'sent', message: result.message || 'Comando enviado a Spotify.', data: result.data };
  } catch (error) {
    await logModuleEvent('spotify.control_error', { action, error: publicError(error) });
    return { ok: false, state: 'error', message: 'No pude controlar Spotify.', error: publicError(error) };
  }
}
