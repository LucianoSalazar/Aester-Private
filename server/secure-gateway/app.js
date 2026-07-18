import express from 'express';
import {
  assertTrustedLoopbackUrl,
  constantTimeSecretEqual,
  createFixedWindowRateLimiter,
  createIdempotencyStore,
  findOutboundUrlField,
  jsonFingerprint,
  parseIdAllowlist,
  safeGatewayLog,
} from './security.js';
import { canonicalActionSchema, googleBridgeSchema, telegramUpdateSchema, zodIssues } from './schemas.js';
import { resolveChannelIdentity } from '../aester/identity/identity_resolver.js';

const MAX_RESPONSE_BYTES = 64 * 1024;

function numberEnv(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadGatewayConfig(env = process.env) {
  return {
    host: env.AESTER_GATEWAY_HOST || '127.0.0.1',
    port: numberEnv(env.AESTER_GATEWAY_PORT, 8787),
    gatewaySecret: env.AESTER_GATEWAY_SECRET || env.N8N_WEBHOOK_SECRET || '',
    telegramSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
    allowedUserIds: parseIdAllowlist(env.AESTER_TELEGRAM_ALLOWED_USER_IDS),
    allowedChatIds: parseIdAllowlist(env.AESTER_TELEGRAM_ALLOWED_CHAT_IDS),
    rateLimit: numberEnv(env.AESTER_TELEGRAM_RATE_LIMIT, 20),
    rateWindowMs: numberEnv(env.AESTER_TELEGRAM_RATE_WINDOW_MS, 60_000),
    idempotencyTtlMs: numberEnv(env.AESTER_IDEMPOTENCY_TTL_MS, 10 * 60_000),
    backendUrl: env.AESTER_BACKEND_URL || 'http://127.0.0.1:9999',
    n8nActionUrl: `${(env.N8N_BASE_URL || 'http://127.0.0.1:5678').replace(/\/+$/, '')}${env.N8N_WEBHOOK_PATH || '/webhook/aester-action'}`,
    n8nGoogleUrl: `${(env.N8N_BASE_URL || 'http://127.0.0.1:5678').replace(/\/+$/, '')}${env.AESTER_N8N_GOOGLE_WEBHOOK_PATH || '/webhook/aester-google-workspace-cloud-bridge'}`,
    backendTimeoutMs: numberEnv(env.AESTER_GATEWAY_BACKEND_TIMEOUT_MS, 35_000),
    n8nTimeoutMs: numberEnv(env.AESTER_GATEWAY_N8N_TIMEOUT_MS, 12_000),
    googleTimeoutMs: numberEnv(env.AESTER_GATEWAY_GOOGLE_TIMEOUT_MS, 8_000),
  };
}

export function assertGatewayConfig(config) {
  if (!constantTimeSecretEqual(config.gatewaySecret, config.gatewaySecret) || config.gatewaySecret.length < 32) {
    throw new Error('AESTER_GATEWAY_SECRET debe tener al menos 32 caracteres.');
  }
  if (!constantTimeSecretEqual(config.telegramSecret, config.telegramSecret) || config.telegramSecret.length < 16) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET debe tener al menos 16 caracteres.');
  }
  if (!config.allowedUserIds.size || !config.allowedChatIds.size) {
    throw new Error('Las allowlists de Telegram no pueden estar vacias.');
  }
  if (config.host !== '127.0.0.1' && config.host !== '::1') throw new Error('El Gateway debe escuchar solo en loopback.');
  assertTrustedLoopbackUrl(`${config.backendUrl.replace(/\/+$/, '')}/api/chat`, { port: 9999, pathname: '/api/chat' });
  assertTrustedLoopbackUrl(config.n8nActionUrl, { port: 5678, pathname: '/webhook/aester-action' });
  assertTrustedLoopbackUrl(config.n8nGoogleUrl, { port: 5678, pathname: '/webhook/aester-google-workspace-cloud-bridge' });
  return config;
}

