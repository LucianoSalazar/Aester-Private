import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(os.tmpdir(), 'aester-semantic-'));
const facts = path.join(temp, 'facts.jsonl');
const rows = [
  { id: 'pref-1', type: 'preference', content: 'Prefiere respuestas breves', active: true, created_at: '2025-01-01T00:00:00.000Z', semantic_key: 'preference.response_length' },
  { id: 'pref-2', type: 'preference', content: 'Prefiere respuestas detalladas', active: true, created_at: '2026-01-01T00:00:00.000Z', semantic_key: 'preference.response_length' },
  { id: 'ep-1', type: 'episodic', content: 'Un recuerdo', active: true, created_at: '2026-01-01T00:00:00.000Z' },
];
await writeFile(facts, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`, 'utf8');

function run(script, args = []) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, AESTER_MEMORY_DIR: temp },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

try {
  const validity = run('scripts/migrate_semantic_validity.mjs', ['--apply']);
  assert.equal(validity.changed, 3);
  const audit = run('scripts/audit_semantic_memory.mjs');
  assert.equal(audit.contradiction_count, 1);
  assert.equal(audit.marked_for_review, 2);
  const applied = run('scripts/audit_semantic_memory.mjs', ['--apply']);
  assert.equal(applied.marked_for_review, 2);
  const stored = (await readFile(facts, 'utf8')).trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(stored.find((row) => row.id === 'pref-1').review_status, 'review');
  assert.equal(stored.find((row) => row.id === 'ep-1').review_status, 'current');
  console.log(JSON.stringify({ ok: true, contradictions: 1, marked_for_review: 2 }));
} finally {
  await rm(temp, { recursive: true, force: true });
}
