import assert from 'node:assert/strict';
import { detectSafeActionIntent } from '../actions/canonical_action_intent.js';
import { getTool, listTools } from '../actions/canonical_tool_registry.js';
import { executeAction } from '../actions/action_router.js';
import { getCanonicalAction, listCanonicalActions } from '../actions/action-registry.js';

const aliases = [
  ['abre Chrome', 'open_chrome'],
  ['abre Gmail', 'open_gmail'],
  ['entra a Google Calendar', 'open_calendar'],
  ['abre la interfaz de Aester', 'open_aester_interface'],
  ['sube el volumen', 'adjust_volume'],
  ['baja el volumen', 'adjust_volume'],
  ['dime la hora', 'get_local_time'],
  ['cual es el estado de n8n', 'get_n8n_status'],
  ['abre Spotify', 'spotify.open'],
  ['busca canciones de Mon Laferte en Spotify', 'spotify.search'],
  ['estado de Spotify', 'spotify.status'],
  ['abre YouTube', 'youtube.open'],
  ['busca un video sobre periodismo de datos', 'youtube.search'],
  ['abre el primer resultado', 'youtube.open_result'],
];

for (const [phrase, expected] of aliases) {
  const found = detectSafeActionIntent(phrase);
  assert.ok(found, `missing intent for: ${phrase}`);
  assert.equal(found.action, expected, phrase);
  assert.ok(found.confidence >= 0.95, phrase);
  assert.equal(found.payload.action, expected, phrase);
  assert.ok(getTool(found.action), `missing registered handler: ${found.action}`);
}

assert.equal(detectSafeActionIntent('quiero hablar de mi calendario'), null);

const available = new Set(listTools().filter((tool) => tool.enabled).map((tool) => tool.action));
for (const action of aliases.map((entry) => entry[1])) assert.ok(available.has(action), action);

const central = listCanonicalActions();
for (const action of ['gmail_draft', 'gmail_list', 'weather_request', 'spotify.status', 'spotify.open', 'spotify.search', 'youtube.status', 'youtube.open', 'youtube.search', 'youtube.open_result']) {
  const definition = getCanonicalAction(action);
  assert.ok(definition, action);
  assert.equal(definition.canonical_name, action);
  for (const field of ['category', 'parameters', 'required_parameters', 'handler', 'workflow', 'execution', 'credential', 'risk', 'requires_confirmation', 'supports_dry_run', 'status', 'last_test', 'error', 'real_capability']) {
    assert.ok(Object.prototype.hasOwnProperty.call(definition, field), `${action}.${field}`);
  }
  assert.equal(central.filter((entry) => entry.action === action).length, 1, action);
}

for (const action of ['open_chrome', 'open_gmail', 'open_calendar', 'open_aester_interface']) {
  const result = await executeAction({ action, dry_run: true });
  assert.equal(result.ok, true, action);
  assert.equal(result.state, 'dry_run', action);
  assert.equal(result.verification.observed, false, action);
}

for (const direction of ['up', 'down', 'mute']) {
  const result = await executeAction({ action: 'adjust_volume', direction, dry_run: true });
  assert.equal(result.ok, true, direction);
  assert.equal(result.state, 'dry_run', direction);
}

const time = await executeAction({ action: 'get_local_time' });
assert.equal(time.ok, true);
assert.equal(time.state, 'observed');
assert.equal(time.verification.observed, true);
assert.match(time.message, /Son las/);

const n8n = await executeAction({ action: 'get_n8n_status' }, {
  fetch: async () => ({ ok: true, status: 200 }),
});
assert.equal(n8n.ok, true);
assert.equal(n8n.state, 'observed');
assert.equal(n8n.result.available, true);

console.log('canonical actions tests ok');
