import assert from 'node:assert/strict';
import { once } from 'events';
import { createSecureGateway } from '../../secure-gateway/app.js';
import {
  callCloudBridge,
  googleBridgeCircuitStatus,
  resetGoogleBridgeCircuit,
} from '../google-workspace/google-cloud-sync.js';

const secret = 's'.repeat(48);
const forwarded = [];
const config = {
  host: '127.0.0.1', port: 8787, gatewaySecret: secret, telegramSecret: 't'.repeat(32),
  allowedUserIds: new Set(['1']), allowedChatIds: new Set(['1']), rateLimit: 20,
  rateWindowMs: 60_000, idempotencyTtlMs: 600_000,
  backendUrl: 'http://127.0.0.1:9999',
  n8nActionUrl: 'http://127.0.0.1:5678/webhook/aester-action',
  n8nGoogleUrl: 'http://127.0.0.1:5678/webhook/aester-google-workspace-cloud-bridge',
  backendTimeoutMs: 1000, n8nTimeoutMs: 1000, googleTimeoutMs: 1000,
};

const fetchImpl = async (url, options) => {
  forwarded.push({ url: String(url), redirect: options.redirect, headers: options.headers, body: JSON.parse(options.body) });
  return new Response(JSON.stringify({ ok: true, events: [] }), { status: 200 });
};
const { app } = createSecureGateway({ config, fetchImpl });
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const valid = await fetch(`${base}/internal/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aester-Secret': secret },
    body: JSON.stringify({ operation: 'calendar_list', timeMin: '2026-07-14T00:00:00.000Z', timeMax: '2026-07-15T00:00:00.000Z' }),
  });
  assert.equal(valid.status, 200);
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].redirect, 'manual');
  assert.match(forwarded[0].url, /aester-google-workspace-cloud-bridge$/);
  assert.equal('X-Aester-Secret' in forwarded[0].headers, false);

  const ssrf = await fetch(`${base}/internal/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aester-Secret': secret },
    body: JSON.stringify({ operation: 'drive_list', query: '', limit: 5, url: 'http://127.0.0.1:80/private' }),
  });
  assert.equal(ssrf.status, 400);
  assert.equal(forwarded.length, 1);

  resetGoogleBridgeCircuit();
  let attempts = 0;
  const failingFetch = async () => { attempts += 1; throw new Error('simulated upstream failure'); };
  for (let index = 0; index < 3; index += 1) {
    await assert.rejects(callCloudBridge({ operation: 'calendar_list', timeMin: '2026-07-14T00:00:00.000Z', timeMax: '2026-07-15T00:00:00.000Z' }, {
      fetchImpl: failingFetch, secret, timeoutMs: 100, now: () => 1000,
    }));
  }
  assert.equal(googleBridgeCircuitStatus(1000).open, true);
  await assert.rejects(callCloudBridge({ operation: 'calendar_list' }, {
    fetchImpl: failingFetch, secret, timeoutMs: 100, now: () => 1000,
  }), /temporalmente pausado/i);
  assert.equal(attempts, 3);
  resetGoogleBridgeCircuit();
  console.log('secure gateway phase 3 tests ok');
} finally {
  server.close();
}
