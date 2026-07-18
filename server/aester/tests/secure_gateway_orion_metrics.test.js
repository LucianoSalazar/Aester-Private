import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createSecureGateway } from '../../secure-gateway/app.js';

const config = {
  host: '127.0.0.1',
  port: 8787,
  gatewaySecret: 'g'.repeat(48),
  telegramSecret: 't'.repeat(32),
  allowedUserIds: new Set(['1']),
  allowedChatIds: new Set(['1']),
  rateLimit: 20,
  rateWindowMs: 60_000,
  idempotencyTtlMs: 600_000,
  backendUrl: 'http://127.0.0.1:9999',
  n8nActionUrl: 'http://127.0.0.1:5678/webhook/aester-action',
  n8nGoogleUrl: 'http://127.0.0.1:5678/webhook/aester-google-workspace-cloud-bridge',
  backendTimeoutMs: 1000,
  n8nTimeoutMs: 1000,
  googleTimeoutMs: 1000,
};

const fetchImpl = async () => new Response(JSON.stringify({ ok: true, success: true }), { status: 200 });
const { app } = createSecureGateway({ config, fetchImpl });
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
const internalHeaders = { 'Content-Type': 'application/json', 'X-Aester-Secret': config.gatewaySecret };

try {
  const canonical = await fetch(`${base}/internal/n8n/action`, {
    method: 'POST',
    headers: internalHeaders,
    body: JSON.stringify({ request_id: 'orion-metric-action', action: 'weather_request', parameters: { location: 'Santiago' } }),
  });
  assert.equal(canonical.status, 200);

  const google = await fetch(`${base}/internal/google`, {
    method: 'POST',
    headers: internalHeaders,
    body: JSON.stringify({ operation: 'drive_list', query: '', limit: 1 }),
  });
  assert.equal(google.status, 200);

  assert.equal((await fetch(`${base}/not-exposed`)).status, 404);

  const response = await fetch(`${base}/internal/status`, { headers: { 'X-Aester-Secret': config.gatewaySecret } });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.stats, {
    accepted: 2,
    rejected: 1,
    duplicates: 0,
    rateLimited: 0,
    downstreamErrors: 0,
    canonicalAccepted: 1,
    googleAccepted: 1,
    telegramAccepted: 0,
  });

  const unauthorized = await fetch(`${base}/internal/status`);
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).code, 'INVALID_AESTER_SECRET');
  console.log('secure gateway Orion metrics tests ok');
} finally {
  server.close();
}
