import assert from 'node:assert/strict';
import { normalizeConversationRoute } from '../brain/conversation_route_guard.js';

const journalismFalsePositive = {
  kind: 'journalism_brief',
  data: { mode: 'journalist' },
};
const weatherFalsePositive = {
  kind: 'n8n_action',
  data: { action: 'weather_request' },
};

assert.equal(
  normalizeConversationRoute('Manana debo avanzar un reportaje y tambien estudiar estadistica. Me preocupa no alcanzar.', journalismFalsePositive).kind,
  'chat',
);
assert.equal(
  normalizeConversationRoute('Y cuanto tiempo le darias a lo segundo?', weatherFalsePositive).kind,
  'chat',
);
assert.equal(
  normalizeConversationRoute('Redacta un reportaje sobre educacion.', journalismFalsePositive).kind,
  'journalism_brief',
);
assert.equal(
  normalizeConversationRoute('Que temperatura hay ahora en Santiago?', weatherFalsePositive).kind,
  'n8n_action',
);

console.log('Conversation route guard: 4/4 OK');
