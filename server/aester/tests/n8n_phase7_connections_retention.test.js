import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { detectSafeActionIntent } from '../actions/canonical_action_intent.js';
import { getTool, listTools } from '../actions/tool_registry.js';
import { classifyIntegrationAction } from '../actions/action-registry.js';

const envExample = await readFile(new URL('../../../.env.example', import.meta.url), 'utf8');
const starter = await readFile(new URL('../../../scripts/Iniciar_Aester_Total_ControlCenter.ps1', import.meta.url), 'utf8');

const retention = {
  EXECUTIONS_DATA_PRUNE: 'true',
  EXECUTIONS_DATA_MAX_AGE: '168',
  EXECUTIONS_DATA_PRUNE_MAX_COUNT: '1000',
  EXECUTIONS_DATA_PRUNE_SOFT_DELETE_INTERVAL: '5',
  EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL: '15',
  EXECUTIONS_DATA_SAVE_ON_SUCCESS: 'none',
  EXECUTIONS_DATA_SAVE_ON_ERROR: 'all',
  EXECUTIONS_DATA_SAVE_ON_PROGRESS: 'false',
  EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS: 'false',
};

for (const [name, value] of Object.entries(retention)) {
  assert.match(envExample, new RegExp(`^${name}=${value}$`, 'm'), `${name} debe estar documentada`);
  assert.match(starter, new RegExp(`${name}\\s*=\\s*"${value}"`), `${name} debe aplicarse al iniciar n8n`);
}

const tools = new Map(listTools().map((tool) => [tool.action, tool]));
for (const action of [
  'spotify.status',
  'spotify.open',
  'spotify.search',
  'youtube.status',
  'youtube.open',
  'youtube.search',
  'youtube.open_result',
]) {
  assert.equal(tools.get(action)?.local, true, `${action} debe seguir siendo una herramienta local`);
  assert.equal(tools.get(action)?.requires_confirmation, false, `${action} solo prepara una busqueda segura`);
}

for (const legacy of ['open_spotify_search', 'play_spotify_search_safe', 'open_youtube_search', 'play_youtube_search_safe']) {
  assert.equal(getTool(legacy)?.local, true, `${legacy} debe conservar compatibilidad como alias`);
}

assert.equal(detectSafeActionIntent('Pon jazz en Spotify')?.action, 'spotify.search');
assert.equal(detectSafeActionIntent('Abre YouTube y busca ciencia')?.action, 'youtube.search');

const weather = classifyIntegrationAction('Dime el clima actual de Santiago usando n8n.');
assert.equal(weather?.provider, 'n8n');
assert.equal(weather?.data?.action, 'weather_request');
assert.equal(weather?.data?.parameters?.location, 'Santiago');

console.log('n8n phase 7 connections and retention tests ok');
