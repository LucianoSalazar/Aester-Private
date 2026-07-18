import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeAesterInput } from '../conversation/input_normalizer.js';
import { detectSafeActionIntent } from '../actions/chat_action_intent.js';


test('normaliza la misma orden para UI y Presence', () => {
  const web = normalizeAesterInput('Aester, abre Spotify').text;
  const presence = normalizeAesterInput('abre Spotify').text;
  assert.equal(web, presence);
  assert.equal(web, 'abre Spotify');
  const webIntent = detectSafeActionIntent(web);
  const presenceIntent = detectSafeActionIntent(presence);
  assert.equal(webIntent.action, 'spotify.open');
  assert.deepEqual(webIntent.payload, presenceIntent.payload);
  assert.notEqual(webIntent.payload.query, 'aester');
});


test('conserva un saludo que solo contiene el nombre', () => {
  const result = normalizeAesterInput('Hola Aester.');
  assert.equal(result.text, 'Hola Aester.');
  assert.equal(result.changed, false);
});


test('repara uniones STT acotadas sin aceptar Este archivo', () => {
  assert.equal(normalizeAesterInput('Estelabre YouTube').text, 'abre YouTube');
  assert.equal(normalizeAesterInput('Asterable Gmail').text, 'abre Gmail');
  assert.equal(normalizeAesterInput('Oye a Ester abre calendario').text, 'abre calendario');
  assert.equal(normalizeAesterInput('Este archivo').text, 'Este archivo');
});
