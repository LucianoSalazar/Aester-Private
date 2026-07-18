import assert from 'node:assert/strict';
import { detectSafeActionIntent } from '../actions/canonical_action_intent.js';
import { executeAction } from '../actions/action_router.js';
import { getCanonicalAction } from '../actions/action-registry.js';

assert.equal(getCanonicalAction('open_spotify_search').action, 'spotify.open');
assert.equal(getCanonicalAction('play_spotify_search_safe').action, 'spotify.search');
assert.equal(getCanonicalAction('open_youtube_search').action, 'youtube.open');

assert.equal(detectSafeActionIntent('abre Spotify').action, 'spotify.open');
assert.equal(detectSafeActionIntent('busca canciones de Mon Laferte en Spotify').action, 'spotify.search');
assert.equal(detectSafeActionIntent('pausa Spotify').payload.requested_operation, 'pause');
assert.equal(detectSafeActionIntent('abre YouTube').action, 'youtube.open');
assert.equal(detectSafeActionIntent('busca un video sobre periodismo de datos').action, 'youtube.search');
assert.equal(detectSafeActionIntent('abre el primer resultado').action, 'youtube.open_result');

const spotifyContext = {
  processProbe: async () => false,
  spotifyProtocolProbe: async () => false,
  fileExists: () => false,
  openExternal: async (target, options = {}) => ({ ok: true, state: options.dry_run ? 'dry_run' : 'executed', target, opened: options.dry_run !== true }),
};

const spotifyStatus = await executeAction({ action: 'spotify.status' }, spotifyContext);
assert.equal(spotifyStatus.ok, true);
assert.equal(spotifyStatus.state, 'observed');
assert.equal(spotifyStatus.result.capability_status, 'partial');
assert.equal(spotifyStatus.result.playback_control_available, false);

const spotifyOpen = await executeAction({ action: 'spotify.open', request_id: 'spotify-open-test' }, spotifyContext);
assert.equal(spotifyOpen.ok, true);
assert.equal(spotifyOpen.action, 'spotify.open');
assert.equal(spotifyOpen.fallback_used, true);
assert.equal(spotifyOpen.opened_url_or_uri, 'https://open.spotify.com/');

const spotifySearch = await executeAction({
  action: 'spotify.search',
  parameters: { query: 'Mon Laferte', requested_operation: 'play', dry_run: true },
}, spotifyContext);
assert.equal(spotifySearch.ok, true);
assert.equal(spotifySearch.state, 'dry_run');
assert.equal(spotifySearch.result.auto_played, false);
assert.match(spotifySearch.result.message, /reproduccion automatica no esta disponible/i);

const spotifyControl = await executeAction({ action: 'spotify.status', requested_operation: 'pause' }, spotifyContext);
assert.equal(spotifyControl.ok, false);
assert.equal(spotifyControl.error_type, 'AUTH_REQUIRED');
assert.equal(spotifyControl.http_status, 503);

const youtubeContext = {
  source: 'web',
  sessionId: 'media-test-session',
  userId: 'media-test-user',
  fetch: async () => ({ ok: true, status: 204 }),
  openExternal: async (target, options = {}) => ({ ok: true, state: options.dry_run ? 'dry_run' : 'executed', target, opened: options.dry_run !== true }),
  youtubeSearchResolver: async () => ['dQw4w9WgXcQ', 'M7lc1UVf-VE'],
};

const youtubeStatus = await executeAction({ action: 'youtube.status' }, youtubeContext);
assert.equal(youtubeStatus.ok, true);
assert.equal(youtubeStatus.state, 'observed');
assert.equal(youtubeStatus.result.mode, 'url');

const noContext = await executeAction({ action: 'youtube.open_result' }, { ...youtubeContext, sessionId: 'other-session' });
assert.equal(noContext.ok, false);
assert.equal(noContext.http_status, 409);
assert.equal(noContext.error_type, 'NO_SEARCH_CONTEXT');

const emptySearch = await executeAction({ action: 'youtube.search', query: '' }, youtubeContext);
assert.equal(emptySearch.ok, false);
assert.equal(emptySearch.http_status, 400);
assert.equal(emptySearch.error_type, 'INVALID_PARAMETERS');

const preparedSearch = await executeAction({
  action: 'youtube.search',
  parameters: { query: 'periodismo de datos', dry_run: true },
}, youtubeContext);
assert.equal(preparedSearch.ok, true);
assert.equal(preparedSearch.state, 'dry_run');

const preparedResult = await executeAction({ action: 'youtube.open_result', index: 1, dry_run: true }, youtubeContext);
assert.equal(preparedResult.ok, true);
assert.equal(preparedResult.state, 'dry_run');

const openedResult = await executeAction({ action: 'youtube.open_result', index: 2, request_id: 'youtube-result-test' }, youtubeContext);
assert.equal(openedResult.ok, true);
assert.equal(openedResult.action, 'youtube.open_result');
assert.equal(openedResult.opened_url_or_uri, 'https://www.youtube.com/watch?v=M7lc1UVf-VE');

const browserFailure = await executeAction({ action: 'youtube.open' }, {
  openExternal: async () => { throw new Error('browser missing'); },
});
assert.equal(browserFailure.ok, false);
assert.equal(browserFailure.http_status, 503);
assert.equal(browserFailure.error_type, 'BROWSER_UNAVAILABLE');

let dispatches = 0;
const idempotentContext = {
  ...youtubeContext,
  sessionId: 'idempotency-session',
  requestId: 'media-idempotency-turn',
  openExternal: async (target) => {
    dispatches += 1;
    return { ok: true, state: 'executed', target, opened: true };
  },
};
const first = await executeAction({ action: 'youtube.search', query: 'Aester idempotencia' }, idempotentContext);
const duplicate = await executeAction({ action: 'youtube.search', query: 'Aester idempotencia' }, idempotentContext);
assert.equal(first.ok, true);
assert.equal(duplicate.idempotent_replay, true);
assert.equal(dispatches, 1);

const conflict = await executeAction({ action: 'youtube.search', query: 'otra busqueda' }, idempotentContext);
assert.equal(conflict.ok, false);
assert.equal(conflict.http_status, 409);
assert.equal(dispatches, 1);

console.log('media action tests ok');
