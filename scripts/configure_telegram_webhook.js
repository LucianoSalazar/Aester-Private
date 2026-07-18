const publicBaseUrl = String(process.argv[2] || process.env.AESTER_PUBLIC_URL || '').trim().replace(/\/+$/, '');
const botToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const webhookSecret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

function fail(message) {
  console.error(JSON.stringify({ ok: false, error: message }));
  process.exit(1);
}

let publicUrl;
try {
  publicUrl = new URL(publicBaseUrl);
} catch {
  fail('public_url_invalid');
}

if (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password || publicUrl.search || publicUrl.hash) {
  fail('public_url_must_be_plain_https');
}
if (!botToken || !/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(botToken)) fail('telegram_bot_token_missing');
if (!webhookSecret || !/^[A-Za-z0-9_-]{16,256}$/.test(webhookSecret)) fail('telegram_webhook_secret_missing');

const webhookUrl = `${publicBaseUrl}/webhook/telegram`;
const apiBase = `https://api.telegram.org/bot${botToken}`;

async function telegram(method, body) {
  const response = await fetch(`${apiBase}/${method}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status >= 300 && response.status < 400) fail('telegram_redirect_rejected');
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok !== true) fail(`telegram_${method}_failed`);
  return payload.result;
}

await telegram('setWebhook', {
  url: webhookUrl,
  secret_token: webhookSecret,
  allowed_updates: ['message'],
  drop_pending_updates: false,
  max_connections: 10,
});

const info = await telegram('getWebhookInfo');
if (String(info?.url || '').replace(/\/+$/, '') !== webhookUrl) fail('telegram_webhook_verification_failed');

console.log(JSON.stringify({
  ok: true,
  webhook_path: '/webhook/telegram',
  has_custom_certificate: Boolean(info?.has_custom_certificate),
  pending_update_count: Number(info?.pending_update_count || 0),
  last_error_present: Boolean(info?.last_error_message),
}));
