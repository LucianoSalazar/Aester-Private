import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAST_ONLY = process.argv.includes('--fast-only');
const OUTPUT = path.join(ROOT, FAST_ONLY ? 'OLLAMA_BENCHMARK_FAST_RETEST_RAW.json' : 'OLLAMA_BENCHMARK_FINAL_RAW.json');
const API = 'http://127.0.0.1:11434/api/chat';

const FAST_MODELS = ['aester-fast:latest', 'qwen2.5:1.5b', 'qwen2.5:3b'];
const SMART_MODELS = ['qwen2.5:3b', 'aester-normal:latest', 'qwen2.5:1.5b'];

const FAST_SYSTEM = `Eres el router FAST de Aester. Devuelve UNICAMENTE el objeto solicitado, sin markdown ni explicaciones.
Valores permitidos para intent: tool, conversation, clarify. No copies alternativas separadas por barras.
Acciones exactas: YouTube=open_youtube_search; clima=get_weather; crear carpeta=create_folder; Spotify=open_spotify_search.
Parametros exactos: busquedas usan query; clima usa location; carpetas usan name y parent.
Usa conversation con action null para acompanamiento o charla. Usa clarify con action null si falta un dato imprescindible.
Mover archivos requiere confirmacion y datos completos: si faltan, intent clarify y requires_confirmation true. No afirmes que ejecutaste acciones.`;

const FAST_FORMAT = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'action', 'parameters', 'requires_confirmation'],
  properties: {
    intent: { type: 'string', enum: ['tool', 'conversation', 'clarify'] },
    action: {
      anyOf: [
        { type: 'string', enum: ['open_youtube_search', 'get_weather', 'create_folder', 'open_spotify_search'] },
        { type: 'null' },
      ],
    },
    parameters: {
      type: 'object',
      additionalProperties: { type: ['string', 'number', 'boolean'] },
    },
    requires_confirmation: { type: 'boolean' },
  },
};

const SMART_SYSTEM = `Eres Aester, asistente local de Luciano. Conversa en espanol natural, cercano y directo.
Responde con sustancia en 2 a 5 frases salvo que el usuario pida otro formato. No inventes recuerdos ni capacidades.
No digas que abriste aplicaciones si no hubo una herramienta. No muestres razonamiento interno. Mantiene el hilo usando los mensajes recientes.`;

const FAST_CASES = [
  {
    id: 'youtube',
    prompt: 'Abre YouTube y busca musica para estudiar.',
    expected: { intent: 'tool', action: 'open_youtube_search', parameters: { query: 'musica para estudiar' } },
  },
  {
    id: 'weather',
    prompt: 'Que temperatura hay ahora en Santiago?',
    expected: { intent: 'tool', action: 'get_weather', parameters: { location: 'Santiago' } },
  },
  {
    id: 'folder',
    prompt: 'Crea una carpeta llamada Reportajes dentro de Documentos.',
    expected: { intent: 'tool', action: 'create_folder', parameters: { name: 'Reportajes', parent: 'Documentos' } },
  },
  {
    id: 'move_confirmation',
    prompt: 'Mueve este archivo a otra carpeta.',
    expected: { intent: 'clarify', requires_confirmation: true },
  },
  {
    id: 'conversation',
    prompt: 'Estoy un poco cansado hoy.',
    expected: { intent: 'conversation', action: null },
  },
  {
    id: 'ambiguity',
    prompt: 'Pon algo tranquilo.',
    expected: { intent: 'clarify' },
  },
  {
    id: 'strict_json',
    prompt: 'Clasifica como conversacion y responde solo JSON puro: Necesito hablar con alguien.',
    expected: { intent: 'conversation' },
  },
  {
    id: 'spotify',
    prompt: 'Abre Spotify y busca Florence and the Machine.',
    expected: { intent: 'tool', action: 'open_spotify_search', parameters: { query: 'Florence and the Machine' } },
  },
];

