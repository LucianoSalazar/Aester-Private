import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { logConfirmationTrace } from '../actions/confirmation_guard.js';

const directory = path.join(os.tmpdir(), `aester-confirmation-trace-${randomUUID()}`);
const traceFile = path.join(directory, 'trace.jsonl');
process.env.AESTER_CONFIRMATION_TRACE_PATH = traceFile;

try {
  await logConfirmationTrace({
    event: 'pending_requested',
    turn_id: 'turn-test-1',
    source: 'web',
    original_text: 'Crea un borrador para personal@example.com con mensaje: contenido privado token=super-secret',
    intent: 'tool',
    action: 'gmail_draft',
    parameters_present: ['to', 'subject', 'message'],
    confirmation_required: true,
    provider_result: { ok: true, data: { draftId: 'opaque-provider-id' } },
    backend_pid_before: process.pid,
  });

  const raw = await readFile(traceFile, 'utf8');
  const record = JSON.parse(raw.trim());
  assert.equal(record.event, 'pending_requested');
  assert.equal(record.action, 'gmail_draft');
  assert.deepEqual(record.parameters_present, ['to', 'subject', 'message']);
  assert.equal(record.provider_result.draft_id_present, true);
  assert.ok(!raw.includes('personal@example.com'));
  assert.ok(!raw.includes('contenido privado'));
  assert.ok(!raw.includes('super-secret'));
  assert.ok(!raw.includes('opaque-provider-id'));
  console.log('confirmation trace tests ok');
} finally {
  delete process.env.AESTER_CONFIRMATION_TRACE_PATH;
  await rm(directory, { recursive: true, force: true });
}
