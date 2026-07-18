import assert from 'node:assert/strict';
import { purgeMemory } from '../server/aester/memory/memory_store.js';

const baseUrl = process.env.AESTER_BASE_URL || 'http://127.0.0.1:9999';
const stamp = Date.now().toString().slice(-8);
const context = {
  user_id: `phase5-api-${stamp}`,
  session_id: `phase5-session-${stamp}`,
  conversation_id: `phase5-conversation-${stamp}`,
};
const temporaryProject = 'Guion Esmeralda';
const persistentProject = 'Archivo Coral';

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${baseUrl}${path}`, { ...options, signal: controller.signal });
    const payload = await response.json();
    assert.equal(response.ok, true, JSON.stringify(payload));
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

async function chat(message) {
  return request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, ...context }),
  });
}

const query = new URLSearchParams(context);

try {
  const temporary = await chat(
    `Recuerda durante esta conversación que mi proyecto se llama ${temporaryProject}, su fuente principal es Paula y vence el jueves a las 13:00.`,
  );
  assert.equal(temporary.ok, true);
  assert.equal(temporary.memory_transaction?.verified, true);
  assert.match(temporary.memory_transaction?.id || '', /^tx-/);
  assert.deepEqual(temporary.memory_transaction?.verification?.mismatches, []);

  const temporaryRead = await request(`/api/memory/session?${query}`);
  const temporaryItem = temporaryRead.items.find((item) => item.title === temporaryProject);
  assert.equal(temporaryItem?.attributes?.primary_source, 'Paula');
  assert.equal(temporaryItem?.attributes?.deadline, 'jueves a las 13:00');

  const persistent = await chat(
    `Guarda de forma persistente que mi proyecto ${persistentProject} tiene como fuente principal a Andrés y vence el lunes a las 11:00.`,
  );
  assert.equal(persistent.ok, true);
  assert.equal(persistent.memory_transaction?.verified, true);
  assert.match(persistent.memory_transaction?.id || '', /^tx-/);
  assert.deepEqual(persistent.memory_transaction?.verification?.mismatches, []);

  const persistentRead = await request(`/api/memory/list?${query}`);
  const persistentItem = persistentRead.items.find((item) => item.title === persistentProject);
  assert.equal(persistentItem?.attributes?.primary_source, 'Andrés');
  assert.equal(persistentItem?.attributes?.deadline, 'lunes a las 11:00');

  console.log(JSON.stringify({
    ok: true,
    temporary: {
      transaction: temporary.memory_transaction,
      reread: temporaryItem,
    },
    persistent: {
      transaction: persistent.memory_transaction,
      reread: persistentItem,
    },
  }, null, 2));
} finally {
  await purgeMemory(persistentProject, 'phase5_api_probe_cleanup', {
    userId: context.user_id,
    sessionId: context.session_id,
    conversationId: context.conversation_id,
  });
}
