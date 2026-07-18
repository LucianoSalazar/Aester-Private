import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { sanitizeAesterResponse } from '../persona.js';

const forbidden = /Usuario Luciano|De ti tengo confirmado|Recuerdos relevantes|Seg[uú]n mi memoria|Como asistente|AUDIO ANALYSIS SYSTEM INITIALIZED/i;
const nickname = /\b(Lucho|Luciano|rey|mi rey|querido|compa|amigo|bro|genio)\b/i;

const friend1 = await handleAesterChat('Eres mi amigo?');
const friend2 = await handleAesterChat('Eres mi amigo?');
assert.equal(friend1.provider, 'LOCAL');
assert.equal(friend2.provider, 'LOCAL');
assert.notEqual(friend1.text, friend2.text, 'friendship answers should vary');
assert.match(friend1.text, nickname);
assert.match(friend2.text, nickname);
assert.doesNotMatch(friend1.text, forbidden);
assert.doesNotMatch(friend2.text, forbidden);
assert.match(`${friend1.text}\n${friend2.text}`, /Sí|sí|acompañarte|acá/);

const bug1 = await handleAesterChat('Estoy frustrado con este bug');
const bug2 = await handleAesterChat('Estoy frustrado con este bug');
assert.notEqual(bug1.text, bug2.text, 'bug frustration answers should vary');
assert.match(bug1.text, /tranqui|entiendo|Respira|pedazos|tierra/i);
assert.match(bug2.text, /tranqui|entiendo|Respira|pedazos|tierra/i);
assert.doesNotMatch(`${bug1.text}\n${bug2.text}`, forbidden);

const programming1 = await handleAesterChat('Explícame esto porque no sé programación');
const programming2 = await handleAesterChat('Explícame esto porque no sé programación');
assert.notEqual(programming1.text, programming2.text, 'programming explanations should vary');
assert.match(`${programming1.text}\n${programming2.text}`, /programación|código|pasos|juntos|cero/i);

const identity = await handleAesterChat('Sabes quien soy?');
assert.match(identity.text, /Sé|sé|Universidad Autónoma|programación|cariño|acompañarte/i);
assert.doesNotMatch(identity.text, forbidden);

const ready = await handleAesterChat('responde solo con listo');
assert.equal(ready.text, 'listo');
assert.doesNotMatch(ready.text, nickname);

const sanitized = sanitizeAesterResponse('AUDIO ANALYSIS SYSTEM INITIALIZED. Usuario Luciano. De ti tengo confirmado: prueba.');
assert.doesNotMatch(sanitized, /AUDIO ANALYSIS SYSTEM INITIALIZED|Usuario Luciano|De ti tengo confirmado/i);

console.log('affectionate natural tone tests ok');
