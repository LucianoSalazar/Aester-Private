import assert from 'node:assert/strict';
import {
  buildOrionFallbackSummary,
  buildOrionSummaryPrompt,
  compactOrionReport,
  detectOrionCommand,
  executeOrionCommand,
  readLatestOrionReport,
} from '../orion/orion_bridge.js';

const cases = [
  ['Orion, revisa Aester', 'full'],
  ['Orion, haz inspección completa', 'full'],
  ['Orion, busca bugs', 'bugs'],
  ['Orion, revisa memoria', 'memory'],
  ['Orion, revisa modelos', 'models'],
  ['Orion, revisa n8n y Cloudflare', 'n8n'],
  ['Orion, revisa extensiones', 'extensions'],
  ['Orion, muestra el estado actual', 'latest'],
  ['Orion, revisa por qué Aester responde mal', 'bugs'],
];

for (const [message, expectedScope] of cases) {
  const detected = detectOrionCommand(message);
  assert.ok(detected, `No se detecto: ${message}`);
  assert.equal(detected.scope, expectedScope, message);
  assert.equal(detected.kind, 'orion_command');
}

assert.equal(detectOrionCommand('revisa memoria'), null);
assert.equal(detectOrionCommand('hola Aester'), null);

const latest = detectOrionCommand('Orion, muéstrame el último reporte');
assert.equal(latest.action, 'latest');
assert.equal(latest.scope, 'latest');

const fixture = {
  fecha_hora: '2026-07-12T20:00:00-04:00',
  tipo_revision: 'bajo_demanda',
  estado_general: 'ATENCION',
  metadata: { scope: 'bugs' },
  modulos: [
    {
      module: 'log_analyzer',
      status: 'atencion',
      problems: [{
        gravedad: 'atencion',
        evidencia: 'Se detectaron timeouts recientes.',
        causa_probable: 'Servicio local lento.',
        solucion_sugerida: 'Correlacionar los timestamps.',
      }],
    },
  ],
};

const execution = await executeOrionCommand(detectOrionCommand('Orion, busca bugs'), {
  runner: async ({ args }) => {
    assert.deepEqual(args, ['-m', 'orion.orion_core', 'inspect', '--scope', 'bugs']);
    return { stdout: JSON.stringify(fixture), stderr: '', exitCode: 0 };
  },
});
assert.equal(execution.ok, true);
assert.equal(execution.report.estado_general, 'ATENCION');

const compact = compactOrionReport(fixture);
assert.equal(compact.scope, 'bugs');
assert.equal(compact.problemCount, 1);

const prompt = buildOrionSummaryPrompt('Orion, busca bugs', execution);
assert.match(prompt, /voz calida, cercana y breve de Aester/i);
assert.match(prompt, /timeouts recientes/i);
assert.doesNotMatch(prompt, /habla como Orion/i);

const fallback = buildOrionFallbackSummary(execution);
assert.match(fallback, /querido/i);
assert.match(fallback, /timeouts recientes/i);
assert.doesNotMatch(fallback, /[{}]/);

const realLatest = await readLatestOrionReport();
assert.ok(realLatest.estado_general);
assert.ok(Array.isArray(realLatest.modulos));

console.log(`orion bridge tests ok (${cases.length} command phrases)`);
