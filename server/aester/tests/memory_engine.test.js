import assert from 'node:assert/strict';
import {
  addMemory,
  deactivateMemory,
  deduplicateMemory,
  getMemoryStatus,
  searchMemory,
} from '../memory/memory_store.js';

const stamp = Date.now();
const content = `preferencia temporal de prueba memoria engine ${stamp}`;

const added = await addMemory({
  type: 'preference',
  content,
  summary: content,
  source: 'system',
  confidence: 0.9,
  importance: 0.7,
  tags: ['test', 'temporal'],
});
assert.equal(added.ok, true);
assert.equal(added.item.type, 'preference');

const duplicate = await addMemory({
  type: 'preference',
  content,
  summary: content,
  source: 'system',
  tags: ['test', 'temporal'],
});
assert.equal(duplicate.ok, true);
assert.equal(duplicate.duplicate, true);

const found = await searchMemory(content, { limit: 5 });
assert.ok(found.some((item) => item.content.includes(content)));

const deduped = await deduplicateMemory();
assert.equal(deduped.ok, true);

const forgotten = await deactivateMemory(added.item.id, 'automated_test_cleanup');
assert.equal(forgotten.ok, true);
assert.equal(forgotten.count, 1);

const status = await getMemoryStatus();
assert.equal(status.ok, true);
assert.equal(status.store, 'jsonl');

console.log('memory engine tests ok');
