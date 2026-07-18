import assert from 'node:assert/strict';
import { handleStructuredMemoryTurn } from '../memory/memory_writer.js';
import {
  clearTemporaryMemories,
  listMemory,
  listSessionEntities,
  purgeMemory,
} from '../memory/memory_store.js';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const context = {
  userId: `scope-lifecycle-${stamp}`,
  sessionId: `scope-session-${stamp}`,
  conversationId: `scope-conversation-${stamp}`,
};
const temporaryProject = 'Agenda Efímera';
const persistentProject = 'Archivo Duradero';

try {
  const temporary = await handleStructuredMemoryTurn(
    `Recuerda durante esta conversación que mi proyecto se llama ${temporaryProject}, su fuente principal es Laura y vence el sábado a las 10:00.`,
    { ...context, operation: 'write' },
  );
  const persistent = await handleStructuredMemoryTurn(
    `Guarda de forma persistente que mi proyecto ${persistentProject} tiene como fuente principal a Pablo y vence el domingo a las 11:00.`,
    { ...context, operation: 'write' },
  );
  assert.equal(temporary.scope, 'conversation');
  assert.equal(persistent.scope, 'persistent');

  const temporaryRows = listSessionEntities(context);
  const persistentRows = await listMemory(context);
  assert.ok(temporaryRows.some((item) => item.title === temporaryProject));
  assert.equal(temporaryRows.some((item) => item.title === persistentProject), false);
  assert.ok(persistentRows.some((item) => item.title === persistentProject));
  assert.equal(persistentRows.some((item) => item.title === temporaryProject), false);

  const temporaryRead = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${temporaryProject}?`,
    { ...context, operation: 'read' },
  );
  const persistentRead = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${persistentProject}?`,
    { ...context, operation: 'read' },
  );
  assert.deepEqual(temporaryRead.scopes_found, ['conversation']);
  assert.deepEqual(persistentRead.scopes_found, ['persistent']);

  await clearTemporaryMemories(context);
  const afterTemporaryClear = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${temporaryProject}?`,
    { ...context, operation: 'read' },
  );
  const persistentAfterClear = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${persistentProject}?`,
    { ...context, operation: 'read' },
  );
  assert.equal(afterTemporaryClear.records_found, 0);
  assert.equal(persistentAfterClear.records_found, 1);
  assert.deepEqual(persistentAfterClear.scopes_found, ['persistent']);
} finally {
  await purgeMemory(persistentProject, 'scope_lifecycle_test_cleanup', context);
  await clearTemporaryMemories(context);
}

console.log('memory scope lifecycle tests ok');
