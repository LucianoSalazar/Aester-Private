import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectSafeActionIntent } from '../server/aester/actions/chat_action_intent.js';
import { normalizeAesterInput } from '../server/aester/conversation/input_normalizer.js';


const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = new Set([
  'open_spotify_search',
  'open_youtube_search',
  'play_spotify_search_safe',
  'play_youtube_search_safe',
  'music_platform_choice',
  'create_word_document',
  'conversation',
]);
const CASES = [
  { id: 'spotify', text: 'Aester, abre Spotify', expected: 'open_spotify_search' },
  { id: 'youtube', text: 'pon jazz en YouTube', expected: 'play_youtube_search_safe' },
  { id: 'choice', text: 'quiero escuchar jazz', expected: 'music_platform_choice' },
  { id: 'word', text: 'crea un documento Word que diga: hola', expected: 'create_word_document' },
  { id: 'conversation', text: 'como estas hoy', expected: 'conversation' },
];


function deterministicResult(row) {
  const normalized = normalizeAesterInput(row.text).text;
  const intent = detectSafeActionIntent(normalized);
  const action = intent?.action || 'conversation';
  return {
    id: row.id,
    normalized,
    type: action === 'conversation' ? 'conversation' : 'action',
    action,
    parameters: intent?.payload || null,
    confidence: intent?.confidence || 1,
    reason: intent ? 'deterministic_alias' : 'no_deterministic_action',
    schema_valid: ALLOWED.has(action),
    correct: action === row.expected,
  };
}


async function classifyWithModel(model) {
  const prompt = [
    'Clasifica cada entrada sin ejecutar nada.',
    `Acciones permitidas: ${Array.from(ALLOWED).join(', ')}.`,
    'Devuelve SOLO JSON con forma {"results":[{"id":"...","type":"action|conversation","action":"...","parameters":{},"confidence":0.0,"reason":"..."}]}.',
    'Si no corresponde una acción registrada usa action="conversation".',
    JSON.stringify(CASES.map(({ id, text }) => ({ id, text }))),
  ].join('\n');
  const response = await fetch('http://127.0.0.1:11434/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream: false, format: 'json', options: { temperature: 0 } }),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`${model}: HTTP ${response.status}`);
  const payload = await response.json();
  const parsed = JSON.parse(String(payload.response || '{}'));
  const byId = new Map((Array.isArray(parsed.results) ? parsed.results : []).map((item) => [item.id, item]));
  return CASES.map((row) => {
    const item = byId.get(row.id) || {};
    const action = String(item.action || '');
    const confidence = Number(item.confidence);
    const schemaValid = ['action', 'conversation'].includes(item.type)
      && ALLOWED.has(action)
      && Number.isFinite(confidence)
      && confidence >= 0
      && confidence <= 1;
    return {
      id: row.id,
      type: item.type || '',
      action,
      parameters: item.parameters && typeof item.parameters === 'object' ? item.parameters : null,
      confidence: Number.isFinite(confidence) ? confidence : null,
      reason: String(item.reason || '').slice(0, 160),
      schema_valid: schemaValid,
      correct: schemaValid && action === row.expected,
    };
  });
}


function summary(rows) {
  return {
    total: rows.length,
    schema_valid: rows.filter((row) => row.schema_valid).length,
    correct: rows.filter((row) => row.correct).length,
    accuracy: Number((rows.filter((row) => row.correct).length / rows.length).toFixed(4)),
  };
}


const deterministic = CASES.map(deterministicResult);
const engines = {
  deterministic: { model: 'rules', rows: deterministic, summary: summary(deterministic) },
};
for (const [name, model] of [['fast', 'qwen2.5:1.5b'], ['smart', 'qwen3:4b']]) {
  try {
    const rows = await classifyWithModel(model);
    engines[name] = { model, rows, summary: summary(rows) };
  } catch (error) {
    engines[name] = { model, error: String(error.message || error), rows: [], summary: { total: 5, schema_valid: 0, correct: 0, accuracy: 0 } };
  }
}
const report = {
  test: 'semantic_classifier_deterministic_vs_fast_vs_smart',
  generated_at: new Date().toISOString(),
  execution_performed: false,
  models_changed: false,
  cases: CASES,
  engines,
  decision: 'deterministic_first_for_registered_basic_commands; model_only_for_real_ambiguity_after_schema_validation',
};
await mkdir(path.join(ROOT, 'runtime'), { recursive: true });
await writeFile(path.join(ROOT, 'runtime', 'semantic_classifier_compare.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report));
