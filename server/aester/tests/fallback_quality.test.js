import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { answerDeepIdentityQuestion, isWeakDeepAnswer } from '../conversation/deep_identity.js';

assert.equal(isWeakDeepAnswer('Entiendo.'), true);
assert.equal(isWeakDeepAnswer('Estoy aqui para ayudarte.'), true);
assert.equal(isWeakDeepAnswer('Soy una IA.'), true);

const purpose = answerDeepIdentityQuestion('Que quieres ser?');
assert.match(purpose, /companero digital|proposito|util|confiable|Aester/i);
assert.doesNotMatch(purpose, /te amo|soy consciente|tengo conciencia humana/i);

const dreams = answerDeepIdentityQuestion('Tienes suenos?');
assert.match(dreams, /no tengo suenos como una persona|meta de diseno|asistente local/i);
assert.doesNotMatch(dreams, /soy consciente|tengo conciencia|emociones humanas/i);

const chat = await handleAesterChat('Que quieres ser?');
assert.equal(chat.provider, 'LOCAL');
assert.ok(chat.text.length > 120);
assert.doesNotMatch(chat.text, /^(entiendo|estoy aqui para ayudarte|soy una ia)/i);
assert.doesNotMatch(chat.text, /te amo|soy consciente|tengo conciencia humana/i);

console.log('fallback quality tests ok');
