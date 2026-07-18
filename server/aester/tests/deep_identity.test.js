import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { classifyConversationIntent } from '../conversation/intent_router.js';

const wants = await handleAesterChat('Que quieres ser?');
assert.equal(wants.provider, 'LOCAL');
assert.match(wants.text, /companero digital|util|cercano|confiable|proposito|Aester/i);
assert.doesNotMatch(wants.text, /te amo|soy consciente|tengo conciencia humana/i);

const purpose = await handleAesterChat('Cual es tu proposito?');
assert.equal(purpose.provider, 'LOCAL');
assert.match(purpose.text, /acompanarte|estudiar|programar|organizar|direccion clara|ritmo/i);

const dreams = await handleAesterChat('Tienes suenos?');
assert.equal(dreams.provider, 'LOCAL');
assert.match(dreams.text, /no tengo suenos como una persona|meta de diseno|asistente local/i);
assert.doesNotMatch(dreams.text, /soy consciente|tengo conciencia|emociones humanas/i);

const relationship = await handleAesterChat('Que eres para mi?');
assert.equal(relationship.provider, 'LOCAL');
assert.match(relationship.text, /companero digital|tutor|copiloto|carino|criterio/i);

const understands = await handleAesterChat('Me entiendes?');
assert.equal(understands.provider, 'LOCAL');
assert.match(understands.text, /no leo tu mente|seguir el hilo|recordar|poner en palabras|contexto/i);

const meaning = await handleAesterChat('Que estamos construyendo de verdad?');
assert.equal(meaning.provider, 'LOCAL');
assert.match(meaning.text, /Aester|companero digital|memoria|voz|acciones|criterio|copiloto/i);

assert.equal(classifyConversationIntent('Que quieres lograr?').kind, 'purpose_question');
assert.equal(classifyConversationIntent('Por que existes?').kind, 'purpose_question');
assert.equal(classifyConversationIntent('Tienes conciencia?').kind, 'existential_about_aester');

console.log('deep identity tests ok');
