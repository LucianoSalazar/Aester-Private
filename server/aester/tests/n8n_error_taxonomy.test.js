import assert from 'node:assert/strict';
import { callN8nAction, classifyN8nError } from '../n8n-client.js';
import { runTool } from '../tools.js';

function response(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}

assert.equal(classifyN8nError('gmail_draft', 503, { error: { code: 'INTEGRATION_NOT_CONFIGURED' } }), 'AUTH_REQUIRED');
assert.equal(classifyN8nError('weather_request', 503, { error: { code: 'INTEGRATION_NOT_CONFIGURED' } }), 'PROVIDER_ERROR');
assert.equal(classifyN8nError('weather_request', 504, { code: 'N8N_TIMEOUT' }), 'N8N_TIMEOUT');
assert.equal(classifyN8nError('gmail_draft', 502, { code: 'N8N_UNAVAILABLE' }), 'N8N_UNAVAILABLE');
assert.equal(classifyN8nError('gmail_draft', 400, { error: { code: 'BAD_REQUEST' } }), 'INVALID_PARAMETERS');
assert.equal(classifyN8nError('gmail_draft', 409, { code: 'DUPLICATE_TURN_ID' }), 'DUPLICATE_ACTION');

const base = { to: 'test@example.com', subject: 'Taxonomia', message: 'contenido', confirmed: true };
let dispatchedBody = null;
const success = await callN8nAction('gmail_draft', base, {
  requestId: 'taxonomy-success',
  confirmed: true,
  fetchImpl: async (_url, options) => {
    dispatchedBody = JSON.parse(options.body);
    return response(200, { success: true, data: { draftId: 'draft-test' } });
  },
});
assert.equal(success.ok, true);
assert.equal(success.data.draftId, 'draft-test');
assert.equal(dispatchedBody.confirmed, true);
assert.deepEqual(dispatchedBody.parameters, { to: 'test@example.com', subject: 'Taxonomia', message: 'contenido' });
assert.equal(Object.hasOwn(dispatchedBody, 'params'), false);

const missingDraftId = await callN8nAction('gmail_draft', base, {
  requestId: 'taxonomy-missing-id',
  confirmed: true,
  fetchImpl: async () => response(200, { success: true, data: {} }),
});
assert.equal(missingDraftId.ok, false);
assert.equal(missingDraftId.error_type, 'PROVIDER_ERROR');
assert.equal(missingDraftId.error.code, 'MISSING_DRAFT_ID');

const auth = await callN8nAction('gmail_draft', base, {
  requestId: 'taxonomy-auth',
  confirmed: true,
  fetchImpl: async () => response(503, { success: false, error: { code: 'INTEGRATION_NOT_CONFIGURED' } }),
});
assert.equal(auth.error_type, 'AUTH_REQUIRED');

const unavailable = await callN8nAction('gmail_draft', base, {
  requestId: 'taxonomy-offline',
  confirmed: true,
  fetchImpl: async () => {
    const error = new Error('connection refused');
    error.code = 'ECONNREFUSED';
    throw error;
  },
});
assert.equal(unavailable.error_type, 'N8N_UNAVAILABLE');

const originalFetch = globalThis.fetch;
const originalGatewaySecret = process.env.AESTER_GATEWAY_SECRET;
try {
  process.env.AESTER_GATEWAY_SECRET = 'taxonomy-provider-secret';
  globalThis.fetch = async () => response(503, {
    success: false,
    action: 'weather_request',
    error: { code: 'INTEGRATION_NOT_CONFIGURED', details: 'provider offline in controlled test' },
  });
  const providerDown = await runTool({
    kind: 'n8n_action',
    data: { action: 'weather_request', payload: { location: 'Santiago', weather_mode: 'current' } },
  });
  assert.equal(providerDown.ok, false);
  assert.equal(providerDown.error_type, 'PROVIDER_ERROR');
  assert.match(providerDown.message, /proveedor no respondio correctamente/i);
  assert.doesNotMatch(providerDown.message, /motor local|cerebro local/i);
} finally {
  globalThis.fetch = originalFetch;
  if (originalGatewaySecret == null) delete process.env.AESTER_GATEWAY_SECRET;
  else process.env.AESTER_GATEWAY_SECRET = originalGatewaySecret;
}

console.log('n8n error taxonomy tests ok');
