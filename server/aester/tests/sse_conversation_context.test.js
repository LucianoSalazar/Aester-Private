import assert from 'node:assert/strict';
import test from 'node:test';

import { addClient, broadcastChat, removeClient } from '../../sse.js';

test('SSE chat events preserve the exact conversation context', () => {
  const chunks = [];
  const client = { write: (chunk) => chunks.push(String(chunk)) };
  const context = {
    user_id: 'verified-user',
    session_id: 'session-a',
    conversation_id: 'conversation-a',
    namespace: 'temporary:verified-user:session-a:conversation-a',
  };

  addClient(client);
  try {
    broadcastChat({
      runId: 'run-a',
      state: 'final',
      context,
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'Respuesta aislada.' }],
      },
    });
  } finally {
    removeClient(client);
  }

  assert.equal(chunks.length, 1);
  const payload = JSON.parse(chunks[0].replace(/^data:\s*/, '').trim());
  assert.deepEqual(payload.context, context);
  assert.equal(payload.runId, 'run-a');
  assert.equal(payload.text, 'Respuesta aislada.');
  assert.equal(payload.done, true);
});
