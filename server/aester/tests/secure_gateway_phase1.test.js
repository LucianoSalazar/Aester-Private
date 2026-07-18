import assert from 'node:assert/strict';
import { once } from 'events';
import { createSecureGateway } from '../../secure-gateway/app.js';
import { constantTimeSecretEqual } from '../../secure-gateway/security.js';

const gatewaySecret = 'g'.repeat(48);
const telegramSecret = 't'.repeat(32);
const config = {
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

const calls = [];
const fetchImpl = async (url, options) => {
  calls.push({ url: String(url), body: JSON.parse(options.body || '{}'), redirect: options.redirect });
  if (String(url).endsWith('/api/chat')) {
    return new Response(JSON.stringify({ ok: true, text: 'Respuesta backend verificada.' }), { status: 200 });
  }
  return new Response(JSON.stringify({ ok: true, success: true, message: 'Mensaje Telegram enviado.', data: { message_id: 77 } }), { status: 200 });
};

const { app } = createSecureGateway({
  config,
  fetchImpl,
  env: { AESTER_TELEGRAM_ALLOWED_USER_IDS: '1001' },
});
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

try {
  assert.equal(constantTimeSecretEqual(gatewaySecret, gatewaySecret), true);
  assert.equal(constantTimeSecretEqual(`${gatewaySecret}x`, gatewaySecret), false);

  const update = {
    update_id: 5001,
    message: {
      message_id: 10,
      date: 1,
      chat: { id: 2002, type: 'private' },
      from: { id: 1001, is_bot: false, first_name: 'Test' },
      text: 'Revisa mi correo',
    },
  };
  const accepted = await fetch(`${base}/webhook/telegram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': telegramSecret },
    body: JSON.stringify(update),
  });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).accepted, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/api\/chat$/);
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(calls[0].body.user_id, 'luciano-local');
  assert.equal(calls[0].body.channel_user_id, '1001');
  assert.match(calls[1].url, /\/webhook\/aester-action$/);
  assert.equal(calls[1].body.action, 'send_telegram_message');
  assert.equal(calls[1].body.parameters.chatId, '2002');

  const internal = await fetch(`${base}/internal/n8n/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aester-Secret': gatewaySecret },
    body: JSON.stringify({ request_id: 'test-action-1', action: 'weather_request', parameters: { location: 'Santiago' }, confirmed: false }),
  });
  assert.equal(internal.status, 200);
  assert.equal((await internal.json()).success, true);
  assert.equal(calls.at(-1).redirect, 'manual');

  const hiddenEditor = await fetch(`${base}/rest/workflows`);
  assert.equal(hiddenEditor.status, 404);
  console.log('secure gateway phase 1 tests ok');
} finally {
  server.close();
}
