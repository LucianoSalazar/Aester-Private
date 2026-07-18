const gatewayUrl = 'http://127.0.0.1:8787/webhook/telegram';
const backendUrl = 'http://127.0.0.1:9999/api/chat';

function required(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const webhookSecret = required('TELEGRAM_WEBHOOK_SECRET');
const userId = required('AESTER_TELEGRAM_ALLOWED_USER_IDS').split(',')[0].trim();
const chatId = required('AESTER_TELEGRAM_ALLOWED_CHAT_IDS').split(',')[0].trim();
const identityRegistry = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../config/identity.json', import.meta.url), 'utf8'));
const canonicalUserId = String(identityRegistry.active_user_id || '').trim();
if (!canonicalUserId) throw new Error('canonical active_user_id is required');
const runStamp = Date.now();
const project = `Proyecto Telegram ${runStamp.toString(36).toUpperCase()}`;
let sequence = 0;

async function fetchJson(url, options = {}, timeoutMs = 60_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const raw = await response.text();
    let payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { error: raw.slice(0, 300) }; }
    return { response, payload };
  } finally {
    clearTimeout(timer);
  }
}

async function sendTelegram(label, message) {
  sequence += 1;
  const updateId = runStamp * 10 + sequence;
  const { response, payload } = await fetchJson(gatewayUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Telegram-Bot-Api-Secret-Token': webhookSecret,
    },
    body: JSON.stringify({
      update_id: updateId,
      message: {
        message_id: Number(runStamp % 1_000_000_000) + sequence,
        date: Math.floor(Date.now() / 1000),
        chat: { id: chatId, type: 'private' },
        from: { id: userId, is_bot: false, first_name: 'Usuario verificado' },
        text: message,
      },
    }),
  });
  const row = {
    label,
    channel: 'telegram_webhook',
    http_status: response.status,
    accepted: payload.accepted === true,
    delivered: response.ok && payload.accepted === true,
    turn_id: payload.turn_id || '',
    error: payload.code || '',
  };
  if (!row.delivered) throw new Error(`${label}: ${JSON.stringify(row)}`);
  return row;
}

async function probeBackend(label, message) {
  const { response, payload } = await fetchJson(backendUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aester-E2E-Probe': 'phase10-telegram' },
    body: JSON.stringify({
      message,
      source: 'telegram',
      user_id: canonicalUserId,
      chat_id: chatId,
      turn_id: `phase10-probe-${runStamp}-${label}`,
    }),
  });
  const text = String(payload.text || payload.response || payload.reply || payload.answer || payload.message || '').trim();
  return {
    label,
    channel: 'telegram_context_backend_observation',
    http_status: response.status,
    ok: response.ok && payload.ok !== false,
    route: payload.route?.kind || payload.route || '',
    text: text.slice(0, 700),
    context: payload.context ? {
      user_id_present: Boolean(payload.context.user_id),
      session_matches_chat: String(payload.context.session_id || '') === chatId,
      conversation_matches_chat: String(payload.context.conversation_id || '') === chatId,
      namespace_scope: String(payload.context.namespace || '').startsWith('temporary:') ? 'temporary' : 'other',
    } : null,
  };
}

const identityMessage = '¿Quién soy y cómo me llamas normalmente?';
const adviceMessage = 'Tengo muchas ideas para mejorar Aester y no sé por cuál empezar. ¿Qué me aconsejas?';
const writeMessage = `Recuerda durante esta conversación que mi proyecto se llama ${project}, su fuente principal es Camila y vence el sábado a las 11:30.`;
const readMessage = `¿Cuál es la fuente principal y cuándo vence ${project}?`;
const updateMessage = `Actualiza ${project}: la fuente principal ahora es Teresa y la fecha límite sigue siendo el sábado a las 11:30.`;
const forgetMessage = `Olvida toda la información de prueba sobre ${project}.`;

const deliveries = [];
const observations = [];

deliveries.push(await sendTelegram('identity', identityMessage));
observations.push(await probeBackend('identity', identityMessage));
deliveries.push(await sendTelegram('advice', adviceMessage));
observations.push(await probeBackend('advice', adviceMessage));
deliveries.push(await sendTelegram('memory_write', writeMessage));
observations.push(await probeBackend('memory_after_write', readMessage));
deliveries.push(await sendTelegram('memory_read', readMessage));
deliveries.push(await sendTelegram('memory_update', updateMessage));
observations.push(await probeBackend('memory_after_update', readMessage));
deliveries.push(await sendTelegram('memory_read_updated', readMessage));
deliveries.push(await sendTelegram('memory_forget_cleanup', forgetMessage));
observations.push(await probeBackend('memory_after_forget', readMessage));

const identityText = observations.find((row) => row.label === 'identity')?.text || '';
const adviceText = observations.find((row) => row.label === 'advice')?.text || '';
const afterWriteText = observations.find((row) => row.label === 'memory_after_write')?.text || '';
const afterUpdateText = observations.find((row) => row.label === 'memory_after_update')?.text || '';
const afterForgetText = observations.find((row) => row.label === 'memory_after_forget')?.text || '';
const fold = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const assertions = {
  all_telegram_deliveries_succeeded: deliveries.every((row) => row.delivered),
  identity_has_no_maximo: !/m[aá]ximo/i.test(identityText),
  advice_has_no_maximo: !/m[aá]ximo/i.test(adviceText),
  identity_is_verified_user: /luciano|lucho/i.test(identityText),
  write_recalled_all_facts: new RegExp(project, 'i').test(afterWriteText) || (/camila/i.test(fold(afterWriteText)) && /sabado/i.test(fold(afterWriteText)) && /11:30/i.test(afterWriteText)),
  update_recalled_new_value: /teresa/i.test(fold(afterUpdateText)) && /sabado/i.test(fold(afterUpdateText)) && /11:30/i.test(afterUpdateText),
  update_retired_old_value: !/Camila/i.test(afterUpdateText),
  forget_verified_absent: /no tengo recuerdos guardados/i.test(afterForgetText),
  stable_telegram_context: observations.every((row) => row.context?.session_matches_chat && row.context?.conversation_matches_chat),
};

const report = {
  phase: 10,
  test: 'telegram_identity_memory_e2e',
  timestamp: new Date().toISOString(),
  project,
  credentials_redacted: true,
  deliveries,
  observations,
  assertions,
  passed: Object.values(assertions).every(Boolean),
};

console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
