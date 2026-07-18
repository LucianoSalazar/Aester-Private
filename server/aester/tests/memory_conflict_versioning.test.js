import assert from 'node:assert/strict';
import { handleStructuredMemoryTurn } from '../memory/memory_writer.js';
import {
  clearTemporaryMemories,
  getEntityMemory,
  getSessionEntity,
  purgeMemory,
} from '../memory/memory_store.js';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const context = {
  userId: `conflict-version-${stamp}`,
  sessionId: `conflict-session-${stamp}`,
  conversationId: `conflict-conversation-${stamp}`,
};
const temporaryProject = 'Crónica Horizonte';
const persistentProject = 'Dossier Laguna';

try {
  await handleStructuredMemoryTurn(
    `Recuerda durante esta conversación que mi proyecto se llama ${temporaryProject}, su fuente principal es Teresa y vence el viernes a las 18:00.`,
    { ...context, operation: 'write' },
  );
  const temporaryUpdate = await handleStructuredMemoryTurn(
    `Actualiza ${temporaryProject}: la fuente principal ahora es Mónica y la fecha límite cambió al domingo a las 09:00.`,
    { ...context, operation: 'update' },
  );
  assert.equal(temporaryUpdate.ok, true);
  assert.equal(temporaryUpdate.transaction?.verified, true);
  const temporary = getSessionEntity(context, temporaryUpdate.entity.id);
  assert.equal(temporary?.attributes?.primary_source, 'Mónica');
  assert.equal(temporary?.attributes?.deadline, 'domingo a las 09:00');
  assert.ok(temporary?.attribute_history?.some((entry) => (
    entry.attribute === 'primary_source'
      && entry.value === 'Teresa'
      && entry.replaced_by === 'Mónica'
      && entry.status === 'superseded'
      && entry.valid_until
  )));
  const temporaryRead = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${temporaryProject}?`,
    { ...context, operation: 'read' },
  );
  assert.match(temporaryRead.text, /Mónica/);
  assert.doesNotMatch(temporaryRead.text, /Teresa/);

  await handleStructuredMemoryTurn(
    `Guarda de forma persistente que mi proyecto ${persistentProject} tiene como fuente principal a Ricardo y vence el lunes a las 10:00.`,
    { ...context, operation: 'write' },
  );
  const persistentUpdate = await handleStructuredMemoryTurn(
    `Actualiza ${persistentProject}: la fuente principal ahora es Isabel y la fecha límite cambió al martes a las 11:00.`,
    { ...context, operation: 'update' },
  );
  assert.equal(persistentUpdate.ok, true);
  assert.equal(persistentUpdate.transaction?.verified, true);
  const persistent = await getEntityMemory(persistentUpdate.entity.id, context);
  assert.equal(persistent?.attributes?.primary_source, 'Isabel');
  assert.equal(persistent?.attributes?.deadline, 'martes a las 11:00');
  assert.ok(persistent?.attribute_history?.some((entry) => (
    entry.attribute === 'primary_source'
      && entry.value === 'Ricardo'
      && entry.replaced_by === 'Isabel'
      && entry.status === 'superseded'
      && entry.valid_until
  )));
  const persistentRead = await handleStructuredMemoryTurn(
    `¿Qué recuerdas de ${persistentProject}?`,
    { ...context, operation: 'read' },
  );
  assert.match(persistentRead.text, /Isabel/);
  assert.doesNotMatch(persistentRead.text, /Ricardo/);
} finally {
  await purgeMemory(persistentProject, 'conflict_version_test_cleanup', context);
  await clearTemporaryMemories(context);
}

console.log('memory conflict versioning tests ok');
