import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { classifyExecutiveIntent } from '../server/aester/executive/intent_router.js';

const host = process.env.AESTER_OLLAMA_HOST || 'http://127.0.0.1:11434';
const outputArg = process.argv.find((arg) => arg.startsWith('--output='));
const label = process.argv.find((arg) => arg.startsWith('--label='))?.slice(8) || 'phase4';
const requestedType = process.argv.find((arg) => arg.startsWith('--type='))?.slice(7) || '';

const cases = [
  {
    type: 'chat',
    model: 'aester-fast:latest',
    prompt: 'Responde en una frase breve y natural: Hoy terminé una tarea importante.',
    num_predict: 48,
    timeout_ms: 45000,
  },
  {
    type: 'simple_query',
    model: 'aester-normal:latest',
    prompt: 'Explica en dos frases qué es una API REST.',
    num_predict: 90,
    timeout_ms: 60000,
  },
  {
    type: 'multi_step_task',
    model: 'aester-normal:latest',
    prompt: 'Devuelve solo JSON con un plan de 2 pasos para investigar y resumir dos fuentes. Campos: version, objective, steps; cada paso: id, tool, description, arguments, depends_on.',
    num_predict: 180,
    timeout_ms: 75000,
    format: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'objective', 'steps'],
      properties: {
        version: { type: 'integer', enum: [1] },
        objective: { type: 'string' },
        steps: {
          type: 'array', minItems: 2, maxItems: 2,
          items: {
            type: 'object', additionalProperties: false,
            required: ['id', 'tool', 'description', 'arguments', 'depends_on'],
            properties: {
              id: { type: 'string' }, tool: { type: 'string' }, description: { type: 'string' },
              arguments: { type: 'object' }, depends_on: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
];

async function unload(model) {
  try {
    await fetch(`${host}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, keep_alive: 0 }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 500));
}

async function benchmark(item) {
  await unload(item.model);
  const started = performance.now();
  try {
    const response = await fetch(`${host}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: item.model,
        stream: false,
        messages: [{ role: 'user', content: item.prompt }],
        format: item.format,
        keep_alive: '0s',
        options: { temperature: 0, seed: 42, num_ctx: 1024, num_predict: item.num_predict },
      }),
      signal: AbortSignal.timeout(item.timeout_ms),
    });
    const body = await response.json();
    return {
      type: item.type,
      model: item.model,
      ok: response.ok && !body.error,
      wall_ms: Number((performance.now() - started).toFixed(1)),
      load_ms: Number(((body.load_duration || 0) / 1e6).toFixed(1)),
      prompt_eval_ms: Number(((body.prompt_eval_duration || 0) / 1e6).toFixed(1)),
      eval_ms: Number(((body.eval_duration || 0) / 1e6).toFixed(1)),
      eval_count: body.eval_count || 0,
      tokens_per_second: body.eval_duration ? Number(((body.eval_count || 0) / (body.eval_duration / 1e9)).toFixed(2)) : 0,
      response_chars: String(body.message?.content || '').length,
      error: body.error || null,
    };
  } catch (error) {
    return { type: item.type, model: item.model, ok: false, wall_ms: Number((performance.now() - started).toFixed(1)), error: error.message };
  }
}

const routerSamples = [
  'Hola Aester',
  'Explica qué es una API',
  'Investiga, compara y redacta un informe',
  'Abre Spotify',
];
const routerStarted = performance.now();
for (let index = 0; index < 1000; index += 1) classifyExecutiveIntent(routerSamples[index % routerSamples.length]);
const routerElapsed = performance.now() - routerStarted;

const results = [];
for (const item of cases.filter((candidate) => !requestedType || candidate.type === requestedType)) results.push(await benchmark(item));
const report = {
  ok: results.every((item) => item.ok),
  label,
  created_at: new Date().toISOString(),
  router: { calls: 1000, total_ms: Number(routerElapsed.toFixed(3)), average_ms: Number((routerElapsed / 1000).toFixed(4)) },
  results,
};
if (outputArg) await writeFile(path.resolve(outputArg.slice(9)), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));
