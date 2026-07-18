import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeGenerate } from '../ollama.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PYTHON = process.env.AESTER_MEMORY_PYTHON || (process.platform === 'win32'
  ? path.join(ROOT, '.venv-memory', 'Scripts', 'python.exe')
  : path.join(ROOT, '.venv-memory', 'bin', 'python'));
const SCHEMA = path.join(ROOT, 'server', 'aester', 'executive', 'plan_schema.py');

function parseModelJson(value) {
  if (value && typeof value === 'object') return value;
  const text = String(value || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error('planner_output_is_not_json');
  }
}

export function validatePlan(plan, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const child = spawn(PYTHON, [SCHEMA], { cwd: ROOT, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, errors: [{ msg: error.message }] });
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || '{}'));
      } catch {
        resolve({ ok: false, errors: [{ msg: stderr || stdout || 'invalid_validator_output' }] });
      }
    });
    child.stdin.end(JSON.stringify({ plan }));
  });
}

async function defaultModelCall(prompt, attempt) {
  const result = await safeGenerate({
    prompt,
    system: 'Eres el planificador ejecutivo de Aester. Devuelve exclusivamente JSON valido, sin markdown.',
    model: process.env.AESTER_PLANNER_MODEL || process.env.AESTER_DEEP_MODEL,
    options: { temperature: 0, num_predict: 700 },
    stream: false,
    timeoutMs: Number(process.env.AESTER_PLANNER_TIMEOUT_MS || 45000),
    endpoint: `executive-planner-attempt-${attempt + 1}`,
  });
  if (!result.ok) throw new Error(result.error || result.error_type || 'planner_model_failed');
  return result.text;
}

function basePrompt(objective, tools = []) {
  return [
    `Objetivo: ${objective}`,
    'Crea un plan de 2 a 6 pasos.',
    'Contrato exacto: {"version":1,"objective":"...","steps":[{"id":"step_1","tool":"nombre","description":"...","arguments":{},"depends_on":[]}]}',
    'No agregues campos. Cada dependencia debe referir a un paso anterior.',
    `Herramientas permitidas: ${tools.length ? tools.join(', ') : 'solo las provistas por el registro'}.`,
  ].join('\n');
}

export async function generateValidatedPlan({ objective, tools = [], modelCall = defaultModelCall } = {}) {
  let prompt = basePrompt(String(objective || '').trim(), tools);
  const attempts = [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await modelCall(prompt, attempt);
      const parsed = parseModelJson(raw);
      const validation = await validatePlan(parsed);
      attempts.push({ attempt: attempt + 1, valid: validation.ok, errors: validation.errors || [] });
      if (validation.ok) return { ok: true, plan: validation.plan, attempts, fallback: false };
      prompt = `${basePrompt(objective, tools)}\nEl intento anterior no valido: ${JSON.stringify(validation.errors)}. Corrige el formato.`;
    } catch (error) {
      attempts.push({ attempt: attempt + 1, valid: false, errors: [{ msg: error.message }] });
      prompt = `${basePrompt(objective, tools)}\nEl intento anterior fallo: ${error.message}. Devuelve solo JSON corregido.`;
    }
  }
  return {
    ok: false,
    plan: null,
    attempts,
    fallback: true,
    user_message: 'No pude validar un plan seguro. Sigo en modo conversación normal.',
  };
}
