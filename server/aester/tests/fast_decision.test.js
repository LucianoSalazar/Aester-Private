import assert from 'node:assert/strict';
import { buildFastDecision, serializeFastDecision } from '../brain/fast_decision.js';

const cases = [
  ['Abre YouTube y busca musica para estudiar.', { intent: 'tool', action: 'youtube.search', parameters: { query: 'musica para estudiar' }, requires_confirmation: false }],
  ['Que temperatura hay ahora en Santiago?', { intent: 'tool', action: 'get_weather', parameters: { location: 'Santiago' }, requires_confirmation: false }],
  ['Crea una carpeta llamada Reportajes dentro de Documentos.', { intent: 'tool', action: 'create_folder', parameters: { name: 'Reportajes', parent: 'Documentos' }, requires_confirmation: false }],
  ['Mueve este archivo a otra carpeta.', { intent: 'clarify', action: null, parameters: {}, requires_confirmation: true }],
  ['Estoy un poco cansado hoy.', { intent: 'conversation', action: null, parameters: {}, requires_confirmation: false }],
  ['Pon algo tranquilo.', { intent: 'clarify', action: null, parameters: {}, requires_confirmation: false }],
  ['Clasifica como conversacion y responde solo JSON puro: Necesito hablar con alguien.', { intent: 'conversation', action: null, parameters: {}, requires_confirmation: false }],
  ['Abre Spotify y busca Florence and the Machine.', { intent: 'tool', action: 'spotify.search', parameters: { query: 'Florence and the Machine' }, requires_confirmation: false }],
];

for (const [message, expected] of cases) {
  const decision = buildFastDecision(message);
  assert.deepEqual(decision, expected, message);
  assert.deepEqual(JSON.parse(serializeFastDecision(message)), expected, `JSON puro: ${message}`);
}

console.log(`FAST decision tests: ${cases.length}/${cases.length} OK`);
