import { guardConfirmation } from './confirmation_guard.js';
import { getTool, listTools, resolveToolAction } from './canonical_tool_registry.js';
import { safeDirectoryList, safePathError } from './file_guard.js';
import { logAction, readActionHistory } from '../logs/action_logger.js';
import { actionErrorMessage, actionSuccessMessage, confirmationPrompt } from '../personality/personality_layer.js';
import { verifyActionOutcome } from './outcome_verifier.js';
import { createHash } from 'crypto';

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 250;
const idempotencyCache = new Map();
const EFFECTFUL_ACTIONS = new Set([
  'spotify.open',
  'spotify.search',
  'youtube.open',
  'youtube.search',
  'youtube.open_result',
  'open_chrome',
  'open_gmail',
  'open_calendar',
  'open_aester_interface',
  'adjust_volume',
  'create_word_document',
  'open_word_document',
  'create_folder',
  'move_item',
  'move_file_confirmed',
  'send_to_trash',
]);

function actionName(payload = {}) {
  return String(payload.action || payload.type || payload.tool || '').trim();
}

function isPlainParameters(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parametersFromPayload(payload = {}) {
  for (const key of ['parameters', 'params', 'payload']) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    const value = payload[key];
    if (!isPlainParameters(value)) {
      return { ok: false, key, parameters: {} };
    }
    return { ok: true, key, parameters: value };
  }
  const parameters = { ...payload };
  for (const key of ['action', 'type', 'tool', 'request_id', 'turn_id', 'confirmation', 'confirmed']) delete parameters[key];
  return { ok: true, key: 'flat', parameters };
}

function normalizePayload(payload = {}) {
  const extracted = parametersFromPayload(payload);
  const params = { ...extracted.parameters };
  const requestedAction = actionName(payload);
  let action = resolveToolAction(requestedAction);
  if (requestedAction === 'open_spotify_search' && (params.query || params.q)) action = 'spotify.search';
  if (requestedAction === 'open_youtube_search' && (params.query || params.q)) action = 'youtube.search';
  if ((requestedAction === 'play_spotify_search_safe' || requestedAction === 'play_youtube_search_safe') && !params.requested_operation) {
    params.requested_operation = 'play';
  }
  return {
    ...payload,
    ...params,
    action,
    requested_action: requestedAction,
    params,
    parameters: params,
    _parametersValid: extracted.ok,
    _parametersSource: extracted.key,
  };
}

function invalidRequest(action, details) {
  return {
    ok: false,
    success: false,
    state: 'invalid_request',
    http_status: 400,
    action: action || 'missing',
    error_code: 'BAD_REQUEST',
    message: details,
    error: { code: 'BAD_REQUEST', details },
  };
}

