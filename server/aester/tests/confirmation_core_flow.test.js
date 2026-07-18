import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { handleAesterChat } from '../core.js';

const directory = path.join(os.tmpdir(), `aester-confirmation-core-${randomUUID()}`);
process.env.AESTER_PENDING_ACTIONS_PATH = path.join(directory, 'pending.json');
process.env.AESTER_CONFIRMATION_TRACE_PATH = path.join(directory, 'trace.jsonl');

const calls = [];
const toolRunner = async (route) => {
  calls.push(structuredClone(route));
  if (route.data.parameters.subject === 'Caso proveedor') {
    return {
      ok: false,
      provider: 'n8n',
      action: 'gmail_draft',
      request_id: route.data.request_id,
      status: 'offline',
      http_status: 502,
      message: 'No pude completar la accion porque el cerebro de conexiones no respondio.',
      error: { code: 'N8N_UNAVAILABLE' },
    };
  }
  return {
    ok: true,
    provider: 'n8n',
    action: 'gmail_draft',
    request_id: route.data.request_id,
    http_status: 200,
    message: 'El borrador quedo creado en Gmail. No se envio ningun correo.',
    data: { draftId: 'draft-observable-test' },
  };
};

function context(sessionId, turnId) {
  return { source: 'web', sessionId, userId: 'authorized-test', turnId, toolRunner };
}

function draftRequest(subject) {
  return `Crea un borrador en Gmail dirigido a test@example.com, con asunto ${subject} y mensaje: contenido de prueba. No lo envies.`;
}

try {
  const pid = process.pid;
  const initial = await handleAesterChat(draftRequest('Flujo determinista'), context('session-a', 'turn-a-request'));
  assert.equal(initial.toolResult.state, 'PENDING_CONFIRMATION');
  assert.equal(initial.diagnostics.llm_used, false);
  assert.equal(calls.length, 0);
  assert.equal(initial.route.data.action, 'gmail_draft');
  assert.equal(Object.hasOwn(initial.route.data, 'parameters'), false);

  const wrongSession = await handleAesterChat('Confirmo', context('session-b', 'turn-wrong'));
  assert.equal(wrongSession.error_type, 'ACTION_NOT_FOUND');
  assert.equal(wrongSession.diagnostics.llm_used, false);
  assert.equal(calls.length, 0);

  const confirmed = await handleAesterChat('Confirmo', context('session-a', 'turn-a-confirm'));
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.model, 'aester-confirmation-engine');
  assert.equal(confirmed.diagnostics.llm_used, false);
  assert.equal(confirmed.diagnostics.backend_pid_before, pid);
  assert.equal(confirmed.diagnostics.backend_pid_after, pid);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.payload.confirmed, true);
  assert.equal(calls[0].data.parameters.subject, 'Flujo determinista');
  assert.equal(calls[0].data.parameters.message, 'contenido de prueba. No lo envies.');

  const duplicate = await handleAesterChat('Sí, confirmo', context('session-a', 'turn-a-duplicate'));
  assert.equal(duplicate.error_type, 'DUPLICATE_ACTION');
  assert.equal(calls.length, 1);

  const cancelInitial = await handleAesterChat(draftRequest('Cancelar'), context('session-cancel', 'turn-cancel-request'));
  assert.equal(cancelInitial.toolResult.state, 'PENDING_CONFIRMATION');
  const cancelled = await handleAesterChat('No lo hagas', context('session-cancel', 'turn-cancel'));
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.toolResult.state, 'REJECTED');
  assert.equal(calls.length, 1);

  const noPending = await handleAesterChat('Autorizo', context('session-empty', 'turn-empty'));
  assert.equal(noPending.error_type, 'ACTION_NOT_FOUND');
  assert.equal(noPending.diagnostics.llm_used, false);
  assert.equal(calls.length, 1);

  process.env.AESTER_PENDING_ACTION_TTL_MS = '1';
  await handleAesterChat(draftRequest('Expirar'), context('session-expired', 'turn-expired-request'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  const expired = await handleAesterChat('Confirmo', context('session-expired', 'turn-expired-confirm'));
  assert.equal(expired.error_type, 'CONFIRMATION_EXPIRED');
  assert.equal(calls.length, 1);
  delete process.env.AESTER_PENDING_ACTION_TTL_MS;

  const failureInitial = await handleAesterChat(draftRequest('Caso proveedor'), context('session-failure', 'turn-failure-request'));
  assert.equal(failureInitial.toolResult.state, 'PENDING_CONFIRMATION');
  const failed = await handleAesterChat('Hazlo', context('session-failure', 'turn-failure-confirm'));
  assert.equal(failed.ok, false);
  assert.equal(failed.error_type, 'N8N_UNAVAILABLE');
  assert.equal(failed.fallback_used, false);
  assert.equal(failed.model, 'aester-confirmation-engine');
  assert.ok(!failed.text.toLowerCase().includes('motor local'));
  assert.equal(process.pid, pid);
  assert.equal(calls.length, 2);

  console.log('confirmation core flow tests ok');
} finally {
  delete process.env.AESTER_PENDING_ACTION_TTL_MS;
  delete process.env.AESTER_PENDING_ACTIONS_PATH;
  delete process.env.AESTER_CONFIRMATION_TRACE_PATH;
  await rm(directory, { recursive: true, force: true });
}
