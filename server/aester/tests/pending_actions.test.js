import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  confirmationCommand,
  finishPendingAction,
  handlePendingActionCommand,
  markPendingActionExecuting,
  pendingActionRoute,
  savePendingAction,
} from '../actions/confirmation_guard.js';

const directory = path.join(os.tmpdir(), `aester-pending-actions-${randomUUID()}`);
process.env.AESTER_PENDING_ACTIONS_PATH = path.join(directory, 'pending.json');
process.env.AESTER_CONFIRMATION_TRACE_PATH = path.join(directory, 'trace.jsonl');

function gmailRoute(requestId, subject = 'Prueba determinista') {
  return {
    kind: 'n8n_action',
    provider: 'n8n',
    payload: 'Crea un borrador de prueba con contenido reservado',
    data: {
      action: 'gmail_draft',
      route: 'gmail',
      request_id: requestId,
      requires_confirmation: true,
      parameters: { to: 'test@example.com', subject, message: 'contenido exacto' },
      payload: { to: 'test@example.com', subject, message: 'contenido exacto', request_id: requestId, confirmed: false },
    },
  };
}

try {
  assert.equal(confirmationCommand('Sí, confirmo.'), 'confirm');
  assert.equal(confirmationCommand('adelante'), 'confirm');
  assert.equal(confirmationCommand('hazlo'), 'confirm');
  assert.equal(confirmationCommand('autorizo'), 'confirm');
  assert.equal(confirmationCommand('no lo hagas'), 'cancel');
  assert.equal(confirmationCommand('cuéntame algo'), null);

  const identity = { source: 'web', sessionId: 'session-a', userId: 'user-a', turnId: 'turn-original' };
  const saved = await savePendingAction(gmailRoute('request-a'), identity);
  assert.equal(saved.state, 'PENDING_CONFIRMATION');
  assert.equal(saved.session_id, 'session-a');
  assert.equal(saved.turn_id, 'turn-original');
  assert.deepEqual(saved.parameters, { to: 'test@example.com', subject: 'Prueba determinista', message: 'contenido exacto' });

  const wrongSession = await handlePendingActionCommand('Confirmo', { ...identity, sessionId: 'session-b', turnId: 'turn-wrong' });
  assert.equal(wrongSession.status, 'not_found');

  const confirmed = await handlePendingActionCommand('Confirmo', { ...identity, turnId: 'turn-confirm' });
  assert.equal(confirmed.status, 'confirmed');
  assert.equal(confirmed.record.pending_action_id, saved.pending_action_id);
  const recoveredRoute = pendingActionRoute(confirmed.record);
  assert.equal(recoveredRoute.data.action, 'gmail_draft');
  assert.equal(recoveredRoute.data.payload.request_id, 'request-a');
  assert.equal(recoveredRoute.data.payload.confirmed, true);
  assert.equal(recoveredRoute.data.payload.message, 'contenido exacto');

  const executing = await markPendingActionExecuting(saved.pending_action_id);
  assert.equal(executing.ok, true);
  assert.equal(executing.record.state, 'EXECUTING');
  const completed = await finishPendingAction(saved.pending_action_id, {
    ok: true,
    provider: 'n8n',
    request_id: 'request-a',
    http_status: 200,
    message: 'Borrador creado',
  });
  assert.equal(completed.record.state, 'COMPLETED');

  const duplicate = await handlePendingActionCommand('Confirmo', { ...identity, turnId: 'turn-duplicate' });
  assert.equal(duplicate.status, 'duplicate');

  const cancelIdentity = { source: 'telegram', sessionId: 'chat-1', userId: 'user-1', turnId: 'turn-cancel-request' };
  const cancelSaved = await savePendingAction(gmailRoute('request-cancel', 'Cancelar'), cancelIdentity);
  const rejected = await handlePendingActionCommand('Olvídalo', { ...cancelIdentity, turnId: 'turn-cancel' });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.record.pending_action_id, cancelSaved.pending_action_id);
  assert.equal(rejected.record.state, 'REJECTED');

  const expiredIdentity = { source: 'web', sessionId: 'session-expired', userId: 'user-a', turnId: 'turn-expired-request', nowMs: 1_000, ttlMs: 10 };
  await savePendingAction(gmailRoute('request-expired', 'Expirar'), expiredIdentity);
  const expired = await handlePendingActionCommand('Autorizo', { ...expiredIdentity, turnId: 'turn-expired-confirm', nowMs: 2_000 });
  assert.equal(expired.status, 'expired');

  const ambiguousIdentity = { source: 'web', sessionId: 'session-ambiguous', userId: 'user-a', turnId: 'turn-ambiguous' };
  await savePendingAction(gmailRoute('request-ambiguous-1', 'Uno'), ambiguousIdentity);
  await savePendingAction(gmailRoute('request-ambiguous-2', 'Dos'), { ...ambiguousIdentity, turnId: 'turn-ambiguous-2' });
  const ambiguous = await handlePendingActionCommand('Confirmo', { ...ambiguousIdentity, turnId: 'turn-ambiguous-confirm' });
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.records.length, 2);

  console.log('pending action lifecycle tests ok');
} finally {
  delete process.env.AESTER_PENDING_ACTIONS_PATH;
  delete process.env.AESTER_CONFIRMATION_TRACE_PATH;
  await rm(directory, { recursive: true, force: true });
}