function requestIdFrom(payload = {}, context = {}) {
  return String(payload.request_id || context.requestId || '').trim();
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

function requestFingerprint(action, parameters) {
  return createHash('sha256').update(JSON.stringify(stableValue({ action, parameters }))).digest('hex');
}

function pruneIdempotencyCache(now = Date.now()) {
  for (const [key, entry] of idempotencyCache) {
    if (now - entry.createdAt > IDEMPOTENCY_TTL_MS) idempotencyCache.delete(key);
  }
  while (idempotencyCache.size > IDEMPOTENCY_MAX_ENTRIES) {
    idempotencyCache.delete(idempotencyCache.keys().next().value);
  }
}

function replayFor(requestId, fingerprint) {
  if (!requestId) return null;
  pruneIdempotencyCache();
  const cached = idempotencyCache.get(requestId);
  if (!cached) return null;
  if (cached.fingerprint !== fingerprint) {
    return {
      ok: false,
      success: false,
      state: 'idempotency_conflict',
      http_status: 409,
      error_code: 'IDEMPOTENCY_CONFLICT',
      message: 'request_id ya fue utilizado con otra accion o parametros.',
      error: { code: 'IDEMPOTENCY_CONFLICT' },
    };
  }
  return { ...cached.response, idempotent_replay: true };
}

function responseFromConfirmation(guard) {
  return {
    ok: false,
    success: false,
    state: 'confirmation_required',
    action: guard.action,
    requires_confirmation: true,
    message: confirmationPrompt(guard.action),
    preview: guard.preview,
  };
}

function cleanErrorResponse(action, err) {
  const code = err?.code || 'ACTION_FAILED';
  const httpStatus = Number(err?.http_status) || (code === 'INVALID_PARAMETERS' || code === 'INVALID_QUERY' ? 400 : code === 'NO_SEARCH_CONTEXT' ? 409 : code === 'RESULT_NOT_FOUND' ? 404 : code === 'PROVIDER_TIMEOUT' ? 504 : code === 'PROVIDER_ERROR' || code === 'INVALID_PROVIDER_RESPONSE' ? 502 : code === 'AUTH_REQUIRED' || code === 'BROWSER_UNAVAILABLE' ? 503 : 500);
  return {
    ok: false,
    success: false,
    state: 'error',
    action,
    http_status: httpStatus,
    error_code: code,
    error_type: err?.error_type || code,
    message: actionErrorMessage(err),
    error: { code, details: err?.publicMessage || err?.message || '' },
  };
}

export async function executeAction(payload = {}, context = {}) {
  const normalized = normalizePayload(payload);
  const action = normalized.action;

  if (!normalized._parametersValid) {
    const response = invalidRequest(action, `${normalized._parametersSource} debe ser un objeto JSON`);
    await logAction({ ...response, ok: false });
    return response;
  }

  if (!action) {
    const response = invalidRequest(action, 'No se proveyo una accion');
    await logAction({ ...response, ok: false });
    return response;
  }

  const tool = getTool(action);

  if (!tool) {
    const response = {
      ok: false,
      success: false,
      state: 'unknown_action',
      http_status: 404,
      action,
      error_code: 'UNKNOWN_ACTION',
      error: { code: 'UNKNOWN_ACTION' },
      message: 'Accion local no reconocida.',
      available_actions: listTools().filter((item) => item.enabled).map((item) => item.action),
    };
    await logAction({ ...response, ok: false });
    return response;
  }

  if (tool.enabled === false) {
    const response = {
      ok: false,
      success: false,
      state: 'disabled',
      action,
      message: action === 'send_to_trash'
        ? 'Enviar a la papelera esta desactivado hasta integrar reciclaje seguro.'
        : 'Accion local desactivada.',
    };
    await logAction({ ...response, ok: false });
    return response;
  }

  const confirmation = guardConfirmation(action, normalized, tool);
  if (!confirmation.ok) {
    const response = responseFromConfirmation(confirmation);
    await logAction({ ...response, ok: false });
    return response;
  }

  const requestId = requestIdFrom(normalized, context);
  const effectful = EFFECTFUL_ACTIONS.has(action) && normalized.dry_run !== true;
  const fingerprint = requestFingerprint(action, normalized.params);
  if (effectful) {
    const replay = replayFor(requestId, fingerprint);
    if (replay) return replay;
  }

  try {
    const result = await tool.handler(normalized, context);
    const verification = await verifyActionOutcome(action, result);
    const verifiedOk = result.ok !== false && verification.ok !== false;
    const response = {
      ok: verifiedOk,
      success: verifiedOk,
      state: verification.state || result.state || 'success',
      action,
      message: verification.message || actionSuccessMessage(action, result),
      http_status: result.http_status,
      error_type: result.error_type || '',
      error_code: result.error_code || '',
      opened: result.opened,
      path: result.path,
      source: result.source,
      destination: result.destination,
      target: result.target,
      action_type: result.action_type,
      platform: result.platform,
      query: result.query,
      opened_url_or_uri: result.opened_url_or_uri || result.target,
      auto_played: result.auto_played,
      fallback_used: result.fallback_used,
      verification,
      result,
    };
    if (effectful && requestId && response.ok) {
      idempotencyCache.set(requestId, { createdAt: Date.now(), fingerprint, response });
      pruneIdempotencyCache();
    }
    await logAction({
      action,
      ok: response.ok,
      state: response.state,
      message: response.message,
      path: result.path || result.destination || result.target || '',
      action_type: result.action_type || '',
      platform: result.platform || '',
      query: result.query || '',
      result: response.state,
      fallback_used: Boolean(result.fallback_used),
      opened_url_or_uri: result.opened_url_or_uri || result.target || '',
      verification_kind: verification.kind,
      observed: verification.observed,
    });
    return response;
  } catch (err) {
    const response = cleanErrorResponse(action, err);
    response.path = err?.path || '';
    response.path_message = safePathError(err);
    await logAction(response);
    return response;
  }
}

export async function actionsStatus(limit = 20) {
  return {
    ok: true,
    safe_actions_layer: true,
    tools: listTools(),
    safe_directories: safeDirectoryList(),
    trash_enabled: false,
    history: await readActionHistory(limit),
  };
}
