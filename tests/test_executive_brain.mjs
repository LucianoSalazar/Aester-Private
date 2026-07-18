import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(os.tmpdir(), 'aester-phase3-'));
process.env.AESTER_EXECUTIVE_DB = path.join(temp, 'executive.sqlite');
process.env.AESTER_MEMORY_DIR = temp;

const { classifyExecutiveIntent } = await import('../server/aester/executive/intent_router.js');
const { generateValidatedPlan } = await import('../server/aester/executive/planner.js');
const { executePlan, MAX_PLAN_STEPS, MAX_TOOL_RETRIES } = await import('../server/aester/executive/executor.js');
const { getTaskState, listTaskSteps, closeExecutiveDatabase } = await import('../server/aester/memory/executive_store.js');
const { registerTool, listTools } = await import('../server/aester/actions/tool_registry.js');

const examples = [
  ['Hola Aester, ¿cómo estás?', 'chat'],
  ['Gracias, eso era todo.', 'chat'],
  ['Estoy cansado y necesito hablar un rato.', 'chat'],
  ['¿Cuál es la capital de Perú?', 'simple_query'],
  ['Explícame qué es una API REST', 'simple_query'],
  ['¿Qué temperatura hará mañana en Santiago?', 'simple_query'],
  ['Investiga tres fuentes sobre IA, compáralas y redacta un resumen.', 'multi_step_task'],
  ['Organiza una entrevista: crea preguntas y luego prepara una pauta.', 'multi_step_task'],
  ['Busca antecedentes, después resume los hallazgos y finalmente crea un documento.', 'multi_step_task'],
  ['Abre Spotify.', 'direct_tool_action'],
  ['Lista los archivos de Descargas.', 'direct_tool_action'],
  ['Crea una carpeta llamada Entrevistas.', 'direct_tool_action'],
];

const classifications = examples.map(([message, expected]) => {
  const result = classifyExecutiveIntent(message);
  assert.equal(result.intent, expected, `${message}: ${result.intent}`);
  return { message, expected, actual: result.intent, latency_ms: result.latency_ms };
});

let plannerCalls = 0;
const validPlan = {
  version: 1,
  objective: 'Recolectar y resumir dos fuentes de prueba',
  steps: [
    { id: 'collect', tool: 'phase3.collect', description: 'Recolectar fuentes', arguments: { topics: ['memoria', 'voz'] }, depends_on: [] },
    { id: 'summarize', tool: 'phase3.summarize', description: 'Resumir fuentes', arguments: { style: 'brief' }, depends_on: ['collect'] },
  ],
};
const planned = await generateValidatedPlan({
  objective: validPlan.objective,
  tools: ['phase3.collect', 'phase3.summarize'],
  modelCall: async (_prompt, attempt) => {
    plannerCalls += 1;
    return attempt === 0 ? { version: 1, objective: 'invalido', steps: [] } : validPlan;
  },
});
assert.equal(planned.ok, true);
assert.equal(plannerCalls, 2);
assert.equal(planned.attempts.length, 2);

let failedPlannerCalls = 0;
const fallbackPlan = await generateValidatedPlan({
  objective: 'Plan que debe caer a conversación',
  modelCall: async () => {
    failedPlannerCalls += 1;
    return '{"version":1,"objective":"x","steps":[]}';
  },
});
assert.equal(fallbackPlan.ok, false);
assert.equal(fallbackPlan.fallback, true);
assert.equal(failedPlannerCalls, 2);

registerTool({
  action: 'phase3.collect',
  description: 'Recolecta fixtures locales sin I/O externo.',
  expected_parameters: { topics: 'string[]' },
  risk_level: 'reading',
  timeout_ms: 1000,
  handler: async ({ topics }) => ({ sources: topics.map((topic, index) => ({ id: index + 1, topic })) }),
});
registerTool({
  action: 'phase3.summarize',
  description: 'Compone un resumen en memoria.',
  expected_parameters: { style: 'string' },
  risk_level: 'writing',
  timeout_ms: 1000,
  handler: async ({ style }, context) => ({ style, source_count: context.results.collect.sources.length, summary: 'Memoria y voz verificadas.' }),
});

