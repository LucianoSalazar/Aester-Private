import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { loadWorkingMemory } from '../memory/working_memory.js';

const hello = await handleAesterChat('hola');
assert.equal(hello.provider, 'LOCAL');
assert.match(hello.text, /hola|buena|compa|rey|querido|aca/i);

const bug = await handleAesterChat('Estoy frustrado con este bug');
assert.equal(bug.provider, 'LOCAL');
assert.doesNotMatch(bug.text, /^hola/i);
assert.match(bug.text, /tranqui|entiendo|Respira|pedazos|tierra|estable/i);

const next = await handleAesterChat('y ahora que hacemos');
assert.equal(next.provider, 'LOCAL');
assert.doesNotMatch(next.text, /^hola/i);
assert.match(next.text, /frontend|backend|motor local|prueba chica|paso/i);

const working = await loadWorkingMemory();
assert.equal(working.conversation_started, true);
assert.equal(working.should_greet, false);
assert.match(working.last_topic || '', /bug|tecnico|emotional_support/i);

console.log('conversation continuity tests ok');
