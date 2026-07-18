import assert from 'node:assert/strict';
import { once } from 'events';
import { createSecureGateway } from '../../secure-gateway/app.js';

const gatewaySecret = 'g'.repeat(48);
const telegramSecret = 't'.repeat(32);

const baseConfig = {
  host: '127.0.0.1',
  port: 8787,
  gatewaySecret,
  telegramSecret,
  allowedUserIds: new Set(['1001']),
  allowedChatIds: new Set(['2002']),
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

function update(updateId, { userId = 1001, chatId = 2002, text = 'Revisa mi correo' } = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: 1,
      chat: { id: chatId, type: 'private' },
      from: { id: userId, is_bot: false, first_name: 'Negative Test' },
      text,
    },
  };
}

async function withGateway(run) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body || '{}'), headers: options.headers, redirect: options.redirect });
    if (String(url).endsWith('/api/chat')) {
      return new Response(JSON.stringify({ ok: true, text: 'Respuesta controlada.' }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, success: true, data: { message_id: 99 } }), { status: 200 });
  };
  const { app } = createSecureGateway({ config: { ...baseConfig }, fetchImpl });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run({ base, calls });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const originalInfo = console.info;
console.info = () => {};

try {
  await withGateway(async ({ base, calls }) => {
    for (const route of ['/internal/n8n/action', '/internal/google']) {
      const withoutSecret = await postJson(`${base}${route}`, {});
      assert.equal(withoutSecret.status, 401, `${route} accepted a missing secret`);
      const wrongSecret = await postJson(`${base}${route}`, {}, { 'X-Aester-Secret': 'wrong-secret' });
      assert.equal(wrongSecret.status, 401, `${route} accepted a wrong secret`);
      const throughProxy = await postJson(`${base}${route}`, {}, {
        'X-Aester-Secret': gatewaySecret,
        'X-Forwarded-For': '203.0.113.10',
      });
      assert.equal(throughProxy.status, 403, `${route} accepted a proxied internal request`);
    }
    assert.equal(calls.length, 0);

    for (const suppliedSecret of ['', 'wrong-secret']) {
      const response = await postJson(`${base}/webhook/telegram`, update(100), suppliedSecret
        ? { 'X-Telegram-Bot-Api-Secret-Token': suppliedSecret }
        : {});
      assert.equal(response.status, 401, 'Telegram accepted an invalid webhook secret');
    }
    assert.equal(calls.length, 0);

    const blockedUser = await postJson(`${base}/webhook/telegram`, update(101, { userId: 9999 }), {
      'X-Telegram-Bot-Api-Secret-Token': telegramSecret,
    });
    assert.equal(blockedUser.status, 403);
    const blockedChat = await postJson(`${base}/webhook/telegram`, update(102, { chatId: 9999 }), {
      'X-Telegram-Bot-Api-Secret-Token': telegramSecret,
    });
    assert.equal(blockedChat.status, 403);
    assert.equal(calls.length, 0);

    const malformed = await fetch(`${base}/webhook/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': telegramSecret },
      body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).code, 'MALFORMED_JSON');

    const oversized = await postJson(`${base}/webhook/telegram`, update(103, { text: 'x'.repeat(270_000) }), {
      'X-Telegram-Bot-Api-Secret-Token': telegramSecret,
    });
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).code, 'PAYLOAD_TOO_LARGE');
    assert.equal(calls.length, 0);

    const ssrfAction = await postJson(`${base}/internal/n8n/action`, {
      request_id: 'ssrf-action-1',
      action: 'weather_request',
      parameters: { url: 'http://127.0.0.1:5678/rest/workflows' },
    }, { 'X-Aester-Secret': gatewaySecret });
    assert.equal(ssrfAction.status, 400);
    assert.equal((await ssrfAction.json()).code, 'SSRF_URL_FIELD_REJECTED');

    const ssrfGoogle = await postJson(`${base}/internal/google`, {
      operation: 'drive_list',
      query: '',
      limit: 10,
      url: 'http://169.254.169.254/latest/meta-data',
    }, { 'X-Aester-Secret': gatewaySecret });
    assert.equal(ssrfGoogle.status, 400);
    assert.equal((await ssrfGoogle.json()).code, 'INVALID_GOOGLE_PAYLOAD');
    assert.equal(calls.length, 0);
  });

  await withGateway(async ({ base, calls }) => {
    const headers = { 'X-Telegram-Bot-Api-Secret-Token': telegramSecret };
    const first = await postJson(`${base}/webhook/telegram`, update(5001), headers);
    assert.equal(first.status, 200);
    assert.equal(calls.length, 2);
    const duplicate = await postJson(`${base}/webhook/telegram`, update(5001), headers);
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).code, 'DUPLICATE_UPDATE_ID');
    assert.equal(calls.length, 2, 'duplicate update reached a downstream service');

    const action = {
      turn_id: 'same-turn-1',
      action: 'weather_request',
      parameters: { location: 'Santiago' },
    };
    const firstAction = await postJson(`${base}/internal/n8n/action`, action, { 'X-Aester-Secret': gatewaySecret });
    assert.equal(firstAction.status, 200);
    const callsAfterFirst = calls.length;
    const duplicateAction = await postJson(`${base}/internal/n8n/action`, action, { 'X-Aester-Secret': gatewaySecret });
    assert.equal(duplicateAction.status, 409);
    assert.equal((await duplicateAction.json()).code, 'DUPLICATE_TURN_ID');
    assert.equal(calls.length, callsAfterFirst, 'duplicate turn reached n8n');
  });

  await withGateway(async ({ base, calls }) => {
    const headers = { 'X-Telegram-Bot-Api-Secret-Token': telegramSecret };
    for (let index = 1; index <= 20; index += 1) {
      const accepted = await postJson(`${base}/webhook/telegram`, update(7000 + index), headers);
      assert.equal(accepted.status, 200, `request ${index} was unexpectedly blocked`);
    }
    const limited = await postJson(`${base}/webhook/telegram`, update(7021), headers);
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).code, 'RATE_LIMITED');
    assert.equal(calls.length, 40, 'rate-limited request reached a downstream service');
  });
} finally {
  console.info = originalInfo;
}

console.log('secure gateway phase 4 negative tests ok: secrets, allowlists, malformed/oversized payloads, SSRF, idempotency and rate limit');
