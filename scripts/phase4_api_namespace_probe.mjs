import assert from 'node:assert/strict';

const baseUrl = process.env.AESTER_BASE_URL || 'http://127.0.0.1:9999';
const stamp = Date.now().toString().slice(-8);
const userId = `phase4-api-${stamp}`;
const sessionA = `phase4-a-${stamp}`;
const sessionB = `phase4-b-${stamp}`;
const conversationA = `phase4-conversation-a-${stamp}`;
const conversationB = `phase4-conversation-b-${stamp}`;
const projectA = 'Bitácora Roble';
const projectB = 'Mapa Índigo';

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

async function chat(message, sessionId, conversationId) {
  return request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      message,
      user_id: userId,
      session_id: sessionId,
      conversation_id: conversationId,
    }),
  });
}

async function sessionMemory(sessionId, conversationId) {
  const query = new URLSearchParams({
    user_id: userId,
    session_id: sessionId,
    conversation_id: conversationId,
  });
  return request(`/api/memory/session?${query}`);
}

const writeA = await chat(
  `Recuerda durante esta conversación que mi proyecto se llama ${projectA}, su fuente principal es Irene y vence el miércoles a las 14:00.`,
  sessionA,
  conversationA,
);
const writeB = await chat(
  `Recuerda durante esta conversación que mi proyecto se llama ${projectB}, su fuente principal es Tomás y vence el jueves a las 09:00.`,
  sessionB,
  conversationB,
);

assert.match(writeA.text, /durante esta conversación/i);
assert.match(writeB.text, /durante esta conversación/i);
assert.deepEqual(writeA.context, {
  user_id: userId,
  session_id: sessionA,
  conversation_id: conversationA,
  namespace: `temporary:${userId}:${sessionA}:${conversationA}`,
});
assert.deepEqual(writeB.context, {
  user_id: userId,
  session_id: sessionB,
  conversation_id: conversationB,
  namespace: `temporary:${userId}:${sessionB}:${conversationB}`,
});

const memoryA = await sessionMemory(sessionA, conversationA);
const memoryB = await sessionMemory(sessionB, conversationB);
const titlesA = memoryA.items.map((item) => item.title);
const titlesB = memoryB.items.map((item) => item.title);

assert.ok(titlesA.includes(projectA), JSON.stringify({ projectA, memoryA }, null, 2));
assert.equal(titlesA.includes(projectB), false);
assert.ok(titlesB.includes(projectB), JSON.stringify({ projectB, memoryB }, null, 2));
assert.equal(titlesB.includes(projectA), false);

console.log(JSON.stringify({
  ok: true,
  user_id: userId,
  session_a: { id: sessionA, conversation_id: conversationA, namespace: memoryA.namespace, titles: titlesA },
  session_b: { id: sessionB, conversation_id: conversationB, namespace: memoryB.namespace, titles: titlesB },
}, null, 2));
