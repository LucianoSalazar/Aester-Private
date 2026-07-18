import assert from 'node:assert/strict';
import { classifyBrain, selectBrain } from '../brain/multi_brain.js';

const installed = ['qwen2.5:1.5b', 'qwen2.5:3b', 'aester-fast:latest'];
const health = { ollama_connected: true, local_only_active: false, models: installed };

const cases = [
  ['abre Chrome', { kind: 'open_app', data: {} }, 'fast'],
  ['Abre Spotify y busca Florence and the Machine.', { kind: 'open_spotify', data: {} }, 'fast'],
  ['Estoy un poco cansado hoy.', { kind: 'chat', data: {} }, 'smart'],
  ['Explicame como funciona Aester', { kind: 'chat', data: {} }, 'smart'],
  ['Ayudame a planificar una rutina de estudio', { kind: 'chat', data: {} }, 'smart'],
  ['Entonces, que deberia priorizar primero?', { kind: 'chat', data: {} }, 'smart'],
];

for (const [message, route, expectedBrain] of cases) {
  assert.equal(classifyBrain(message, route).brain, expectedBrain, message);
  const selected = await selectBrain({ message, route, health, requestedMode: 'auto' });
  assert.equal(selected.brain, expectedBrain, message);
  assert.equal(selected.model, expectedBrain === 'fast' ? 'qwen2.5:1.5b' : 'qwen2.5:3b', message);
}

console.log(`Dual brain tests: ${cases.length}/${cases.length} OK`);
