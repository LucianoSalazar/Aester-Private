import { AsyncLocalStorage } from 'node:async_hooks';

const memoryContextStorage = new AsyncLocalStorage();

function clean(value = '', fallback = '') {
  const normalized = String(value || '').trim().slice(0, 160);
  return normalized || fallback;
}

export function normalizeConversationContext(input = {}) {
  const userId = clean(input.userId || input.user_id, 'unverified');
  const sessionId = clean(input.sessionId || input.session_id, `session:${userId}`);
  const conversationId = clean(input.conversationId || input.conversation_id, sessionId);
  return {
    userId,
    user_id: userId,
    sessionId,
    session_id: sessionId,
    conversationId,
    conversation_id: conversationId,
    namespace: `temporary:${userId}:${sessionId}:${conversationId}`,
  };
}

export function persistentMemoryContext(input = {}) {
  const conversation = normalizeConversationContext(input);
  return {
    ...conversation,
    sessionId: 'persistent',
    session_id: 'persistent',
    conversationId: 'persistent',
    conversation_id: 'persistent',
    namespace: `persistent:${conversation.userId}`,
  };
}

export function currentMemoryContext() {
  return memoryContextStorage.getStore() || normalizeConversationContext();
}

export function runWithMemoryContext(input = {}, callback) {
  return memoryContextStorage.run(normalizeConversationContext(input), callback);
}
