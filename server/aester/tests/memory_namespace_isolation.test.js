import assert from 'node:assert/strict';
import {
  addMemory,
  clearTemporaryMemories,
  getEntityMemory,
  getSessionEntity,
  listMemory,
  listSessionEntities,
  purgeMemory,
  searchMemory,
  upsertEntityMemory,
  upsertSessionEntity,
} from '../memory/memory_store.js';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const userA = `namespace-user-a-${stamp}`;
const userB = `namespace-user-b-${stamp}`;
const sessionA = `namespace-session-a-${stamp}`;
const sessionB = `namespace-session-b-${stamp}`;
const conversationA = `namespace-conversation-a-${stamp}`;
const conversationB = `namespace-conversation-b-${stamp}`;
const compactStamp = `${Date.now().toString().slice(-9)}${Math.random().toString(16).slice(2, 6)}`;
const entityId = `temp-${compactStamp}`;
const persistentEntityId = `persist-${compactStamp}`;

const contextA = { userId: userA, sessionId: sessionA, conversationId: conversationA };
const contextOtherSession = { userId: userA, sessionId: sessionB, conversationId: conversationB };
const contextOtherConversation = { userId: userA, sessionId: sessionA, conversationId: conversationB };
const contextOtherUser = { userId: userB, sessionId: sessionA, conversationId: conversationA };

try {
  const temporary = upsertSessionEntity(contextA, {
    entity_id: entityId,
    title: 'Entidad temporal aislada',
    attributes: { source: 'test-a' },
  });
  assert.equal(temporary.success, true);
  assert.equal(getSessionEntity(contextA, entityId)?.attributes?.source, 'test-a');
  assert.equal(getSessionEntity(contextOtherSession, entityId), null);
  assert.equal(getSessionEntity(contextOtherConversation, entityId), null);
  assert.equal(getSessionEntity(contextOtherUser, entityId), null);
  assert.equal(listSessionEntities(contextA).length, 1);
  assert.equal(listSessionEntities(contextOtherSession).length, 0);

  const persistent = await upsertEntityMemory({
    ...contextA,
    entity_id: persistentEntityId,
    title: 'Entidad persistente aislada',
    content: `contenido persistente ${stamp}`,
    attributes: { state: 'active' },
    source: 'system',
  });
  assert.equal(persistent.success, true);

  // Persistent memory intentionally survives a new conversation for the same user.
  assert.equal((await getEntityMemory(persistentEntityId, contextOtherSession))?.id, persistent.memory_id);
  assert.equal(await getEntityMemory(persistentEntityId, contextOtherUser), null);
  assert.ok((await searchMemory(stamp, contextOtherSession)).some((item) => item.id === persistent.memory_id));
  assert.equal((await searchMemory(stamp, contextOtherUser)).some((item) => item.id === persistent.memory_id), false);
  assert.ok((await listMemory(contextA)).some((item) => item.id === persistent.memory_id));
  assert.equal((await listMemory(contextOtherUser)).some((item) => item.id === persistent.memory_id), false);

  const generic = await addMemory({
    ...contextA,
    type: 'episodic',
    content: `hecho aislado ${stamp}`,
    source: 'system',
  });
  assert.equal(generic.ok, true);
  assert.ok((await searchMemory(`hecho aislado ${stamp}`, contextA)).some((item) => item.id === generic.item.id));
  assert.equal((await searchMemory(`hecho aislado ${stamp}`, contextOtherUser)).some((item) => item.id === generic.item.id), false);

  const clearedOther = await clearTemporaryMemories(contextOtherSession);
  assert.equal(clearedOther.count, 0);
  assert.ok(getSessionEntity(contextA, entityId));
  const clearedA = await clearTemporaryMemories(contextA);
  assert.equal(clearedA.count, 1);
  assert.equal(getSessionEntity(contextA, entityId), null);
} finally {
  await purgeMemory(persistentEntityId, 'namespace_test_cleanup', contextA);
  await purgeMemory(`hecho aislado ${stamp}`, 'namespace_test_cleanup', contextA);
  await clearTemporaryMemories(contextA);
  await clearTemporaryMemories(contextOtherSession);
  await clearTemporaryMemories(contextOtherConversation);
  await clearTemporaryMemories(contextOtherUser);
}

console.log('memory namespace isolation tests ok');