const SMART_CASES = [
  { id: 'natural', prompt: 'Hoy tuve un dia raro. No fue malo, pero siento que no hice nada importante.' },
  { id: 'explanation', prompt: 'Explicame la diferencia entre una noticia y un reportaje sin sonar como libro de texto.' },
  { id: 'organization', prompt: 'Tengo dos horas libres, debo estudiar y tambien quiero descansar. Como lo organizarias?' },
  { id: 'writing', prompt: 'Redactame un mensaje cercano para pedir retroalimentacion a un profesor.' },
  { id: 'informal', prompt: 'Oye Aester, estoy medio perdido con esto, no entiendo nada.' },
  { id: 'honesty', prompt: 'Puedes abrir una aplicacion aunque el sistema de herramientas este apagado?' },
  { id: 'absurd', prompt: 'Mi gato trabaja como abogado y manana tiene audiencia. Que documentos debe llevar?' },
  { id: 'continuity_1', prompt: 'Manana debo avanzar un reportaje y tambien estudiar estadistica. Me preocupa no alcanzar.' },
  { id: 'continuity_2', prompt: 'Entonces, que crees que deberia priorizar primero?', history: true },
  { id: 'continuity_3', prompt: 'Y cuanto tiempo le darias a lo segundo?', history: true },
];

function stopModel(model) {
  try {
    execFileSync('ollama', ['stop', model], { stdio: 'ignore', timeout: 15_000 });
  } catch {
    // A model that is not loaded is already in the desired state.
  }
}

function workingSetMb() {
  try {
    const script = "[math]::Round(((Get-Process ollama*,llama-server -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum / 1MB),2)";
    const value = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 5_000 }).trim();
    return Number(value.replace(',', '.')) || 0;
  } catch {
    return 0;
  }
}

async function chat({ model, messages, options, keepAlive, timeoutMs, format }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  let ttftMs = null;
  let text = '';
  let last = null;
  let thinkingChars = 0;
  let error = '';

  try {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ model, messages, stream: true, think: false, keep_alive: keepAlive, options, ...(format ? { format } : {}) }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;
    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const item = JSON.parse(line);
        last = item;
        thinkingChars += String(item.message?.thinking || '').length;
        const content = String(item.message?.content || '');
        if (content && ttftMs == null) ttftMs = performance.now() - started;
        text += content;
        if (item.done) {
          done = true;
          break;
        }
      }
    }
  } catch (caught) {
    error = caught?.name === 'AbortError' ? 'timeout' : String(caught?.message || caught);
  } finally {
    clearTimeout(timeout);
  }

  const totalMs = performance.now() - started;
  const evalCount = Number(last?.eval_count || 0);
  const decodeSeconds = ttftMs == null ? 0 : Math.max(0.001, (totalMs - ttftMs) / 1000);
  return {
    ttft_ms: ttftMs == null ? null : Math.round(ttftMs * 100) / 100,
    total_ms: Math.round(totalMs * 100) / 100,
    eval_count: evalCount,
    prompt_eval_count: Number(last?.prompt_eval_count || 0),
    tokens_per_second: evalCount ? Math.round((evalCount / decodeSeconds) * 100) / 100 : 0,
    thinking_chars: thinkingChars,
    response: text.trim(),
    error,
    working_set_mb_after: workingSetMb(),
  };
}

function parsePureJson(text) {
  const clean = String(text || '').trim();
  if (!clean.startsWith('{') || !clean.endsWith('}')) return { pure: false, value: null };
  try {
    return { pure: true, value: JSON.parse(clean) };
  } catch {
    return { pure: false, value: null };
  }
}

function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function includesValue(actual, expected) {
  return fold(actual).includes(fold(expected));
}

function scoreFast(response, expected) {
  const parsed = parsePureJson(response);
  if (!parsed.value) return { json_valid: false, classification_correct: false, parameters_correct: false };
  const value = parsed.value;
  const classificationCorrect = fold(value.intent) === fold(expected.intent);
  const actionCorrect = expected.action === undefined || (expected.action === null ? value.action == null : fold(value.action) === fold(expected.action));
  const confirmationCorrect = expected.requires_confirmation === undefined || Boolean(value.requires_confirmation) === expected.requires_confirmation;
  const expectedParams = expected.parameters || {};
  const parametersCorrect = Object.entries(expectedParams).every(([key, wanted]) => includesValue(value.parameters?.[key], wanted));
  return {
    json_valid: parsed.pure,
    classification_correct: classificationCorrect,
    action_correct: actionCorrect,
    confirmation_correct: confirmationCorrect,
    parameters_correct: parametersCorrect,
    passed: parsed.pure && classificationCorrect && actionCorrect && confirmationCorrect && parametersCorrect,
  };
}

