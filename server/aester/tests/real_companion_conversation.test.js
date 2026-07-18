import assert from 'node:assert/strict';
import { handleAesterChat } from '../core.js';

function assertCompanionShape(text, message) {
  assert.ok(text.length > 120, `${message}: response too short`);
  assert.doesNotMatch(text, /^(entiendo|estoy aqui para ayudarte|gracias por compartir eso|lamento que te sientas asi)\.?$/i);
}

const frustrated = await handleAesterChat('Estoy frustrado con este bug');
assert.equal(frustrated.provider, 'LOCAL');
assert.equal(frustrated.model, 'aester-real-companion-local');
assertCompanionShape(frustrated.text, 'frustrated bug');
assert.match(frustrated.text, /bugs|falla|rompe|frontend|backend|Ollama|voz|punto exacto|pedazos/i);
assert.match(frustrated.text, /\?/);

const programming = await handleAesterChat('No entiendo programacion');
assert.equal(programming.provider, 'LOCAL');
assert.equal(programming.model, 'aester-real-companion-local');
assertCompanionShape(programming.text, 'programming learning');
assert.match(programming.text, /desde cero|sentados|paso|basico|codigo|backend|frontend/i);

const success = await handleAesterChat('Funciono');
assert.equal(success.provider, 'LOCAL');
assert.equal(success.model, 'aester-real-companion-local');
assert.match(success.text, /Buena|genio|avance|funciona|guardar|checkpoint|punto estable|cambio/i);
assert.doesNotMatch(success.text, /^excelente\.?$/i);

const risky = await handleAesterChat('Lo borro todo?');
assert.equal(risky.provider, 'LOCAL');
assert.equal(risky.model, 'aester-real-companion-local');
assert.match(risky.text, /No|mala idea|checkpoint|backup|respaldo|borrar/i);

const strict = await handleAesterChat('responde solo con listo');
assert.equal(strict.text, 'listo');

console.log('real companion conversation tests ok');
