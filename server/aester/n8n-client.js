import { guardAction, redactSecrets } from './security/security_manager.js';
import { randomUUID } from 'crypto';
import { listTools } from './actions/tool_registry.js';
import { assertTrustedLoopbackUrl } from '../secure-gateway/security.js';

const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8787/internal/n8n/action';
const SAFE_WITHOUT_CONFIRMATION = new Set(['weather_request', 'gmail_list', 'google_calendar_list', 'google_drive_list']);
const GOOGLE_ACTIONS = new Set([
  'gmail_draft',
  'gmail_list',
  'google_docs_create',
  'google_docs_trash',
  'google_calendar_create',
  'google_calendar_list',
  'google_calendar_delete',
  'google_drive_list',
  'google_drive_create_temp',
  'google_drive_trash',
]);

function logN8nEvent(event, fields = {}) {
  console.info(JSON.stringify({ event, provider: 'n8n', ...fields }));
}

export const N8N_ALLOWED_ACTIONS = new Set([
  'send_telegram_message',
  'create_task',
  'save_note',
  'daily_summary',
  'weather_request',
  'spotify_action',
  'youtube_action',
  'gmail_draft',
  'gmail_list',
  'google_docs_create',
  'google_docs_trash',
  'google_calendar_create',
  'google_calendar_list',
  'google_calendar_delete',
  'google_drive_list',
  'google_drive_create_temp',
  'google_drive_trash',
  'word_document',
  'image_generation_request',
  ...listTools().filter((tool) => tool.enabled).flatMap((tool) => [
    tool.action,
    ...(tool.aliases || []).filter((alias) => /^[a-z][a-z0-9_.-]+$/.test(alias)),
  ]),
]);

export function getN8nConfig() {
  const gatewayUrl = process.env.AESTER_N8N_GATEWAY_URL || DEFAULT_GATEWAY_URL;
  return {
    gatewayUrl: assertTrustedLoopbackUrl(gatewayUrl, { port: 8787, pathname: '/internal/n8n/action' }).toString(),
    secret: process.env.AESTER_GATEWAY_SECRET || process.env.N8N_WEBHOOK_SECRET || '',
    timeoutMs: Number(process.env.AESTER_GATEWAY_ACTION_TIMEOUT_MS || process.env.N8N_TIMEOUT_MS || 15_000),
  };
}

export function validateN8nAction(action) {
  const clean = String(action || '').trim();
  if (!N8N_ALLOWED_ACTIONS.has(clean)) {
    return { ok: false, action: clean, error: `Accion n8n no permitida: ${clean || '(vacia)'}` };
  }
  return { ok: true, action: clean };
}

export function classifyN8nError(action, httpStatus, payload = {}) {
  const code = String(payload.error?.code || payload.code || '').toUpperCase();
  const status = Number(httpStatus) || 0;
  if (['IDEMPOTENCY_CONFLICT', 'DUPLICATE_TURN_ID', 'DUPLICATE_ACTION'].includes(code) || status === 409) return 'DUPLICATE_ACTION';
  if (['BAD_REQUEST', 'INVALID_ACTION_PAYLOAD', 'CONFIRMATION_REQUIRED'].includes(code) || status === 400) return 'INVALID_PARAMETERS';
  if (['UNKNOWN_ACTION', 'ACTION_NOT_FOUND'].includes(code) || status === 404) return 'ACTION_NOT_FOUND';
  if (code === 'N8N_TIMEOUT' || (status === 504 && code !== 'UPSTREAM_TIMEOUT')) return 'N8N_TIMEOUT';
  if (code === 'N8N_UNAVAILABLE' || status === 0 || status === 502) return 'N8N_UNAVAILABLE';
  if (['AUTH_REQUIRED', 'UNAUTHORIZED', 'FORBIDDEN', 'INVALID_CREDENTIALS'].includes(code) || status === 401 || status === 403) return 'AUTH_REQUIRED';
  if (code === 'INTEGRATION_NOT_CONFIGURED' && GOOGLE_ACTIONS.has(action)) return 'AUTH_REQUIRED';
  return 'PROVIDER_ERROR';
}

