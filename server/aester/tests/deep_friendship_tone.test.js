import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { classifyConversationIntent } from '../conversation/intent_router.js';
import { buildAesterPrompt } from '../conversation/prompt_builder.js';
import { detectSafeActionIntent } from '../actions/chat_action_intent.js';

const friend = await handleAesterChat('Eres mi amigo?');
assert.equal(friend.provider, 'LOCAL');
assert.match(friend.text, /Lucho|Luciano|rey|querido|compa|amigo|bro|genio/i);
assert.match(friend.text, /no soy una persona real/i);
assert.match(friend.text, /acompa|presente|ordenar|escucharte/i);
assert.doesNotMatch(friend.text, /Como asistente|Usuario Luciano|Segun mi memoria|De ti tengo confirmado/i);

const identity = await handleAesterChat('Sabes quien soy?');
assert.equal(identity.provider, 'LOCAL');
assert.match(identity.text, /Obvio|Sí|Claro|Lucho|Luciano|rey|querido/i);
assert.match(identity.text, /Universidad Autonoma|periodismo|programacion/i);
assert.doesNotMatch(identity.text, /Usuario Luciano|De ti tengo confirmado/i);

const memory = await handleAesterChat('Que recuerdas de mi?');
assert.equal(memory.provider, 'LOCAL');
assert.match(memory.text, /Lucho|Luciano|rey|querido|compa|Universidad Autonoma|programacion/i);
assert.doesNotMatch(memory.text, /Segun mi memoria|De ti tengo confirmado|Recuerdos relevantes/i);

const ready = await handleAesterChat('responde solo con listo');
assert.equal(ready.text, 'listo');

const frustrated = await handleAesterChat('Estoy frustrado con este bug');
assert.equal(frustrated.provider, 'LOCAL');
assert.match(frustrated.text, /Pucha|Tranqui|Respira|tranqui|no estamos perdidos|pedazos|tierra/i);

const programming = await handleAesterChat('Explicame esto porque no se programacion');
assert.equal(programming.provider, 'LOCAL');
assert.match(programming.text, /desde cero|sin saltarnos pasos|juntos|código|programación/i);

assert.equal(classifyConversationIntent('Estoy frustrado con este bug').kind, 'emotional_support');
assert.equal(classifyConversationIntent('Explicame esto porque no se programacion').kind, 'technical_programming');

const system = await buildAesterPrompt({
  userMessage: 'Estoy frustrado con este bug',
  conversationIntent: classifyConversationIntent('Estoy frustrado con este bug'),
});
assert.match(system, /companero digital muy cercano|contencion cercana|Lucho/i);
assert.match(system, /Evita frases como/);

assert.equal(detectSafeActionIntent('pon De musica ligera en Spotify').action, 'play_spotify_search_safe');
assert.equal(detectSafeActionIntent('crea un Word que diga: prueba de personalidad cercana').action, 'create_word_document');

console.log('deep friendship tone tests ok');
