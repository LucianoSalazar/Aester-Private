import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { classifyIntegrationAction, listIntegrationActions } from '../actions/action-registry.js';
import { routeMessage } from '../brain/router.js';
import { shouldUseWebSearch } from '../tools/n8n_web_search.js';
import { callN8nAction, validateN8nAction } from '../n8n-client.js';
import { handleAesterChat } from '../core.js';

const weather = classifyIntegrationAction('Dime el clima actual en Chile usando n8n.');
assert.equal(weather.provider, 'n8n');
assert.equal(weather.data.action, 'weather_request');
assert.equal(weather.data.parameters.location, 'Chile');
assert.equal(shouldUseWebSearch('Dime el clima actual en Chile usando n8n.', { kind: 'unknown' }), false);

for (const phrase of [
  'Dime el clima actual de Santiago.',
  '¿Qué temperatura hay en Chile?',
  'Revisa el tiempo en Providencia.',
  'Dime el clima usando n8n.',
  '¿Va a llover mañana?',
]) {
  assert.equal(classifyIntegrationAction(phrase)?.data.action, 'weather_request', phrase);
}

const docs = routeMessage('Crea un documento de Google llamado Test y escribe: prueba de conexion.');
assert.equal(docs.kind, 'n8n_action');
assert.equal(docs.data.action, 'google_docs_create');
assert.equal(docs.data.parameters.title, 'Test');
assert.equal(docs.data.parameters.content, 'prueba de conexion.');
assert.equal(docs.data.confirmed, false);

const confirmedDocs = routeMessage('Confirmo: Crea un documento de Google llamado Test y escribe: prueba de conexion.');
assert.equal(confirmedDocs.data.action, 'google_docs_create');
assert.equal(confirmedDocs.data.confirmed, true);

const gmail = routeMessage('Prepara un borrador de correo para mi propia cuenta con asunto Aester Routing Test, pero no lo envies.');
assert.equal(gmail.kind, 'n8n_action');
assert.equal(gmail.data.action, 'gmail_draft');
assert.equal(gmail.data.parameters.subject, 'Aester Routing Test');
assert.equal(gmail.data.confirmed, false);

const calendar = routeMessage('Crea un evento mañana a las 15:00.');
assert.equal(calendar.kind, 'n8n_action');
assert.equal(calendar.data.action, 'google_calendar_create');
assert.match(calendar.data.parameters.start, /^\d{4}-\d{2}-\d{2}T/);
assert.equal(calendar.data.confirmed, false);

const gmailList = routeMessage('Revisa mi correo.');
assert.equal(gmailList.kind, 'n8n_action');
assert.equal(gmailList.data.action, 'gmail_list');
assert.deepEqual(gmailList.data.parameters, { query: 'in:inbox', limit: 10 });

const calendarList = routeMessage('Muéstrame el calendario.');
assert.equal(calendarList.kind, 'n8n_action');
assert.equal(calendarList.data.action, 'google_calendar_list');
assert.match(calendarList.data.parameters.timeMin, /^\d{4}-\d{2}-\d{2}T/);

const driveList = routeMessage('Muestra mis archivos de Drive.');
assert.equal(driveList.kind, 'n8n_action');
assert.equal(driveList.data.action, 'google_drive_list');

assert.equal(classifyIntegrationAction('Hoy me siento cansado.'), null);
assert.equal(shouldUseWebSearch('Busca noticias recientes sobre inteligencia artificial.', { kind: 'unknown' }), true);
assert.ok(listIntegrationActions().some((item) => item.action === 'weather_request'));
assert.ok(listIntegrationActions().some((item) => item.action === 'gmail_list'));
assert.ok(listIntegrationActions().some((item) => item.action === 'google_docs_trash'));
assert.ok(listIntegrationActions().some((item) => item.action === 'google_drive_trash'));
assert.equal(validateN8nAction('google_docs_trash').ok, true);
assert.equal(validateN8nAction('google_calendar_delete').ok, true);
assert.equal(validateN8nAction('google_drive_create_temp').ok, true);
assert.equal(validateN8nAction('google_drive_trash').ok, true);
assert.equal(validateN8nAction('gmail_send_message').ok, false);

