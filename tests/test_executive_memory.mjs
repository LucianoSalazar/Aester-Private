import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(os.tmpdir(), 'aester-executive-'));
process.env.AESTER_EXECUTIVE_DB = path.join(temp, 'executive.sqlite');
process.env.AESTER_MEMORY_DIR = temp;

const store = await import(`../server/aester/memory/executive_store.js?test=${Date.now()}`);
try {
  const created = store.createTaskState({
    id: 'task-test',
    objective: 'Validar memoria ejecutiva',
    remaining: ['leer', 'probar'],
    decisions: ['usar SQLite embebido'],
  });
  assert.equal(created.status, 'active');
  assert.deepEqual(created.remaining, ['leer', 'probar']);

  const working = store.upsertWorkingMemory({
    id: 'work-test',
    task_id: created.id,
    current_focus: 'probar escritura y lectura',
    context: { phase: 2 },
  });
  assert.equal(working.context.phase, 2);

  store.recordTaskStep({
    task_id: created.id,
    step_index: 0,
    attempt: 0,
    tool_name: 'memory_test',
    input: { safe: true },
    output: { ok: true },
    status: 'completed',
  });
  assert.equal(store.listTaskSteps(created.id).length, 1);

  const completed = store.updateTaskState(created.id, { status: 'completed', remaining: [] });
  assert.equal(completed.status, 'completed');
  assert.deepEqual(completed.remaining, []);
  assert.equal(store.getExecutiveSchema().length, 3);
  console.log(JSON.stringify({ ok: true, task: completed, schema_tables: 3 }));
} finally {
  store.closeExecutiveDatabase();
  await rm(temp, { recursive: true, force: true });
}
