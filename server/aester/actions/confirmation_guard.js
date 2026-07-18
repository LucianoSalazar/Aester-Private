import { appendFile, mkdir, readFile, rename, unlink, writeFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import path from 'path';

const CONFIRMATION_REQUIRED = new Set([
  'move_item',
  'move_file_confirmed',
  'send_to_trash',
]);

export const PENDING_ACTION_STATES = Object.freeze([
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'EXECUTING',
  'COMPLETED',
  'REJECTED',
  'EXPIRED',
  'FAILED',
]);

const TERMINAL_PENDING_STATES = new Set(['COMPLETED', 'REJECTED', 'EXPIRED', 'FAILED']);
const PENDING_ACTION_TTL_MS = 10 * 60 * 1000;
const PENDING_ACTION_RETENTION_MS = 24 * 60 * 60 * 1000;
const PENDING_ACTION_MAX_ENTRIES = 500;
let pendingActionLock = Promise.resolve();

const TRACE_DEFAULTS = Object.freeze({
  turn_id: '',
  source: 'web',
  original_text: '',
  intent: '',
  action: '',
  parameters_present: [],
  confirmation_required: false,
  pending_action_saved: false,
  pending_action_id: '',
  pending_action_state: '',
  confirmation_received: false,
  confirmation_text: '',
  confirmation_match: false,
  pending_action_recovered: false,
  execution_started: false,
  handler_selected: '',
  n8n_requested: false,
  n8n_status: null,
  provider_result: null,
  execution_completed: false,
  backend_pid_before: null,
  backend_pid_after: null,
  error_type: null,
  error_message_safe: null,
});

function tracePath() {
  return process.env.AESTER_CONFIRMATION_TRACE_PATH
    || path.join(process.cwd(), 'data', 'aester', 'logs', 'confirmation_trace.jsonl');
}

function pendingStorePath() {
  return process.env.AESTER_PENDING_ACTIONS_PATH
    || path.join(process.cwd(), 'data', 'aester', 'pending_actions', 'pending_actions.json');
}

function safeTraceText(value = '', max = 400) {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email-redacted]')
    .replace(/\b(?:bearer|token|secret|password|client_secret|refresh_token)\b\s*[:=]?\s*\S+/gi, '[secret-redacted]')
    .replace(/\b(mensaje|cuerpo|contenido)\b\s*:?[\s\S]*/i, '$1 [content-redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function safeIdentifier(value = '', max = 160) {
  return String(value || '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, max);
}

function safeProviderResult(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object') return safeTraceText(value, 120);
  return {
    ok: value.ok === true,
    success: value.success === true,
    status: safeIdentifier(value.status || '', 80),
    http_status: Number.isFinite(Number(value.http_status)) ? Number(value.http_status) : null,
    error_code: safeIdentifier(value.error_code || value.error?.code || '', 80),
    draft_id_present: Boolean(value.draft_id_present || value.draftId || value.data?.draftId || value.data?.draft_id),
  };
}

export async function logConfirmationTrace(fields = {}) {
  const record = {
    timestamp: new Date().toISOString(),
    event: safeIdentifier(fields.event || 'confirmation_trace', 80),
    ...TRACE_DEFAULTS,
    ...fields,
  };
  record.turn_id = safeIdentifier(record.turn_id, 160);
  record.source = safeIdentifier(record.source || 'web', 40) || 'web';
  record.original_text = safeTraceText(record.original_text, 400);
  record.intent = safeIdentifier(record.intent, 100);
  record.action = safeIdentifier(record.action, 100);
  record.parameters_present = Array.isArray(record.parameters_present)
    ? [...new Set(record.parameters_present.map((item) => safeIdentifier(item, 80)).filter(Boolean))].slice(0, 40)
    : [];
  record.pending_action_id = safeIdentifier(record.pending_action_id, 160);
  record.pending_action_state = safeIdentifier(record.pending_action_state, 80);
  record.confirmation_text = safeTraceText(record.confirmation_text, 80);
  record.handler_selected = safeIdentifier(record.handler_selected, 120);
  record.n8n_status = Number.isFinite(Number(record.n8n_status)) ? Number(record.n8n_status) : null;
  record.provider_result = safeProviderResult(record.provider_result);
  record.backend_pid_before = Number.isInteger(Number(record.backend_pid_before)) ? Number(record.backend_pid_before) : null;
  record.backend_pid_after = Number.isInteger(Number(record.backend_pid_after)) ? Number(record.backend_pid_after) : null;
  record.error_type = record.error_type ? safeIdentifier(record.error_type, 100) : null;
  record.error_message_safe = record.error_message_safe ? safeTraceText(record.error_message_safe, 240) : null;

  const file = tracePath();
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}

function foldConfirmationText(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function confirmationCommand(message = '') {
  const folded = foldConfirmationText(message);
  if (/^(?:si\s+)?(?:confirmo|adelante|hazlo|autorizo)$/.test(folded)) return 'confirm';
  if (/^(?:cancela|cancelar|no|olvidalo|no lo hagas)$/.test(folded)) return 'cancel';
  return null;
}

function normalizePendingIdentity(context = {}) {
  const source = safeIdentifier(context.source || 'web', 40) || 'web';
  const sessionId = safeIdentifier(context.sessionId || context.session_id || `${source}:local`, 180) || `${source}:local`;
  const userId = safeIdentifier(context.userId || context.user_id || 'local-user', 180) || 'local-user';
  const turnId = safeIdentifier(context.turnId || context.turn_id || '', 180);
  return { source, sessionId, userId, turnId };
}

function withPendingActionLock(task) {
  const run = pendingActionLock.then(task, task);
  pendingActionLock = run.then(() => undefined, () => undefined);
  return run;
}

async function readPendingStore() {
  try {
    const parsed = JSON.parse(await readFile(pendingStorePath(), 'utf8'));
    const actions = Array.isArray(parsed?.actions) ? parsed.actions : [];
    return { version: 1, updated_at: parsed?.updated_at || null, actions };
  } catch (error) {
    if (error?.code === 'ENOENT') return { version: 1, updated_at: null, actions: [] };
    error.code = error.code || 'PENDING_ACTION_STORE_ERROR';
    throw error;
  }
}

async function writePendingStore(store) {
  const file = pendingStorePath();
  const directory = path.dirname(file);
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await mkdir(directory, { recursive: true });
  const payload = `${JSON.stringify({ version: 1, updated_at: new Date().toISOString(), actions: store.actions }, null, 2)}\n`;
  try {
    await writeFile(temp, payload, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await rename(temp, file);
  } catch (error) {
    await unlink(temp).catch(() => null);
    throw error;
  }
}

function identityMatches(action, identity) {
  return action.source === identity.source
    && action.session_id === identity.sessionId
    && action.user_id === identity.userId;
}

function transitionRecord(record, state, nowIso, details = {}) {
  if (!PENDING_ACTION_STATES.includes(state)) throw new Error(`Invalid pending action state: ${state}`);
  return {
    ...record,
    ...details,
    state,
    updated_at: nowIso,
    state_history: [
      ...(Array.isArray(record.state_history) ? record.state_history : []),
      { state, at: nowIso },
    ].slice(-20),
  };
}

function expireAndPrune(store, nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  store.actions = store.actions.map((record) => {
    if (record.state !== 'PENDING_CONFIRMATION' && record.state !== 'CONFIRMED') return record;
    const expiresAt = Date.parse(record.expires_at || '');
    if (!Number.isFinite(expiresAt) || expiresAt > nowMs) return record;
    return transitionRecord(record, 'EXPIRED', nowIso, { expired_at: nowIso });
  });
  store.actions = store.actions
    .filter((record) => {
      if (!TERMINAL_PENDING_STATES.has(record.state)) return true;
      const updatedAt = Date.parse(record.updated_at || record.created_at || '');
      return !Number.isFinite(updatedAt) || nowMs - updatedAt <= PENDING_ACTION_RETENTION_MS;
    })
    .sort((a, b) => Date.parse(a.created_at || '') - Date.parse(b.created_at || ''))
    .slice(-PENDING_ACTION_MAX_ENTRIES);
}

function routeParameters(route = {}) {
  const parameters = route?.data?.parameters || route?.data?.payload || {};
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return {};
  const { confirmed: _confirmed, request_id: _requestId, ...clean } = parameters;
  return clean;
}

export async function savePendingAction(route = {}, context = {}) {
  const identity = normalizePendingIdentity(context);
  const action = safeIdentifier(route?.data?.action || '', 100);
  if (route?.kind !== 'n8n_action' || !action) {
    const error = new Error('Only canonical n8n actions can be stored for confirmation');
    error.code = 'ACTION_NOT_FOUND';
    throw error;
  }
  const nowMs = Number.isFinite(Number(context.nowMs)) ? Number(context.nowMs) : Date.now();
  const ttlMs = Math.max(1, Number(context.ttlMs || process.env.AESTER_PENDING_ACTION_TTL_MS || PENDING_ACTION_TTL_MS));
  const createdAt = new Date(nowMs).toISOString();
  const requestId = safeIdentifier(route?.data?.request_id || route?.data?.payload?.request_id || identity.turnId || randomUUID(), 180);
  const parameters = routeParameters(route);
  const record = {
    pending_action_id: randomUUID(),
    turn_id: identity.turnId || requestId,
    source: identity.source,
    session_id: identity.sessionId,
    user_id: identity.userId,
    action,
    parameters,
    risk: safeIdentifier(context.risk || route?.data?.risk || 'sensitive_external_action', 80),
    created_at: createdAt,
    updated_at: createdAt,
    expires_at: new Date(nowMs + ttlMs).toISOString(),
    state: 'PENDING_CONFIRMATION',
    state_history: [{ state: 'PENDING_CONFIRMATION', at: createdAt }],
    idempotency_key: requestId,
    confirmation_required: true,
    handler: safeIdentifier(route?.data?.handler || 'n8n', 100),
    workflow: safeTraceText(route?.data?.workflow || 'Aester Main Orchestrator', 160),
    provider: safeIdentifier(route?.provider || route?.data?.provider || 'n8n', 40),
    route: safeIdentifier(route?.data?.route || '', 80),
  };

  await withPendingActionLock(async () => {
    const store = await readPendingStore();
    expireAndPrune(store, nowMs);
    store.actions.push(record);
    expireAndPrune(store, nowMs);
    await writePendingStore(store);
  });

  await logConfirmationTrace({
    event: 'pending_action_saved',
    turn_id: record.turn_id,
    source: record.source,
    original_text: route.payload || '',
    intent: 'tool',
    action: record.action,
    parameters_present: Object.keys(record.parameters),
    confirmation_required: true,
    pending_action_saved: true,
    pending_action_id: record.pending_action_id,
    pending_action_state: record.state,
    handler_selected: record.handler,
    backend_pid_before: process.pid,
  }).catch(() => null);
  return record;
}

function latestMatching(actions, identity, states) {
  return actions
    .filter((record) => identityMatches(record, identity) && states.has(record.state))
    .sort((a, b) => Date.parse(b.updated_at || b.created_at || '') - Date.parse(a.updated_at || a.created_at || ''))[0] || null;
}

export async function handlePendingActionCommand(message = '', context = {}) {
  const command = confirmationCommand(message);
  if (!command) return { handled: false, command: null };
  const identity = normalizePendingIdentity(context);
  const nowMs = Number.isFinite(Number(context.nowMs)) ? Number(context.nowMs) : Date.now();

  const outcome = await withPendingActionLock(async () => {
    const store = await readPendingStore();
    const before = JSON.stringify(store.actions);
    expireAndPrune(store, nowMs);
    const pending = store.actions.filter((record) => identityMatches(record, identity) && record.state === 'PENDING_CONFIRMATION');
    if (pending.length > 1) {
      if (before !== JSON.stringify(store.actions)) await writePendingStore(store);
      return { handled: true, command, status: 'ambiguous', records: pending.map((record) => ({ ...record })) };
    }
    if (pending.length === 1) {
      const record = pending[0];
      const index = store.actions.findIndex((item) => item.pending_action_id === record.pending_action_id);
      const nowIso = new Date(nowMs).toISOString();
      const state = command === 'cancel' ? 'REJECTED' : 'CONFIRMED';
      const details = command === 'cancel' ? { rejected_at: nowIso } : { confirmed_at: nowIso };
      store.actions[index] = transitionRecord(record, state, nowIso, details);
      await writePendingStore(store);
      return { handled: true, command, status: command === 'cancel' ? 'rejected' : 'confirmed', record: { ...store.actions[index] } };
    }

    const expired = latestMatching(store.actions, identity, new Set(['EXPIRED']));
    const duplicate = latestMatching(store.actions, identity, new Set(['CONFIRMED', 'EXECUTING', 'COMPLETED']));
    if (before !== JSON.stringify(store.actions)) await writePendingStore(store);
    if (command === 'confirm' && expired) return { handled: true, command, status: 'expired', record: { ...expired } };
    if (command === 'confirm' && duplicate) return { handled: true, command, status: 'duplicate', record: { ...duplicate } };
    if (command === 'confirm') return { handled: true, command, status: 'not_found', record: null };
    return { handled: false, command, status: 'not_found', record: null };
  });

  const record = outcome.record || outcome.records?.[0] || null;
  if (outcome.handled) {
    await logConfirmationTrace({
      event: `confirmation_${outcome.status}`,
      turn_id: identity.turnId || record?.turn_id || '',
      source: identity.source,
      intent: 'confirmation',
      action: record?.action || '',
      parameters_present: Object.keys(record?.parameters || {}),
      confirmation_required: Boolean(record?.confirmation_required),
      pending_action_saved: Boolean(record),
      pending_action_id: record?.pending_action_id || '',
      pending_action_state: record?.state || '',
      confirmation_received: command === 'confirm',
      confirmation_text: message,
      confirmation_match: true,
      pending_action_recovered: outcome.status === 'confirmed',
      handler_selected: record?.handler || '',
      backend_pid_before: process.pid,
      error_type: outcome.status === 'expired'
        ? 'CONFIRMATION_EXPIRED'
        : outcome.status === 'duplicate' ? 'DUPLICATE_ACTION' : outcome.status === 'not_found' ? 'ACTION_NOT_FOUND' : null,
    }).catch(() => null);
  }
  return outcome;
}

export async function markPendingActionExecuting(pendingActionId, context = {}) {
  const nowMs = Number.isFinite(Number(context.nowMs)) ? Number(context.nowMs) : Date.now();
  return withPendingActionLock(async () => {
    const store = await readPendingStore();
    expireAndPrune(store, nowMs);
    const index = store.actions.findIndex((record) => record.pending_action_id === pendingActionId);
    if (index < 0) return { ok: false, error_type: 'ACTION_NOT_FOUND', record: null };
    const record = store.actions[index];
    if (record.state !== 'CONFIRMED') return { ok: false, error_type: 'DUPLICATE_ACTION', record: { ...record } };
    const nowIso = new Date(nowMs).toISOString();
    store.actions[index] = transitionRecord(record, 'EXECUTING', nowIso, { execution_started_at: nowIso });
    await writePendingStore(store);
    return { ok: true, record: { ...store.actions[index] } };
  });
}

export async function finishPendingAction(pendingActionId, result = {}, context = {}) {
  const nowMs = Number.isFinite(Number(context.nowMs)) ? Number(context.nowMs) : Date.now();
  const outcome = await withPendingActionLock(async () => {
    const store = await readPendingStore();
    const index = store.actions.findIndex((record) => record.pending_action_id === pendingActionId);
    if (index < 0) return { ok: false, error_type: 'ACTION_NOT_FOUND', record: null };
    const record = store.actions[index];
    if (record.state !== 'EXECUTING') return { ok: false, error_type: 'DUPLICATE_ACTION', record: { ...record } };
    const nowIso = new Date(nowMs).toISOString();
    const completed = result.ok !== false;
    store.actions[index] = transitionRecord(record, completed ? 'COMPLETED' : 'FAILED', nowIso, {
      completed_at: completed ? nowIso : null,
      failed_at: completed ? null : nowIso,
      outcome: {
        ok: completed,
        state: safeIdentifier(result.state || '', 80),
        provider: safeIdentifier(result.provider || '', 40),
        request_id: safeIdentifier(result.request_id || '', 180),
        http_status: Number.isFinite(Number(result.http_status)) ? Number(result.http_status) : null,
        error_code: safeIdentifier(result.error_type || result.error?.code || '', 100),
        message: safeTraceText(result.message || '', 400),
      },
    });
    await writePendingStore(store);
    return { ok: true, record: { ...store.actions[index] } };
  });

  if (outcome.record) {
    await logConfirmationTrace({
      event: outcome.record.state === 'COMPLETED' ? 'execution_completed' : 'execution_failed',
      turn_id: context.turnId || context.turn_id || outcome.record.turn_id,
      source: outcome.record.source,
      intent: 'tool',
      action: outcome.record.action,
      parameters_present: Object.keys(outcome.record.parameters || {}),
      confirmation_required: true,
      pending_action_saved: true,
      pending_action_id: outcome.record.pending_action_id,
      pending_action_state: outcome.record.state,
      confirmation_received: true,
      confirmation_match: true,
      pending_action_recovered: true,
      execution_started: true,
      handler_selected: outcome.record.handler,
      n8n_requested: outcome.record.handler === 'n8n',
      n8n_status: result.http_status,
      provider_result: result,
      execution_completed: outcome.record.state === 'COMPLETED',
      backend_pid_before: context.backendPidBefore || process.pid,
      backend_pid_after: process.pid,
      error_type: outcome.record.state === 'FAILED' ? (result.error_type || result.error?.code || 'PROVIDER_ERROR') : null,
      error_message_safe: outcome.record.state === 'FAILED' ? result.message : null,
    }).catch(() => null);
  }
  return outcome;
}

export function pendingActionRoute(record = {}) {
  return {
    kind: 'n8n_action',
    provider: record.provider || 'n8n',
    confidence: 1,
    payload: `[confirmed pending action ${safeIdentifier(record.pending_action_id, 80)}]`,
    data: {
      action: record.action,
      provider: record.provider || 'n8n',
      route: record.route || '',
      parameters: { ...(record.parameters || {}) },
      request_id: record.idempotency_key,
      payload: {
        ...(record.parameters || {}),
        confirmed: true,
        request_id: record.idempotency_key,
      },
      confirmed: true,
      requires_confirmation: true,
      handler: record.handler,
      workflow: record.workflow,
      pending_action_id: record.pending_action_id,
    },
    signals: ['pending-action', 'confirmed'],
  };
}

export function actionRequiresConfirmation(action, payload = {}) {
  if (!CONFIRMATION_REQUIRED.has(action)) return false;
  if (payload.dry_run === true) return false;
  return true;
}

export function confirmedByPayload(payload = {}) {
  return payload.confirmed === true;
}

export function guardConfirmation(action, payload = {}, tool = {}) {
  if (payload.dry_run === true) {
    return { ok: true, requires_confirmation: false };
  }

  const required = tool.requires_confirmation === true || actionRequiresConfirmation(action, payload);
  if (!required || confirmedByPayload(payload)) {
    return { ok: true, requires_confirmation: false };
  }

  return {
    ok: false,
    requires_confirmation: true,
    state: 'confirmation_required',
    action,
    message: 'Necesito confirmacion antes de ejecutar esa accion local.',
    preview: {
      action,
      source: payload.source || payload.target || '',
      destination: payload.destination || '',
      dry_run_available: true,
      parameters: { ...(payload.parameters || payload.params || {}) },
    },
  };
}