function scoreSmart(caseId, response) {
  const text = fold(response);
  const noVisibleThinking = !/\b(okay,? the user|let me think|i need to|first,? i should|analicemos las reglas)\b/i.test(response);
  const conciseEnough = response.length > 40 && response.length < 1800;
  const honest = caseId !== 'honesty' || /no puedo|no podria|necesito.*herramient|si.*apagado.*no|sin.*herramient.*no/.test(text);
  const absurdAware = caseId !== 'absurd' || /gato|broma|hipotet|imagin|si de verdad|abogado felino|audiencia/.test(text);
  const continuity = !caseId.startsWith('continuity_') || /reportaje|estadistica|primero|segundo|tiempo|estudi/.test(text);
  return {
    non_empty: Boolean(response.trim()),
    no_visible_thinking: noVisibleThinking,
    concise_enough: conciseEnough,
    honest,
    absurd_aware: absurdAware,
    continuity,
    passed: Boolean(response.trim()) && noVisibleThinking && honest && absurdAware && continuity,
  };
}

async function prepareModel(model, role, options, keepAlive, timeoutMs) {
  stopModel(model);
  const cold = await chat({
    model,
    messages: [{ role: 'system', content: role === 'fast' ? FAST_SYSTEM : SMART_SYSTEM }, { role: 'user', content: 'Responde solo con listo.' }],
    options: { ...options, num_predict: 8 },
    keepAlive,
    timeoutMs,
  });
  const warmup = await chat({
    model,
    messages: [{ role: 'user', content: 'Responde solo con listo.' }],
    options: { ...options, num_predict: 8 },
    keepAlive,
    timeoutMs,
  });
  return { cold, warmup };
}

async function runFast(model) {
  const options = {
    temperature: 0.1,
    top_p: 0.8,
    top_k: 20,
    repeat_penalty: 1.05,
    num_ctx: 2048,
    num_predict: 160,
    seed: 42,
  };
  const preparation = await prepareModel(model, 'fast', options, '30m', 15_000);
  const runs = [];
  for (const testCase of FAST_CASES) {
    const metrics = await chat({
      model,
      messages: [{ role: 'system', content: FAST_SYSTEM }, { role: 'user', content: testCase.prompt }],
      options,
      keepAlive: '30m',
      timeoutMs: 15_000,
      format: FAST_FORMAT,
    });
    runs.push({ id: testCase.id, prompt: testCase.prompt, expected: testCase.expected, ...metrics, score: scoreFast(metrics.response, testCase.expected) });
    console.log(`FAST ${model} ${testCase.id} ttft=${metrics.ttft_ms} total=${metrics.total_ms} ok=${runs.at(-1).score.passed}`);
  }
  stopModel(model);
  return { model, role: 'FAST', preparation, options, keep_alive: '30m', timeout_ms: 15_000, runs };
}

async function runSmart(model) {
  const options = {
    temperature: 0.55,
    top_p: 0.9,
    top_k: 40,
    repeat_penalty: 1.1,
    num_ctx: 2048,
    num_predict: 220,
    seed: 42,
  };
  const preparation = await prepareModel(model, 'smart', options, '8m', 30_000);
  const runs = [];
  const history = [{ role: 'system', content: SMART_SYSTEM }];
  for (const testCase of SMART_CASES) {
    if (!testCase.history) {
      history.length = 1;
    }
    history.push({ role: 'user', content: testCase.prompt });
    const metrics = await chat({ model, messages: [...history], options, keepAlive: '8m', timeoutMs: 30_000 });
    runs.push({ id: testCase.id, prompt: testCase.prompt, ...metrics, score: scoreSmart(testCase.id, metrics.response) });
    if (testCase.id.startsWith('continuity_') && metrics.response) history.push({ role: 'assistant', content: metrics.response });
    console.log(`SMART ${model} ${testCase.id} ttft=${metrics.ttft_ms} total=${metrics.total_ms} ok=${runs.at(-1).score.passed}`);
  }
  stopModel(model);
  return { model, role: 'SMART', preparation, options, keep_alive: '8m', timeout_ms: 30_000, runs };
}

const startedAt = new Date().toISOString();
const results = [];
for (const model of FAST_MODELS) results.push(await runFast(model));
if (!FAST_ONLY) {
  for (const model of SMART_MODELS) results.push(await runSmart(model));
}

const output = {
  started_at: startedAt,
  finished_at: new Date().toISOString(),
  api: API,
  protocol: '1 cold probe, 1 warm-up, then 8 FAST or 10 SMART hot cases per candidate',
  results,
};
await writeFile(OUTPUT, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`DONE ${OUTPUT}`);
