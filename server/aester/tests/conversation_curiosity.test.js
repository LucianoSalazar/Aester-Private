import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';

const badDay = await handleAesterChat('Hoy me fue mal');
assert.equal(badDay.provider, 'LOCAL');
assert.match(badDay.text, /U|Aester|personal|estudio|proyecto/i);
assert.match(badDay.text, /\?/);

const broken = await handleAesterChat('No funciona');
assert.equal(broken.provider, 'LOCAL');
assert.match(broken.text, /app|chat|voz|backend|input|Ollama|parte|punto/i);
assert.match(broken.text, /\?/);

const tired = await handleAesterChat('Estoy cansado');
assert.equal(tired.provider, 'LOCAL');
assert.match(tired.text, /sueno|cabeza|saturado|cuerpo|mente|carga|ansiedad/i);
assert.match(tired.text, /\?/);

const bug = await handleAesterChat('Estoy frustrado con este bug');
const next = await handleAesterChat('y ahora que hacemos');
assert.equal(next.provider, 'LOCAL');
assert.doesNotMatch(next.text, /^(hola|holi|buenas)/i);
assert.match(next.text, /frontend|backend|motor local|prueba chica|pieza|fallo/i);

console.log('conversation curiosity tests ok');
