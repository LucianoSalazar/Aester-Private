import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import {
  handleStructuredMemoryTurn,
  rankMemoryEntities,
} from '../memory/memory_writer.js';
import { clearTemporaryMemories } from '../memory/memory_store.js';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const context = {
  userId: `semantic-recovery-${stamp}`,
  sessionId: `semantic-session-${stamp}`,
  conversationId: `semantic-conversation-${stamp}`,
};

try {
  const saved = await handleStructuredMemoryTurn(
    'Recuerda durante esta conversación que mi proyecto se llama Crónica Estuario, su fuente principal es Nora y vence el viernes a las 17:00.',
    { ...context, operation: 'write' },
  );
  assert.equal(saved.ok, true);

  const reformulated = await handleAesterChat(
    '¿Para cuándo tengo que entregar lo del estuario y con quién debo hablar?',
    context,
  );
  assert.equal(reformulated.route?.kind, 'memory_read');
  assert.match(reformulated.text, /Nora/);
  assert.match(reformulated.text, /viernes a las 17:00/i);

  const missingAttribute = await handleAesterChat(
    '¿En qué plataforma sale lo del estuario?',
    context,
  );
  assert.equal(missingAttribute.route?.kind, 'memory_read');
  assert.match(missingAttribute.text, /No me has indicado todavía/i);
  assert.match(missingAttribute.text, /Crónica Estuario/i);

  const ranked = rankMemoryEntities('lo del estuario', [
    { title: 'Crónica Estuario', entity_id: 'cronica-estuario', updated_at: '2026-01-02' },
    { title: 'Crónica Cordillera', entity_id: 'cronica-cordillera', updated_at: '2026-01-01' },
  ]);
  assert.equal(ranked[0].item.entity_id, 'cronica-estuario');
  assert.ok(ranked[0].score >= 0.45);

  const ambiguous = rankMemoryEntities('qué datos tienes del informe', [
    { title: 'Informe Norte', entity_id: 'informe-norte' },
    { title: 'Informe Sur', entity_id: 'informe-sur' },
  ]);
  assert.ok(ambiguous.every((entry) => entry.score < 0.45));
} finally {
  await clearTemporaryMemories(context);
}

console.log('memory semantic recovery tests ok');
