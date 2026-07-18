import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { listTools } from '../server/aester/actions/tool_registry.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'integrations', 'n8n_main_orchestrator.json');
const workflow = JSON.parse(fs.readFileSync(target, 'utf8'));
const PREFIX = 'Action API - ';

function uuidFor(name) {
  const hex = crypto.createHash('sha256').update(`aester:${name}`).digest('hex').slice(0, 32).split('');
  hex[12] = '4';
  hex[16] = ['8', '9', 'a', 'b'][parseInt(hex[16], 16) % 4];
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

function node(name, type, position, parameters, extras = {}) {
  return { parameters, name: `${PREFIX}${name}`, type, typeVersion: extras.typeVersion || 2, position, id: uuidFor(name), ...extras };
}

const enabledLocalActions = [...new Set(listTools().filter((tool) => tool.enabled).flatMap((tool) => [
  tool.action,
  ...(tool.aliases || []).filter((alias) => /^[a-z][a-z0-9_.-]+$/.test(alias)),
]))].sort();
const localActionsLiteral = JSON.stringify(enabledLocalActions);
const telegramCredential = workflow.nodes
  .map((item) => item.credentials?.telegramApi)
  .find(Boolean);

// Telegram entra exclusivamente por Aester Secure Gateway. El trigger visual se
// conserva como referencia y rollback, pero nunca registra un webhook directo.
for (const item of workflow.nodes) {
  if (item.name === 'Telegram Trigger') item.disabled = true;
}
delete workflow.connections?.['Telegram Trigger'];

const prepareCode = `const input = $input.first()?.json || {};
const body = input.body && typeof input.body === 'object' ? input.body : input;
const startedAt = Date.now();
const requestId = String(body.request_id || '').trim();
const originalAction = String(body.action || '').trim();
const aliases = { spotify_action: 'open_spotify_search', youtube_action: 'open_youtube_search', word_document: 'create_word_document' };
const action = aliases[originalAction] || originalAction;
const localActions = new Set(${localActionsLiteral});
const googleOperations = { gmail_draft: 'gmail_create_draft', gmail_list: 'gmail_list', google_docs_create: 'docs_create_live', google_docs_trash: 'docs_trash', google_calendar_create: 'calendar_create', google_calendar_list: 'calendar_list', google_calendar_delete: 'calendar_delete', google_drive_list: 'drive_list', google_drive_create_temp: 'drive_upload_text', google_drive_trash: 'drive_trash' };
const sensitive = new Set(['send_telegram_message', 'gmail_draft', 'google_docs_create', 'google_docs_trash', 'google_calendar_create', 'google_calendar_delete', 'google_drive_create_temp', 'google_drive_trash']);
const synthetic = (status, code, details, data = {}) => [{ json: { ...body, action, original_action: originalAction, request_id: requestId, parameters, startedAt, _routeIndex: 4, _synthetic: { ok: status === 200, http_status: status, request_id: requestId, success: status === 200, action: originalAction || action || 'missing', message: details, data: status === 200 ? data : null, error: code ? { code, details } : null, execution_time_ms: Date.now() - startedAt } } }];

let parameters = {};
if (Object.prototype.hasOwnProperty.call(body, 'parameters')) parameters = body.parameters;
else if (Object.prototype.hasOwnProperty.call(body, 'params')) parameters = body.params;
else if (Object.prototype.hasOwnProperty.call(body, 'payload')) parameters = body.payload;
if (parameters === null || typeof parameters !== 'object' || Array.isArray(parameters)) return synthetic(400, 'BAD_REQUEST', 'parameters debe ser un objeto JSON');
if (!action) return synthetic(400, 'BAD_REQUEST', 'No se proveyo una accion');

const known = action === 'weather_request' || action === 'send_telegram_message' || Object.prototype.hasOwnProperty.call(googleOperations, action) || localActions.has(action);
if (!known) return synthetic(404, 'UNKNOWN_ACTION', 'La accion no existe en el registro de herramientas de Aester');
const dryRun = body.dryRun === true || body.dry_run === true || parameters.dryRun === true || parameters.dry_run === true;
if (dryRun && !localActions.has(action)) return synthetic(200, null, 'Simulacion validada sin efectos secundarios', { state: 'dry_run', opened: false, executed: false, parameters });

if (sensitive.has(action) && body.confirmed !== true) {
  return synthetic(409, 'CONFIRMATION_REQUIRED', 'Se requiere confirmed booleano true', { preview: { action: originalAction || action, parameters } });
}
if (action === 'send_telegram_message' && (!parameters.chatId || !(parameters.text || parameters.message))) return synthetic(400, 'BAD_REQUEST', 'Telegram requiere chatId y text');
if (action === 'gmail_draft' && (!parameters.to || !parameters.subject || !(parameters.message || parameters.body))) return synthetic(400, 'BAD_REQUEST', 'gmail_draft requiere to, subject y message');
if (action === 'google_docs_create' && !parameters.title) return synthetic(400, 'BAD_REQUEST', 'google_docs_create requiere title');
if (action === 'google_docs_trash' && !parameters.fileId) return synthetic(400, 'BAD_REQUEST', 'google_docs_trash requiere fileId');
if (action === 'google_calendar_create' && (!parameters.start || !parameters.end)) return synthetic(400, 'BAD_REQUEST', 'google_calendar_create requiere start y end');
if (action === 'google_calendar_delete' && !parameters.eventId) return synthetic(400, 'BAD_REQUEST', 'google_calendar_delete requiere eventId');
if (action === 'google_drive_create_temp' && (!parameters.parentId || !parameters.fileName || typeof parameters.content !== 'string')) return synthetic(400, 'BAD_REQUEST', 'google_drive_create_temp requiere parentId, fileName y content');
if (action === 'google_drive_trash' && !parameters.fileId) return synthetic(400, 'BAD_REQUEST', 'google_drive_trash requiere fileId');

const stable = (value) => Array.isArray(value) ? value.map(stable) : (value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])) : value);
const fingerprint = JSON.stringify(stable({ action, parameters }));
if (requestId && sensitive.has(action)) {
  const state = $getWorkflowStaticData('global');
  state.actionIdempotency = state.actionIdempotency || {};
  const cached = state.actionIdempotency[requestId];
  if (cached && Date.now() - cached.createdAt < 600000) {
    if (cached.fingerprint !== fingerprint) return synthetic(409, 'IDEMPOTENCY_CONFLICT', 'request_id ya fue utilizado con otros parametros');
    return synthetic(cached.response.http_status || 200, null, 'Resultado idempotente reutilizado', { ...cached.response.data, idempotent_replay: true });
  }
}

let routeIndex = 3;
if (action === 'send_telegram_message') routeIndex = 0;
else if (action === 'weather_request') routeIndex = 1;
else if (googleOperations[action]) routeIndex = 2;
return [{ json: { ...body, action, original_action: originalAction, request_id: requestId, parameters, confirmed: body.confirmed === true, startedAt, fingerprint, upstream_operation: googleOperations[action] || '', _routeIndex: routeIndex } }];`;

const normalizeWeatherCode = `const req = $node['${PREFIX}Prepare Request'].json;
const location = $node['${PREFIX}Weather Geocode'].json?.results?.[0] || {};
let res = $input.first()?.json || {};
const errorText = String(res.error?.message || res.message || '');
if (res.error || /timeout|timed out|ETIMEDOUT/i.test(errorText)) return [{ json: { http_status: /timeout|timed out|ETIMEDOUT/i.test(errorText) ? 504 : 503, request_id: req.request_id, success: false, action: req.original_action || req.action, message: 'No fue posible obtener el clima', data: {}, error: { code: /timeout|timed out|ETIMEDOUT/i.test(errorText) ? 'UPSTREAM_TIMEOUT' : 'INTEGRATION_NOT_CONFIGURED', details: errorText }, execution_time_ms: Date.now() - req.startedAt } }];
if (res.data && typeof res.data === 'string') { try { res = JSON.parse(res.data); } catch {} }
return [{ json: { http_status: 200, request_id: req.request_id, success: true, action: req.original_action || req.action, message: 'Clima obtenido', data: { location: { name: location.name || '', country: location.country || '', latitude: location.latitude, longitude: location.longitude }, weather: res }, error: null, execution_time_ms: Date.now() - req.startedAt } }];`;

const normalizeLocalCode = `const req = $node['${PREFIX}Prepare Request'].json;
let res = $input.first()?.json || {};
const errorText = String(res.error?.message || res.message || '');
if (res.error && /ECONNREFUSED|connect/i.test(errorText)) return [{ json: { http_status: 502, request_id: req.request_id, success: false, action: req.original_action || req.action, message: 'El ejecutor local de Aester no esta disponible', data: {}, error: { code: 'LOCAL_BACKEND_UNAVAILABLE', details: 'No fue posible conectar con localhost:9999' }, execution_time_ms: Date.now() - req.startedAt } }];
if (res.error && /timeout|ETIMEDOUT/i.test(errorText)) return [{ json: { http_status: 504, request_id: req.request_id, success: false, action: req.original_action || req.action, message: 'El ejecutor local excedio el tiempo limite', data: {}, error: { code: 'UPSTREAM_TIMEOUT', details: errorText }, execution_time_ms: Date.now() - req.startedAt } }];
let status = Number(res.http_status) || (res.ok === false ? (res.state === 'unknown_action' ? 404 : res.state === 'confirmation_required' ? 409 : 400) : 200);
const errorCode = res.state === 'confirmation_required' ? 'CONFIRMATION_REQUIRED' : (res.error_code || 'LOCAL_ACTION_FAILED');
return [{ json: { http_status: status, request_id: req.request_id, success: res.ok !== false, action: req.original_action || req.action, message: res.message || 'Accion local procesada', data: res.result || res.data || res, error: res.ok === false ? (res.error || { code: errorCode, details: res.message }) : null, execution_time_ms: Date.now() - req.startedAt } }];`;

const normalizeGoogleCode = `const req = $node['${PREFIX}Prepare Request'].json;
const res = $input.first()?.json || {};
const errorText = String(res.error?.message || res.message || '');
const expectedResult = req.action === 'gmail_draft' ? Boolean(res.draftId) : req.action === 'gmail_list' ? Array.isArray(res.messages) : req.action === 'google_docs_create' ? Boolean(res.documentId) : req.action === 'google_docs_trash' ? res.trashed === true : req.action === 'google_calendar_create' ? Boolean(res.eventId) : req.action === 'google_calendar_list' ? Array.isArray(res.events) : req.action === 'google_calendar_delete' ? res.deleted === true : req.action === 'google_drive_list' ? Array.isArray(res.files) : req.action === 'google_drive_create_temp' ? Boolean(res.fileId) : req.action === 'google_drive_trash' ? res.trashed === true : false;
if (res.error || res.ok === false || !expectedResult) return [{ json: { ok: false, http_status: /timeout|ETIMEDOUT/i.test(errorText) ? 504 : 503, request_id: req.request_id, success: false, action: req.original_action || req.action, message: 'La integracion de Google no esta disponible', data: null, error: { code: /timeout|ETIMEDOUT/i.test(errorText) ? 'UPSTREAM_TIMEOUT' : 'INTEGRATION_NOT_CONFIGURED', details: errorText || 'La credencial o el workflow no devolvieron un identificador verificable' }, execution_time_ms: Date.now() - req.startedAt } }];
const data = req.action === 'google_docs_create'
  ? { documentId: res.documentId, fileId: res.documentId, url: res.url || (res.documentId ? \`https://docs.google.com/document/d/\${res.documentId}/edit\` : '') }
  : req.action === 'google_docs_trash'
    ? { fileId: res.fileId, trashed: res.trashed === true }
  : req.action === 'google_calendar_create'
    ? { eventId: res.eventId, url: res.htmlLink || '' }
    : req.action === 'gmail_draft'
      ? { draftId: res.draftId }
      : req.action === 'gmail_list'
        ? { messages: res.messages, count: res.count ?? res.messages.length }
        : req.action === 'google_calendar_list'
          ? { events: res.events, count: res.count ?? res.events.length }
          : req.action === 'google_drive_list'
            ? { files: res.files, count: res.count ?? res.files.length }
            : req.action === 'google_drive_create_temp'
              ? { fileId: res.fileId, url: res.webViewLink || '' }
              : req.action === 'google_drive_trash'
                ? { fileId: res.fileId, trashed: res.trashed === true }
                : { eventId: res.eventId, deleted: res.deleted === true };
return [{ json: { ok: true, http_status: 200, request_id: req.request_id, success: true, action: req.original_action || req.action, message: 'Operacion de Google completada', data, error: null, execution_time_ms: Date.now() - req.startedAt } }];`;

const normalizeTelegramCode = `const req = $node['${PREFIX}Prepare Request'].json;
const res = $input.first()?.json || {};
const failed = Boolean(res.error);
return [{ json: { http_status: failed ? 503 : 200, request_id: req.request_id, success: !failed, action: req.original_action || req.action, message: failed ? 'Telegram no esta configurado o no respondio' : 'Mensaje enviado a Telegram', data: failed ? {} : res, error: failed ? { code: 'INTEGRATION_NOT_CONFIGURED', details: String(res.error?.message || 'Telegram fallo') } : null, execution_time_ms: Date.now() - req.startedAt } }];`;

const cacheCode = `const response = $input.first()?.json || {};
const req = $node['${PREFIX}Prepare Request'].json;
if (response.success && req.request_id && req.fingerprint) {
  const state = $getWorkflowStaticData('global');
  state.actionIdempotency = state.actionIdempotency || {};
  state.actionIdempotency[req.request_id] = { createdAt: Date.now(), fingerprint: req.fingerprint, response };
  for (const [key, value] of Object.entries(state.actionIdempotency)) if (Date.now() - value.createdAt > 600000) delete state.actionIdempotency[key];
}
return [{ json: response }];`;

const nodes = [
  node('SECTION', 'n8n-nodes-base.stickyNote', [-1504, 1280], { content: '## 12. ACTION API CANONICA\nWebhook seguro para clima, herramientas locales, Telegram y Google. Conserva el orquestador visual original.', height: 720, width: 2200 }, { typeVersion: 1 }),
  node('Webhook', 'n8n-nodes-base.webhook', [-1408, 1488], { httpMethod: 'POST', path: 'aester-action', responseMode: 'responseNode', options: {} }, { typeVersion: 2.1, webhookId: '73b791bd-f77b-4b24-97d2-8129b17bfc92' }),
  node('Prepare Request', 'n8n-nodes-base.code', [-1168, 1488], { jsCode: prepareCode }),
  node('Action Switch', 'n8n-nodes-base.switch', [-928, 1488], { mode: 'expression', numberOutputs: 5, output: '={{ $json._routeIndex }}' }, { typeVersion: 3.4 }),
  node('Telegram Send', 'n8n-nodes-base.telegram', [-640, 1280], { chatId: '={{ $json.parameters.chatId }}', text: '={{ $json.parameters.text || $json.parameters.message }}', additionalFields: { appendAttribution: false } }, { typeVersion: 1.2, credentials: telegramCredential ? { telegramApi: telegramCredential } : undefined, onError: 'continueRegularOutput' }),
  node('Normalize Telegram', 'n8n-nodes-base.code', [-384, 1280], { jsCode: normalizeTelegramCode }),
  node('Weather Geocode', 'n8n-nodes-base.httpRequest', [-672, 1408], { method: 'GET', url: '={{ "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(String($json.parameters.location || "Santiago").split(",")[0].trim()) + "&count=1&language=es&format=json" }}', sendHeaders: true, headerParameters: { parameters: [{ name: 'User-Agent', value: 'Aester/1.0 local-integration' }] }, options: { timeout: 8000, response: { response: { neverError: true } } } }, { typeVersion: 4.4, onError: 'continueRegularOutput' }),
  node('Weather Location Switch', 'n8n-nodes-base.switch', [-432, 1408], { mode: 'expression', numberOutputs: 2, output: '={{ Array.isArray($json.results) && $json.results.length ? 0 : 1 }}' }, { typeVersion: 3.4 }),
  node('Weather API', 'n8n-nodes-base.httpRequest', [-192, 1360], { method: 'GET', url: '={{ "https://api.open-meteo.com/v1/forecast?latitude=" + $json.results[0].latitude + "&longitude=" + $json.results[0].longitude + "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max&forecast_days=" + Math.min(7, Math.max(1, Number($node[\'Action API - Prepare Request\'].json.parameters.forecast_days || 1))) + "&timezone=auto" }}', sendHeaders: true, headerParameters: { parameters: [{ name: 'User-Agent', value: 'Aester/1.0 local-integration' }] }, options: { timeout: 8000, response: { response: { neverError: true } } } }, { typeVersion: 4.4, onError: 'continueRegularOutput' }),
  node('Weather Location Error', 'n8n-nodes-base.code', [-192, 1456], { jsCode: `const req = $node['${PREFIX}Prepare Request'].json; const input = $input.first()?.json || {}; const text = String(input.error?.message || input.message || ''); const upstream = Boolean(input.error); const timeout = /timeout|ETIMEDOUT/i.test(text); return [{ json: { http_status: upstream ? (timeout ? 504 : 503) : 400, request_id: req.request_id, success: false, action: req.original_action || req.action, message: upstream ? 'El proveedor de clima no respondio correctamente' : 'No se encontro la ubicacion solicitada', data: {}, error: { code: upstream ? (timeout ? 'UPSTREAM_TIMEOUT' : 'INTEGRATION_NOT_CONFIGURED') : 'BAD_REQUEST', details: upstream ? text : 'location no produjo resultados' }, execution_time_ms: Date.now() - req.startedAt } }];` }),
  node('Normalize Weather', 'n8n-nodes-base.code', [48, 1360], { jsCode: normalizeWeatherCode }),
  node('Google Bridge', 'n8n-nodes-base.httpRequest', [-640, 1536], { method: 'POST', url: 'http://127.0.0.1:5678/webhook/aester-google-workspace-cloud-bridge', sendBody: true, specifyBody: 'json', jsonBody: '={{ ({ operation: $json.upstream_operation, ...$json.parameters }) }}', options: { timeout: 10000, response: { response: { neverError: true, responseFormat: 'json' } } } }, { typeVersion: 4.4, onError: 'continueRegularOutput' }),
  node('Normalize Google', 'n8n-nodes-base.code', [-384, 1536], { jsCode: normalizeGoogleCode }),
  node('Backend Local Action', 'n8n-nodes-base.httpRequest', [-640, 1664], { method: 'POST', url: 'http://localhost:9999/api/actions', sendBody: true, specifyBody: 'json', jsonBody: '={{ ({ request_id: $json.request_id, action: $json.action, parameters: $json.parameters, confirmed: $json.confirmed }) }}', options: { timeout: 5000, response: { response: { neverError: true, responseFormat: 'json' } } } }, { typeVersion: 4.4, onError: 'continueRegularOutput' }),
  node('Normalize Local Action', 'n8n-nodes-base.code', [-384, 1664], { jsCode: normalizeLocalCode }),
  node('Synthetic Response', 'n8n-nodes-base.code', [-640, 1792], { jsCode: 'return [{ json: $json._synthetic }];' }),
  node('Cache External Result', 'n8n-nodes-base.code', [-128, 1408], { jsCode: cacheCode }),
  node('Response Status Switch', 'n8n-nodes-base.switch', [128, 1536], { mode: 'expression', numberOutputs: 7, output: '={{ $json.http_status === 400 ? 1 : ($json.http_status === 404 ? 2 : ($json.http_status === 409 ? 3 : ($json.http_status === 502 ? 4 : ($json.http_status === 503 ? 5 : ($json.http_status === 504 ? 6 : 0))))) }}' }, { typeVersion: 3.4 }),
  ...[200, 400, 404, 409, 502, 503, 504].map((status, index) => node(`Respond ${status}`, 'n8n-nodes-base.respondToWebhook', [416, 1280 + index * 96], { respondWith: 'text', responseBody: '={{ JSON.stringify($json) }}', options: { responseCode: status, responseHeaders: { entries: [{ name: 'Content-Type', value: 'application/json' }] } } }, { typeVersion: 1.5 })),
];

workflow.nodes = workflow.nodes.filter((item) => !item.name.startsWith(PREFIX)).concat(nodes);
for (const key of Object.keys(workflow.connections || {})) if (key.startsWith(PREFIX)) delete workflow.connections[key];
const n = (name) => `${PREFIX}${name}`;
const link = (name, index = 0) => ({ node: n(name), type: 'main', index });
workflow.connections[n('Webhook')] = { main: [[link('Prepare Request')]] };
workflow.connections[n('Prepare Request')] = { main: [[link('Action Switch')]] };
workflow.connections[n('Action Switch')] = { main: [[link('Telegram Send')], [link('Weather Geocode')], [link('Google Bridge')], [link('Backend Local Action')], [link('Synthetic Response')]] };
workflow.connections[n('Telegram Send')] = { main: [[link('Normalize Telegram')]] };
workflow.connections[n('Normalize Telegram')] = { main: [[link('Cache External Result')]] };
workflow.connections[n('Weather Geocode')] = { main: [[link('Weather Location Switch')]] };
workflow.connections[n('Weather Location Switch')] = { main: [[link('Weather API')], [link('Weather Location Error')]] };
workflow.connections[n('Weather API')] = { main: [[link('Normalize Weather')]] };
workflow.connections[n('Weather Location Error')] = { main: [[link('Response Status Switch')]] };
workflow.connections[n('Normalize Weather')] = { main: [[link('Response Status Switch')]] };
workflow.connections[n('Google Bridge')] = { main: [[link('Normalize Google')]] };
workflow.connections[n('Normalize Google')] = { main: [[link('Cache External Result')]] };
workflow.connections[n('Backend Local Action')] = { main: [[link('Normalize Local Action')]] };
workflow.connections[n('Normalize Local Action')] = { main: [[link('Response Status Switch')]] };
workflow.connections[n('Synthetic Response')] = { main: [[link('Response Status Switch')]] };
workflow.connections[n('Cache External Result')] = { main: [[link('Response Status Switch')]] };
workflow.connections[n('Response Status Switch')] = { main: [200, 400, 404, 409, 502, 503, 504].map((status) => [link(`Respond ${status}`)]) };

workflow.id = 'AesterMainOrchestrator_344674767d';
workflow.name = 'Aester Main Orchestrator';
workflow.description = 'Orquestador canonico de Aester: Telegram, cerebro, integraciones y Action API segura.';
workflow.active = false;
workflow.settings = { ...(workflow.settings || {}), executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'all', saveManualExecutions: false };
workflow.meta = { ...(workflow.meta || {}), aesterCanonicalOrchestrator: true, localActionAllowlist: enabledLocalActions };
delete workflow.activeVersionId;
delete workflow.versionId;

fs.writeFileSync(target, `${JSON.stringify(workflow, null, 2)}\n`, 'utf8');
console.log(`Generated ${target}`);
console.log(`Canonical workflow: ${workflow.name} (${workflow.id})`);
console.log(`Enabled local actions: ${enabledLocalActions.join(', ')}`);
