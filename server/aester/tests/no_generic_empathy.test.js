import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';
import { isGenericCompanionText } from '../conversation/real_companion.js';

const genericPhrases = [
  'Entiendo.',
  'Estoy aqui para ayudarte.',
  'Gracias por compartir eso.',
  'Lamento que te sientas asi.',
  'Excelente.',
];

for (const phrase of genericPhrases) {
  assert.equal(isGenericCompanionText(phrase), true, `should flag generic phrase: ${phrase}`);
}

const cases = [
  'Hoy me fue mal',
  'Estoy cansado',
  'No funciona',
  'No entiendo programacion',
  'Funciono',
];

for (const message of cases) {
  const result = await handleAesterChat(message);
  assert.equal(result.provider, 'LOCAL');
  assert.doesNotMatch(result.text, /^(entiendo|estoy aqui para ayudarte|gracias por compartir eso|lamento que te sientas asi|excelente)\.?$/i, message);
  assert.ok(result.text.length >= 80, `${message}: response should not be empty or ultra short`);
}

console.log('no generic empathy tests ok');
