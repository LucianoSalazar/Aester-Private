import assert from 'node:assert/strict';
import {
  handleStructuredMemoryTurn,
  verifiedWriteConfirmation,
} from '../memory/memory_writer.js';
import {
  addMemory,
  clearTemporaryMemories,
  getEntityMemory,
  getSessionEntity,
  purgeMemory,
  readMemoryById,
  verifyMemorySnapshot,
} from '../memory/memory_store.js';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const context = {
  userId: `read-after-write-${stamp}`,
  sessionId: `read-after-write-session-${stamp}`,
  conversationId: `read-after-write-conversation-${stamp}`,
};
const temporaryProject = 'Crónica Violeta';
const persistentProject = 'Informe Abedul';
const genericFact = `hecho read after write ${stamp}`;

try {
  const temporary = await handleStructuredMemoryTurn(
    `Recuerda durante esta conversación que mi proyecto se llama ${temporaryProject}, su fuente principal es Nora y vence el viernes a las 17:00.`,
    { ...context, operation: 'write' },
  );
  assert.equal(temporary.ok, true);
  assert.equal(temporary.transaction?.verified, true);
  assert.match(temporary.transaction?.id || '', /^tx-/);
  const temporaryRead = getSessionEntity(context, temporary.entity.id);
  assert.equal(temporaryRead?.attributes?.primary_source, 'Nora');
  assert.equal(temporaryRead?.attributes?.deadline, 'viernes a las 17:00');

  const persistent = await handleStructuredMemoryTurn(
    `Guarda de forma persistente que mi proyecto ${persistentProject} tiene como fuente principal a Sergio y vence el martes a las 08:00.`,
    { ...context, operation: 'write' },
  );
  assert.equal(persistent.ok, true);
  assert.equal(persistent.transaction?.verified, true);
  assert.match(persistent.transaction?.id || '', /^tx-/);
  const persistentRead = await getEntityMemory(persistent.entity.id, context);
  assert.equal(persistentRead?.attributes?.primary_source, 'Sergio');
  assert.equal(persistentRead?.attributes?.deadline, 'martes a las 08:00');

  const generic = await addMemory({
    ...context,
    type: 'episodic',
    content: genericFact,
    summary: genericFact,
    source: 'system',
  });
  assert.equal(generic.ok, true);
  assert.equal(generic.verified, true);
  assert.equal(generic.transaction?.verified, true);
  const genericRead = await readMemoryById(generic.item.id, context);
  assert.equal(genericRead?.content, genericFact);

  const mismatch = verifyMemorySnapshot({ content: 'esperado' }, { content: 'distinto' }, ['content']);
  assert.equal(mismatch.ok, false);
  assert.deepEqual(mismatch.mismatches, ['content']);

  const rejectedConfirmation = verifiedWriteConfirmation({
    success: true,
    verified: false,
    transaction: { verified: false },
  }, 'Listo, guardado.');
  assert.equal(rejectedConfirmation.verified, false);
  assert.match(rejectedConfirmation.text, /^No pude verificar/i);
  assert.doesNotMatch(rejectedConfirmation.text, /^Listo/i);
} finally {
  await purgeMemory(persistentProject, 'read_after_write_test_cleanup', context);
  await purgeMemory(genericFact, 'read_after_write_test_cleanup', context);
  await clearTemporaryMemories(context);
}

console.log('memory read-after-write tests ok');