const originalFetch = globalThis.fetch;
const originalSecret = process.env.N8N_WEBHOOK_SECRET;
const originalGatewaySecret = process.env.AESTER_GATEWAY_SECRET;
const originalPendingPath = process.env.AESTER_PENDING_ACTIONS_PATH;
const originalTracePath = process.env.AESTER_CONFIRMATION_TRACE_PATH;
const confirmationDirectory = path.join(os.tmpdir(), `aester-routing-confirmation-${randomUUID()}`);
const requests = [];
process.env.N8N_WEBHOOK_SECRET = 'routing-test-secret';
process.env.AESTER_GATEWAY_SECRET = 'g'.repeat(48);
process.env.AESTER_PENDING_ACTIONS_PATH = path.join(confirmationDirectory, 'pending.json');
process.env.AESTER_CONFIRMATION_TRACE_PATH = path.join(confirmationDirectory, 'trace.jsonl');
globalThis.fetch = async (url, options = {}) => {
  const body = JSON.parse(options.body);
  requests.push({ url: String(url), body, hasSecretHeader: Boolean(options.headers?.['X-Aester-Secret']), redirect: options.redirect });
  if (body.action === 'google_docs_create') {
    return new Response(JSON.stringify({
      http_status: 503,
      request_id: body.request_id,
      success: false,
      action: body.action,
      message: 'La integracion de Google no esta disponible',
      data: {},
      error: { code: 'INTEGRATION_NOT_CONFIGURED' },
      execution_time_ms: 15,
    }), { status: 503, headers: { 'content-type': 'application/json' } });
  }
  if (body.action === 'gmail_list') {
    return new Response(JSON.stringify({
      http_status: 200,
      request_id: body.request_id,
      success: true,
      action: body.action,
      message: 'Operacion de Google completada',
      data: { messages: [{ from: 'Fuente', subject: 'Pauta del dia' }], count: 1 },
      error: null,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (body.action === 'google_calendar_list') {
    return new Response(JSON.stringify({
      http_status: 200,
      request_id: body.request_id,
      success: true,
      action: body.action,
      message: 'Operacion de Google completada',
      data: { events: [], count: 0 },
      error: null,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return new Response(JSON.stringify({
    http_status: 200,
    request_id: body.request_id,
    success: true,
    action: body.action,
    message: 'Clima obtenido',
    data: {
      location: { name: 'Santiago de Chile', country: 'Chile' },
      weather: {
        current: {
          time: '2026-07-15T18:00',
          temperature_2m: 20,
          apparent_temperature: 19,
          relative_humidity_2m: 40,
          precipitation: 0,
          weather_code: 1,
          wind_speed_10m: 7,
        },
        daily: {
          time: ['2026-07-15', '2026-07-16', '2026-07-17'],
          weather_code: [1, 61, 3],
          temperature_2m_max: [21, 17, 18],
          temperature_2m_min: [8, 7, 6],
          precipitation_probability_max: [10, 75, 25],
          precipitation_sum: [0, 5.2, 0.4],
          wind_speed_10m_max: [12, 22, 15],
        },
      },
    },
    error: null,
    execution_time_ms: 25,
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

try {
  const result = await callN8nAction('weather_request', { request_id: weather.data.request_id, location: 'Chile' });
  assert.equal(result.ok, true);
  assert.equal(result.request_id, weather.data.request_id);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.action, 'weather_request');
  assert.deepEqual(requests[0].body.parameters, { location: 'Chile' });
  assert.equal(requests[0].body.request_id, weather.data.request_id);
  assert.equal(requests[0].body.turn_id, weather.data.request_id);
  assert.equal(requests[0].hasSecretHeader, true);
  assert.equal(requests[0].url, 'http://127.0.0.1:8787/internal/n8n/action');
  assert.equal(requests[0].redirect, 'manual');

  const weatherChat = await handleAesterChat('Dime el clima actual de Santiago.');
  assert.equal(weatherChat.ok, true);
  assert.equal(weatherChat.route.kind, 'n8n_action');
  assert.equal(weatherChat.route.data.action, 'weather_request');
  assert.match(weatherChat.text, /20 .*C/);
  assert.match(weatherChat.text, /Fuente: Open-Meteo/);

  const forecastChat = await handleAesterChat('Como estara manana en Santiago?');
  assert.equal(forecastChat.ok, true);
  assert.equal(forecastChat.route.data.action, 'weather_request');
  assert.equal(forecastChat.route.data.parameters.weather_mode, 'forecast');
  assert.equal(forecastChat.route.data.parameters.target_day, 1);
  assert.match(forecastChat.text, /2026-07-16: con lluvia/);
  assert.match(forecastChat.text, /probabilidad de precipitacion 75%/);
  assert.match(forecastChat.text, /Open-Meteo/);

  const docsPending = await handleAesterChat('Crea un documento de Google llamado Test y escribe: prueba de conexion.');
  assert.equal(docsPending.ok, false);
  assert.equal(docsPending.route.data.action, 'google_docs_create');
  assert.equal(docsPending.toolResult.state, 'PENDING_CONFIRMATION');
  assert.equal(docsPending.model, 'aester-confirmation-engine');
  assert.equal(docsPending.diagnostics.llm_used, false);
  assert.equal(requests.length, 3);

  const docsChat = await handleAesterChat('Confirmo');
  assert.equal(docsChat.ok, false);
  assert.equal(docsChat.route.kind, 'n8n_action');
  assert.equal(docsChat.route.data.action, 'google_docs_create');
  assert.equal(docsChat.toolResult.http_status, 503);
  assert.match(docsChat.text, /credencial necesita autorizacion/i);
  assert.equal(docsChat.error_type, 'AUTH_REQUIRED');
  assert.equal(docsChat.diagnostics.llm_used, false);
  assert.equal(requests.length, 4);

  const gmailListChat = await handleAesterChat('Revisa mi correo.');
  assert.equal(gmailListChat.ok, true);
  assert.equal(gmailListChat.route.data.action, 'gmail_list');
  assert.match(gmailListChat.text, /Pauta del dia/);

  const calendarListChat = await handleAesterChat('Muéstrame el calendario.');
  assert.equal(calendarListChat.ok, true);
  assert.equal(calendarListChat.route.data.action, 'google_calendar_list');
  assert.match(calendarListChat.text, /no hay eventos/i);
} finally {
  globalThis.fetch = originalFetch;
  if (originalSecret == null) delete process.env.N8N_WEBHOOK_SECRET;
  else process.env.N8N_WEBHOOK_SECRET = originalSecret;
  if (originalGatewaySecret == null) delete process.env.AESTER_GATEWAY_SECRET;
  else process.env.AESTER_GATEWAY_SECRET = originalGatewaySecret;
  if (originalPendingPath == null) delete process.env.AESTER_PENDING_ACTIONS_PATH;
  else process.env.AESTER_PENDING_ACTIONS_PATH = originalPendingPath;
  if (originalTracePath == null) delete process.env.AESTER_CONFIRMATION_TRACE_PATH;
  else process.env.AESTER_CONFIRMATION_TRACE_PATH = originalTracePath;
  await rm(confirmationDirectory, { recursive: true, force: true });
}

console.log('Aester n8n routing tests ok');
