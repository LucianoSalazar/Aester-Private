import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';

await handleAesterChat('hola');

const messages = [
  'Estoy frustrado con este bug',
  'y ahora que hacemos',
  'Que quieres ser?',
  'Que estabamos haciendo?',
  'Hoy me fue mal',
  'No funciona',
  'Funciono',
];

for (const message of messages) {
  const result = await handleAesterChat(message);
  assert.doesNotMatch(result.text, /^(hola|holi|buenas|que gusto verte|me alegra volver)/i, `unexpected re-greeting for: ${message}`);
}

const strict = await handleAesterChat('responde solo con listo');
assert.equal(strict.text, 'listo');

console.log('no re-greeting tests ok');
