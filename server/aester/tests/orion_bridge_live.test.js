import assert from 'node:assert/strict';
import { detectOrionCommand, executeOrionCommand } from '../orion/orion_bridge.js';

const cases = [
  ['Orion, revisa Aester', 'full'],
  ['Orion, haz inspección completa', 'full'],
  ['Orion, busca bugs', 'bugs'],
  ['Orion, revisa memoria', 'memory'],
  ['Orion, revisa modelos', 'models'],
  ['Orion, revisa extensiones', 'extensions'],
  ['Orion, revisa por qué Aester responde mal', 'bugs'],
];

const results = [];
for (const [message, expectedScope] of cases) {
  const detected = detectOrionCommand(message);
  assert.equal(detected?.scope, expectedScope, message);
  const execution = await executeOrionCommand(detected);
  assert.equal(execution.ok, true, `${message}: ${execution.error || 'sin reporte'}`);
  results.push({
    message,
    scope: detected.scope,
    overall: execution.report.estado_general,
    modules: (execution.report.modulos || []).map((item) => item.module),
  });
}

console.log(JSON.stringify(results, null, 2));