async function fetchJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...options, redirect: 'manual', signal: controller.signal });
    if (response.status >= 300 && response.status < 400) throw new Error('redirect_rejected');
    const text = (await response.text()).slice(0, MAX_RESPONSE_BYTES);
    let payload = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { message: text.slice(0, 500) };
    }
    return { response, payload };
  } finally {
    clearTimeout(timer);
  }
}

function responseText(payload = {}) {
  for (const key of ['text', 'texto', 'response', 'reply', 'answer', 'message']) {
    if (typeof payload[key] === 'string' && payload[key].trim()) return payload[key].trim().slice(0, 4096);
  }
  return '';
}

export function createSecureGateway(options = {}) {
  const config = options.config || loadGatewayConfig(options.env);
  if (options.validateConfig !== false) assertGatewayConfig(config);
  const fetchImpl = options.fetchImpl || fetch;
  const runtimeEnv = options.env || process.env;
  const telegramLimiter = createFixedWindowRateLimiter({ limit: config.rateLimit, windowMs: config.rateWindowMs, now: options.now });
  const telegramIds = createIdempotencyStore({ ttlMs: config.idempotencyTtlMs, now: options.now });
  const internalIds = createIdempotencyStore({ ttlMs: config.idempotencyTtlMs, now: options.now });
  const stats = {
    accepted: 0,
    rejected: 0,
    duplicates: 0,
    rateLimited: 0,
    downstreamErrors: 0,
    canonicalAccepted: 0,
    googleAccepted: 0,
    telegramAccepted: 0,
  };
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb', strict: true }));

  app.get('/healthz', (_req, res) => res.json({ ok: true, service: 'aester-secure-gateway', version: 1 }));

  function requireInternalSecret(req, res, next) {
    const remoteAddress = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    const arrivedThroughProxy = Boolean(req.get('CF-Connecting-IP') || req.get('X-Forwarded-For') || req.get('Forwarded'));
    if (arrivedThroughProxy || !['127.0.0.1', '::1'].includes(remoteAddress)) {
      stats.rejected += 1;
      safeGatewayLog('GATEWAY_REJECT', { route: req.path, code: 'internal_route_not_local', status: 403 });
      return res.status(403).json({ ok: false, code: 'INTERNAL_ROUTE_NOT_LOCAL' });
    }
    if (!constantTimeSecretEqual(req.get('X-Aester-Secret') || '', config.gatewaySecret)) {
      stats.rejected += 1;
      safeGatewayLog('GATEWAY_REJECT', { route: req.path, code: 'invalid_aester_secret', status: 401 });
      return res.status(401).json({ ok: false, code: 'INVALID_AESTER_SECRET' });
    }
    return next();
  }

  async function forwardCanonicalAction(actionBody) {
    const key = String(actionBody.turn_id || actionBody.request_id || '');
    const fingerprint = jsonFingerprint(actionBody);
    const claim = internalIds.claim(`turn:${key}`, fingerprint);
    if (!claim.ok) {
      stats.duplicates += 1;
      return { status: 409, payload: { ok: false, success: false, code: claim.conflict ? 'IDEMPOTENCY_CONFLICT' : 'DUPLICATE_TURN_ID' } };
    }
    try {
      const { response, payload } = await fetchJson(fetchImpl, config.n8nActionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: key,
          action: actionBody.action,
          parameters: actionBody.parameters,
          source: actionBody.source,
          timestamp: actionBody.timestamp || new Date().toISOString(),
          confirmed: actionBody.confirmed === true,
          requires_confirmation: actionBody.requires_confirmation === true,
          dry_run: actionBody.dry_run === true,
        }),
      }, config.n8nTimeoutMs);
      const status = Number(response.status) || 502;
      internalIds.complete(`turn:${key}`, { status });
      if (!response.ok || payload.success === false || payload.ok === false) {
        stats.downstreamErrors += 1;
      } else {
        stats.accepted += 1;
        stats.canonicalAccepted += 1;
      }
      return { status, payload };
    } catch (error) {
      internalIds.release(`turn:${key}`);
      stats.downstreamErrors += 1;
      return { status: error?.name === 'AbortError' ? 504 : 502, payload: { ok: false, success: false, code: error?.name === 'AbortError' ? 'N8N_TIMEOUT' : 'N8N_UNAVAILABLE' } };
    }
  }

  app.get('/internal/status', requireInternalSecret, (_req, res) => {
    res.json({ ok: true, service: 'aester-secure-gateway', stats: { ...stats }, rateLimit: { limit: config.rateLimit, windowMs: config.rateWindowMs } });
  });

  app.post('/internal/n8n/action', requireInternalSecret, async (req, res) => {
    const parsed = canonicalActionSchema.safeParse(req.body);
    if (!parsed.success) {
      stats.rejected += 1;
      return res.status(400).json({ ok: false, code: 'INVALID_ACTION_PAYLOAD', issues: zodIssues(parsed.error) });
    }
    const urlField = findOutboundUrlField(parsed.data.parameters);
    if (urlField) {
      stats.rejected += 1;
      return res.status(400).json({ ok: false, code: 'SSRF_URL_FIELD_REJECTED', field: urlField });
    }
    const result = await forwardCanonicalAction(parsed.data);
    safeGatewayLog('GATEWAY_N8N_RESULT', { action: parsed.data.action, request_id: parsed.data.request_id || parsed.data.turn_id, status: result.status, success: result.status >= 200 && result.status < 300 && result.payload.success !== false });
    return res.status(result.status).json(result.payload);
  });

  app.post('/internal/google', requireInternalSecret, async (req, res) => {
    const parsed = googleBridgeSchema.safeParse(req.body);
    if (!parsed.success) {
      stats.rejected += 1;
      return res.status(400).json({ ok: false, code: 'INVALID_GOOGLE_PAYLOAD', issues: zodIssues(parsed.error) });
    }
    const urlField = findOutboundUrlField(parsed.data);
    if (urlField) {
      stats.rejected += 1;
      return res.status(400).json({ ok: false, code: 'SSRF_URL_FIELD_REJECTED', field: urlField });
    }
    try {
      const { response, payload } = await fetchJson(fetchImpl, config.n8nGoogleUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      }, config.googleTimeoutMs);
      const status = Number(response.status) || 502;
      if (!response.ok || payload.ok === false) {
        stats.downstreamErrors += 1;
      } else {
        stats.accepted += 1;
        stats.googleAccepted += 1;
      }
      safeGatewayLog('GATEWAY_GOOGLE_RESULT', { operation: parsed.data.operation, status, success: response.ok && payload.ok !== false });
      return res.status(status).json(payload);
    } catch (error) {
      stats.downstreamErrors += 1;
      const timeout = error?.name === 'AbortError';
      return res.status(timeout ? 504 : 502).json({ ok: false, code: timeout ? 'GOOGLE_BRIDGE_TIMEOUT' : 'GOOGLE_BRIDGE_UNAVAILABLE' });
    }
  });

  app.post('/webhook/telegram', async (req, res) => {
    if (!constantTimeSecretEqual(req.get('X-Telegram-Bot-Api-Secret-Token') || '', config.telegramSecret)) {
      stats.rejected += 1;
      safeGatewayLog('TELEGRAM_REJECT', { code: 'invalid_telegram_secret', status: 401 });
      return res.status(401).json({ ok: false, code: 'INVALID_TELEGRAM_SECRET' });
    }
    const parsed = telegramUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      stats.rejected += 1;
      return res.status(400).json({ ok: false, code: 'INVALID_TELEGRAM_PAYLOAD', issues: zodIssues(parsed.error) });
    }
    const update = parsed.data;
    const userId = String(update.message.from.id);
    const chatId = String(update.message.chat.id);
    if (!config.allowedUserIds.has(userId) || !config.allowedChatIds.has(chatId)) {
      stats.rejected += 1;
      safeGatewayLog('TELEGRAM_REJECT', { code: 'allowlist', user_id: userId, chat_id: chatId, status: 403 });
      return res.status(403).json({ ok: false, code: 'TELEGRAM_ID_NOT_ALLOWED' });
    }
    const rate = telegramLimiter.take(chatId);
    res.set('X-RateLimit-Limit', String(rate.limit));
    res.set('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      stats.rateLimited += 1;
      res.set('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({ ok: false, code: 'RATE_LIMITED', retry_after_seconds: rate.retryAfterSeconds });
    }
    const updateKey = `telegram:${update.update_id}`;
    const updateClaim = telegramIds.claim(updateKey, jsonFingerprint(update));
    if (!updateClaim.ok) {
      stats.duplicates += 1;
      return res.status(409).json({ ok: false, code: updateClaim.conflict ? 'UPDATE_ID_CONFLICT' : 'DUPLICATE_UPDATE_ID' });
    }

    const turnId = `tg-${update.update_id}`;
    try {
      const canonicalIdentity = resolveChannelIdentity('telegram', userId, runtimeEnv);
      const canonicalUserId = canonicalIdentity.verified ? canonicalIdentity.user_id : userId;
      const backendTarget = `${config.backendUrl.replace(/\/+$/, '')}/api/chat`;
      const { response: backendResponse, payload: backendPayload } = await fetchJson(fetchImpl, backendTarget, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Aester-Gateway': 'telegram' },
        body: JSON.stringify({
          message: update.message.text,
          source: 'telegram',
          turn_id: turnId,
          chat_id: chatId,
          user_id: canonicalUserId,
          channel_user_id: userId,
        }),
      }, config.backendTimeoutMs);
      const backendText = responseText(backendPayload) || 'Aester no pudo producir una respuesta verificable.';
      const honestText = backendResponse.ok && backendPayload.ok !== false
        ? backendText
        : `La accion fallo y no se marco como completada. ${backendText}`.slice(0, 4096);
      const delivery = await forwardCanonicalAction({
        request_id: `${turnId}-reply`,
        turn_id: `${turnId}-reply`,
        action: 'send_telegram_message',
        parameters: { chatId, text: honestText },
        source: 'aester-secure-gateway',
        confirmed: true,
      });
      if (delivery.status < 200 || delivery.status >= 300 || delivery.payload.success === false) {
        telegramIds.release(updateKey);
        stats.downstreamErrors += 1;
        return res.status(502).json({ ok: false, code: 'TELEGRAM_DELIVERY_FAILED' });
      }
      telegramIds.complete(updateKey, { status: 200 });
      stats.accepted += 1;
      stats.telegramAccepted += 1;
      safeGatewayLog('TELEGRAM_ACCEPT', { update_id: update.update_id, user_id: userId, chat_id: chatId, status: 200 });
      return res.status(200).json({ ok: true, accepted: true, update_id: update.update_id, turn_id: turnId });
    } catch (error) {
      telegramIds.release(updateKey);
      stats.downstreamErrors += 1;
      const timeout = error?.name === 'AbortError';
      return res.status(timeout ? 504 : 502).json({ ok: false, code: timeout ? 'BACKEND_TIMEOUT' : 'BACKEND_UNAVAILABLE' });
    }
  });

  app.use((req, res) => {
    stats.rejected += 1;
    safeGatewayLog('GATEWAY_REJECT', { route: req.path, code: 'route_not_exposed', status: 404 });
    res.status(404).json({ ok: false, code: 'ROUTE_NOT_EXPOSED' });
  });

  app.use((error, _req, res, _next) => {
    stats.rejected += 1;
    const tooLarge = error?.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 400).json({ ok: false, code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'MALFORMED_JSON' });
  });

  return { app, config, stats, stores: { telegramIds, internalIds, telegramLimiter } };
}
