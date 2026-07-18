import assert from 'node:assert/strict';
import { buildSpotifySearchUri, buildSpotifyWebSearchUrl, buildYouTubeSearchUrl, sanitizeQuery } from '../actions/app_launcher.js';
import { isPathAllowed, resolveSafePath } from '../actions/file_guard.js';
import { actionsStatus, executeAction } from '../actions/action_router.js';
import { detectSafeActionIntent } from '../actions/chat_action_intent.js';

const safeDoc = resolveSafePath('safe-actions-test.txt');
assert.equal(isPathAllowed(safeDoc), true, 'documents safe directory should be allowed');
assert.equal(isPathAllowed('C:\\Windows\\System32\\cmd.exe'), false, 'Windows system paths must be blocked');
assert.throws(() => resolveSafePath('..\\outside.txt'), /Ruta bloqueada/, 'path traversal must be rejected');

assert.equal(buildSpotifySearchUri('lofi chileno'), 'spotify:search:lofi%20chileno');
assert.equal(buildSpotifyWebSearchUrl('lofi chileno'), 'https://open.spotify.com/search/lofi%20chileno');
assert.equal(buildYouTubeSearchUrl('aester prueba'), 'https://www.youtube.com/results?search_query=aester%20prueba');
assert.throws(() => sanitizeQuery('musica & calc'), /Busqueda no permitida/, 'shell-like query chars must be rejected');

const spotifyPlayIntent = detectSafeActionIntent('pon De musica ligera en Spotify');
assert.equal(spotifyPlayIntent.action, 'spotify.search');
assert.equal(spotifyPlayIntent.payload.query, 'De musica ligera');
assert.equal(spotifyPlayIntent.payload.requested_operation, 'play');

const youtubeSearchIntent = detectSafeActionIntent('abre YouTube y busca musica relajante');
assert.equal(youtubeSearchIntent.action, 'youtube.search');
assert.equal(youtubeSearchIntent.payload.query, 'musica relajante');

const platformChoiceIntent = detectSafeActionIntent('pon musica para estudiar');
assert.equal(platformChoiceIntent.action, 'music_platform_choice');

const unknown = await executeAction({ action: 'shell_exec', command: 'whoami' });
assert.equal(unknown.ok, false);
assert.equal(unknown.state, 'unknown_action');
assert.equal(unknown.http_status, 404);

const invalidParameters = await executeAction({
  action: 'open_youtube_search',
  parameters: 'invalid',
});
assert.equal(invalidParameters.ok, false);
assert.equal(invalidParameters.error_code, 'BAD_REQUEST');

const parametersAlias = await executeAction({
  action: 'open_youtube_search',
  parameters: { query: 'contrato parameters', dry_run: true },
});
assert.equal(parametersAlias.ok, true);
assert.equal(parametersAlias.state, 'dry_run');
assert.equal(parametersAlias.query, 'contrato parameters');

const wordDryRun = await executeAction({
  action: 'create_word_document',
  params: {
    title: `Aester Safe Actions Test ${Date.now()}`,
    content: 'Prueba seca de documento seguro.',
    filename: 'safe_actions_test',
    dry_run: true,
  },
});
assert.equal(wordDryRun.ok, true);
assert.equal(wordDryRun.state, 'dry_run');
assert.match(wordDryRun.result.path, /Documents[\\/]Aester[\\/]safe_actions_test/i);

const folderDryRunTarget = resolveSafePath(`safe-actions-folder-${Date.now()}`);
const folderCreate = await executeAction({
  action: 'create_folder',
  params: { path: folderDryRunTarget },
});
assert.equal(folderCreate.ok, true);
assert.equal(folderCreate.state, 'created');

const moveDryRun = await executeAction({
  action: 'move_file_dry_run',
  params: {
    source: 'missing-source.txt',
    destination: 'missing-destination.txt',
  },
});
assert.equal(moveDryRun.ok, true);
assert.equal(moveDryRun.state, 'dry_run');

const moveNeedsConfirmation = await executeAction({
  action: 'move_file_confirmed',
  params: {
    source: 'missing-source.txt',
    destination: 'missing-destination.txt',
  },
});
assert.equal(moveNeedsConfirmation.ok, false);
assert.equal(moveNeedsConfirmation.requires_confirmation, true);
assert.equal(moveNeedsConfirmation.preview.parameters.source, 'missing-source.txt');

const stringConfirmationRejected = await executeAction({
  action: 'move_file_confirmed',
  params: {
    source: 'missing-source.txt',
    destination: 'missing-destination.txt',
  },
  confirmation: 'yes',
});
assert.equal(stringConfirmationRejected.requires_confirmation, true);

const spotifyPlayDryRun = await executeAction({
  action: 'play_spotify_search_safe',
  params: {
    query: 'musica para estudiar',
    dry_run: true,
  },
});
assert.equal(spotifyPlayDryRun.ok, true);
assert.equal(spotifyPlayDryRun.state, 'dry_run');
assert.equal(spotifyPlayDryRun.result.auto_played, false);
assert.equal(spotifyPlayDryRun.result.platform, 'spotify');

const youtubePlayDryRun = await executeAction({
  action: 'play_youtube_search_safe',
  params: {
    query: 'musica para estudiar',
    dry_run: true,
  },
});
assert.equal(youtubePlayDryRun.ok, true);
assert.equal(youtubePlayDryRun.state, 'dry_run');
assert.equal(youtubePlayDryRun.result.auto_played, false);
assert.equal(youtubePlayDryRun.result.platform, 'youtube');

const disabledTrash = await executeAction({
  action: 'send_to_trash',
  target: 'missing-source.txt',
  confirmed: true,
});
assert.equal(disabledTrash.ok, false);
assert.equal(disabledTrash.state, 'disabled');

const status = await actionsStatus(5);
assert.equal(status.ok, true);
assert.equal(status.safe_actions_layer, true);
assert.ok(status.tools.some((tool) => tool.action === 'create_word_document'));
assert.ok(status.tools.some((tool) => tool.action === 'move_file_dry_run'));
assert.ok(status.tools.some((tool) => tool.action === 'spotify.search'));
assert.ok(status.tools.some((tool) => tool.action === 'youtube.search'));
assert.ok(status.tools.some((tool) => tool.action === 'youtube.open_result'));

console.log('safe actions tests ok');