const execution = await executePlan(planned.plan, { task_id: 'phase3-e2e', autonomy_level: 3, retry_backoff_ms: 1 });
assert.equal(execution.ok, true);
assert.equal(execution.executed_steps, 2);
assert.equal(getTaskState('phase3-e2e').status, 'completed');
assert.equal(listTaskSteps('phase3-e2e').length, 2);

let dangerCalls = 0;
registerTool({
  action: 'phase3.destructive-test',
  description: 'Simulación destructiva; el handler no debe ejecutarse.',
  expected_parameters: {},
  risk_level: 'destructive',
  timeout_ms: 1000,
  handler: async () => { dangerCalls += 1; return { ok: true }; },
});
const blocked = await executePlan({ objective: 'Simular bloqueo destructivo', steps: [{ id: 'danger', tool: 'phase3.destructive-test', description: 'No ejecutar', arguments: {}, depends_on: [] }] }, {
  task_id: 'phase3-risk-block',
  autonomy_level: 5,
});
assert.equal(blocked.blocked, true);
assert.equal(blocked.authorization.reason, 'explicit_confirmation_required');
assert.equal(dangerCalls, 0);
assert.equal(getTaskState('phase3-risk-block').status, 'paused');

const tooLong = await executePlan({
  objective: 'No ejecutar nueve pasos',
  steps: Array.from({ length: 9 }, (_, index) => ({ id: `step_${index}`, tool: 'phase3.collect', description: 'No ejecutar', arguments: { topics: [] } })),
}, { task_id: 'phase3-too-long', autonomy_level: 3 });
assert.equal(tooLong.ok, false);
assert.equal(tooLong.executed_steps, 0);
assert.equal(tooLong.max_steps, MAX_PLAN_STEPS);

let retryCalls = 0;
registerTool({
  action: 'phase3.flaky-test',
  description: 'Falla para probar el límite de reintentos.',
  risk_level: 'reading',
  timeout_ms: 1000,
  handler: async () => { retryCalls += 1; throw new Error('fixture_failure'); },
});
const retried = await executePlan({ objective: 'Probar reintento', steps: [{ id: 'flaky', tool: 'phase3.flaky-test', description: 'Fallar', arguments: {}, depends_on: [] }] }, {
  task_id: 'phase3-retry-limit',
  autonomy_level: 1,
  retry_backoff_ms: 1,
});
assert.equal(retried.ok, false);
assert.equal(retried.attempts, MAX_TOOL_RETRIES + 1);
assert.equal(retryCalls, 2);

const registry = listTools();
assert.ok(registry.length >= 10);
assert.ok(registry.every((tool) => tool.name && tool.description && tool.expected_parameters && tool.risk_level && Number.isFinite(tool.autonomy_level) && tool.timeout_ms));

const latencies = classifications.map((item) => item.latency_ms).sort((a, b) => a - b);
const report = {
  ok: true,
  classifications,
  router_latency_ms: {
    average: Number((latencies.reduce((sum, value) => sum + value, 0) / latencies.length).toFixed(3)),
    p95: latencies[Math.floor((latencies.length - 1) * 0.95)],
    max: latencies.at(-1),
  },
  planner_attempts: planned.attempts,
  planner_fallback_after_attempts: failedPlannerCalls,
  executed_plan: planned.plan,
  execution: { task_id: execution.task_id, steps: execution.executed_steps, status: execution.task.status },
  risk_block: { reason: blocked.authorization.reason, risk: blocked.authorization.risk, handler_calls: dangerCalls },
  limits: { max_steps: MAX_PLAN_STEPS, max_retries: MAX_TOOL_RETRIES, retry_calls: retryCalls },
  registry_count: registry.length,
};
console.log(JSON.stringify(report, null, 2));

closeExecutiveDatabase();
await rm(temp, { recursive: true, force: true });
