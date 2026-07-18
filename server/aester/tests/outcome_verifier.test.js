import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyActionOutcome } from '../actions/outcome_verifier.js';

const spotifyMissing = await verifyActionOutcome('spotify.search', {
  ok: true,
  opened: true,
  target: 'spotify:search:jazz',
}, {
  processProbe: async () => false,
  sleep: async () => {},
});
assert.equal(spotifyMissing.ok, false);
assert.equal(spotifyMissing.state, 'verification_failed');
assert.match(spotifyMissing.message, /no pude comprobar/i);

const spotifyObserved = await verifyActionOutcome('spotify.search', {
  ok: true,
  opened: true,
  target: 'spotify:search:jazz',
}, {
  processProbe: async () => true,
});
assert.equal(spotifyObserved.ok, true);
assert.equal(spotifyObserved.state, 'effect_observed');
assert.equal(spotifyObserved.observed, true);

const youtubeDispatch = await verifyActionOutcome('youtube.search', {
  ok: true,
  opened: true,
  target: 'https://www.youtube.com/results?search_query=jazz',
});
assert.equal(youtubeDispatch.ok, true);
assert.equal(youtubeDispatch.state, 'dispatch_confirmed');
assert.doesNotMatch(youtubeDispatch.message, /abri|abrí/i);
assert.match(youtubeDispatch.message, /no puede confirmar/i);

const root = mkdtempSync(join(tmpdir(), 'aester-outcome-'));
try {
  const folder = join(root, 'created');
  mkdirSync(folder);
  const folderOutcome = await verifyActionOutcome('create_folder', {
    ok: true,
    state: 'created',
    path: folder,
  });
  assert.equal(folderOutcome.ok, true);
  assert.equal(folderOutcome.observed, true);

  const file = join(root, 'created.docx');
  writeFileSync(file, 'test');
  const fileOutcome = await verifyActionOutcome('create_word_document', {
    ok: true,
    state: 'created',
    path: file,
  });
  assert.equal(fileOutcome.ok, true);
  assert.equal(fileOutcome.observed, true);

  const missingOutcome = await verifyActionOutcome('create_word_document', {
    ok: true,
    state: 'created',
    path: join(root, 'missing.docx'),
  });
  assert.equal(missingOutcome.ok, false);
  assert.equal(missingOutcome.state, 'verification_failed');
} finally {
  rmSync(root, { recursive: true, force: true });
}

const dryRun = await verifyActionOutcome('spotify.search', {
  ok: true,
  state: 'dry_run',
  message: 'Busqueda preparada.',
});
assert.equal(dryRun.ok, true);
assert.equal(dryRun.state, 'dry_run');
assert.equal(dryRun.observed, false);

console.log('outcome verifier tests ok');