export async function callN8nAction(action, data = {}, options = {}) {
  const validation = validateN8nAction(action);
  if (!validation.ok) return { ok: false, success: false, status: 'blocked', message: validation.error };

  const {
    request_id: suppliedRequestId,
    confirmed: suppliedConfirmation,
    ...parameters
  } = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const requestId = String(options.requestId || suppliedRequestId || randomUUID());
  const confirmed = options.confirmed === true || suppliedConfirmation === true;
  const guardConfirmed = confirmed || SAFE_WITHOUT_CONFIRMATION.has(validation.action);
  const guardParameters = { ...parameters };
  if (['google_docs_trash', 'google_drive_trash'].includes(validation.action) && guardParameters.fileId) {
    guardParameters.fileId = '[opaque-google-resource-id]';
  }

  const guard = await guardAction({
    kind: 'n8n_action',
    confirmed: guardConfirmed,
    payload: validation.action,
    data: { action: validation.action, payload: guardParameters, confirmed: guardConfirmed },
  }, { module: 'n8n' });
  if (guard.decision === 'deny') {
    return { ok: false, success: false, status: 'blocked', message: guard.message, security: guard };
  }
  if (guard.decision === 'ask_confirmation') {
    return { ok: false, success: false, status: 'pending_confirmation', requires_confirmation: true, message: guard.message, security: guard };
  }

  const config = getN8nConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const startedAt = Date.now();
  logN8nEvent('N8N_DISPATCH', { request_id: requestId, action: validation.action });

  try {
    const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : fetch;
    const res = await fetchImpl(config.gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.secret ? { 'X-Aester-Secret': config.secret } : {}),
      },
      signal: controller.signal,
      redirect: 'manual',
      body: JSON.stringify({
        request_id: requestId,
        turn_id: requestId,
        action: validation.action,
        parameters,
        source: 'aester',
        timestamp: new Date().toISOString(),
        requires_confirmation: false,
        confirmed
      }),
    });

    if (res.status >= 300 && res.status < 400) throw new Error('gateway_redirect_rejected');
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload.success === false) {
      const errorType = classifyN8nError(validation.action, res.status, payload);
      logN8nEvent('N8N_RESPONSE', { request_id: requestId, action: validation.action, status: res.status, duration_ms: Date.now() - startedAt, success: false });
      return {
        ok: false,
        success: false,
        status: 'n8n_error',
        http_status: res.status,
        request_id: requestId,
        action: validation.action,
        error_type: errorType,
        message: redactSecrets(payload.message || `Error en n8n: HTTP ${res.status}`),
        data: payload.data || {},
        error: payload.error || { code: res.status.toString(), details: 'Error desconocido' },
        execution_time_ms: payload.execution_time_ms || 0
      };
    }

    if (validation.action === 'gmail_draft' && !payload.data?.draftId) {
      logN8nEvent('N8N_RESPONSE', { request_id: requestId, action: validation.action, status: 502, duration_ms: Date.now() - startedAt, success: false, reason: 'missing_draft_id' });
      return {
        ok: false,
        success: false,
        status: 'provider_error',
        http_status: 502,
        request_id: requestId,
        action: validation.action,
        error_type: 'PROVIDER_ERROR',
        message: 'Gmail no devolvio un identificador verificable de borrador.',
        data: {},
        error: { code: 'MISSING_DRAFT_ID', details: 'La respuesta no incluyo data.draftId' },
        execution_time_ms: payload.execution_time_ms || 0,
      };
    }

    logN8nEvent('N8N_RESPONSE', { request_id: requestId, action: validation.action, status: res.status, duration_ms: Date.now() - startedAt, success: true });
    return {
      ok: true,
      success: true,
      status: 'success',
      http_status: res.status,
      request_id: requestId,
      action: validation.action,
      error_type: '',
      message: redactSecrets(payload.message || 'Accion completada exitosamente en n8n.'),
      data: payload.data || {},
      error: null,
      execution_time_ms: payload.execution_time_ms || 0
    };
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    logN8nEvent('N8N_RESPONSE', { request_id: requestId, action: validation.action, status: timedOut ? 504 : 0, duration_ms: Date.now() - startedAt, success: false });
    return {
      ok: false,
      success: false,
      status: timedOut ? 'timeout' : 'offline',
      http_status: timedOut ? 504 : 0,
      request_id: requestId,
      action: validation.action,
      error_type: timedOut ? 'N8N_TIMEOUT' : 'N8N_UNAVAILABLE',
      message: timedOut
        ? `n8n no respondio en ${Math.round(config.timeoutMs / 1000)}s.`
        : `Gateway/n8n no disponible en ${config.gatewayUrl}: ${err.message}`,
      data: {},
    };
  } finally {
    clearTimeout(timer);
  }
}
