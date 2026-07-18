import { execFile } from 'child_process';
import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(MODULE_DIR, '..', '..', '..');
export const LATEST_REPORT_PATH = path.join(PROJECT_ROOT, 'orion', 'reports', 'latest.json');
const ALLOWED_SCOPES = new Set(['full', 'bugs', 'memory', 'models', 'n8n', 'extensions']);

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function command(action, scope, original, confidence = 0.98) {
  return {
    kind: 'orion_command',
    action,
    scope,
    confidence,
    original: String(original || '').trim(),
  };
}

export function detectOrionCommand(message = '') {
  const original = String(message || '').trim();
  const text = fold(original);
  if (!original || original.length > 600 || !/\borion\b/.test(text)) return null;

  if (/\b(ultimo|ultima|reciente|actual)\b.*\b(reporte|informe|estado|revision)\b/.test(text)
    || /\b(que dice|muestrame|resume)\b.*\borion\b/.test(text)
    || /\borion\b.*\b(muestra|muestrame|consulta)\b.*\b(estado|reporte|informe|revision)\b/.test(text)) {
    return command('latest', 'latest', original, 0.97);
  }

  // Esta prioridad evita que "Aester responde mal" caiga en full solo por nombrar Aester.
  if (/\b(responde mal|respuesta[s]? mala[s]?|por que aester responde|aester falla|bug|bugs|error|errores|falla|fallas|problema|problemas)\b/.test(text)) {
    return command('inspect', 'bugs', original);
  }
  if (/\b(memoria|memory)\b/.test(text)) return command('inspect', 'memory', original);
  if (/\b(modelo|modelos|model)\b/.test(text)) return command('inspect', 'models', original);
  if (/\b(n8n|gateway|cloudflare|webhook)\b/.test(text)) return command('inspect', 'n8n', original);
  if (/\b(extension|extensiones|extensions)\b/.test(text)) return command('inspect', 'extensions', original);
  if (/\b(completa|completo|full|todo|aester|revisa|revision|inspeccion|audita)\b/.test(text)) {
    return command('inspect', 'full', original, 0.96);
  }
  return null;
}

function parseJsonOutput(stdout = '') {
  const text = String(stdout || '').trim();
  if (!text) throw new Error('Orion no entrego un reporte JSON.');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('La salida de Orion no contiene JSON valido.');
  return JSON.parse(text.slice(start, end + 1));
}

async function defaultRunner({ python, args, cwd, timeoutMs }) {
  const env = {
    ...process.env,
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONPATH: [cwd, process.env.PYTHONPATH || ''].filter(Boolean).join(path.delimiter),
  };
  try {
    const result = await execFileAsync(python, args, {
      cwd,
      env,
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { stdout: result.stdout, stderr: result.stderr, exitCode: 0 };
  } catch (error) {
    // Orion usa exit code 1 para estado CRITICO; el JSON de stdout sigue siendo valido.
    if (String(error?.stdout || '').trim()) {
      return { stdout: error.stdout, stderr: error.stderr || '', exitCode: Number(error.code) || 1 };
    }
    throw error;
  }
}

export async function readLatestOrionReport(reportPath = LATEST_REPORT_PATH) {
  const raw = await readFile(reportPath, 'utf8');
  return JSON.parse(raw);
}

export async function executeOrionCommand(orionCommand, options = {}) {
  if (!orionCommand || orionCommand.kind !== 'orion_command') {
    return { ok: false, error: 'Comando Orion invalido.' };
  }

  try {
    if (orionCommand.action === 'latest') {
      const report = await readLatestOrionReport(options.reportPath || LATEST_REPORT_PATH);
      return { ok: true, source: 'latest', command: orionCommand, report };
    }
    if (orionCommand.action !== 'inspect' || !ALLOWED_SCOPES.has(orionCommand.scope)) {
      return { ok: false, error: 'Scope Orion no permitido.', command: orionCommand };
    }

    const runner = options.runner || defaultRunner;
    const result = await runner({
      python: options.python || process.env.AESTER_PYTHON || 'python',
      args: ['-m', 'orion.orion_core', 'inspect', '--scope', orionCommand.scope],
      cwd: options.cwd || PROJECT_ROOT,
      timeoutMs: Number(options.timeoutMs || 60000),
    });
    const report = parseJsonOutput(result.stdout);
    return {
      ok: true,
      source: 'live',
      command: orionCommand,
      report,
      exitCode: result.exitCode || 0,
    };
  } catch (error) {
    return {
      ok: false,
      source: orionCommand.action === 'latest' ? 'latest' : 'live',
      command: orionCommand,
      error: String(error?.message || error || 'Orion no disponible').slice(0, 240),
    };
  }
}

function compactProblem(problem = {}) {
  return {
    severity: problem.gravedad || problem.severity || 'atencion',
    evidence: String(problem.evidencia || problem.message || '').slice(0, 320),
    likelyCause: String(problem.causa_probable || '').slice(0, 220),
    affected: String(problem.afectado || '').slice(0, 220),
    suggestion: String(problem.solucion_sugerida || '').slice(0, 260),
    needsUser: Boolean(problem.requiere_intervencion_usuario),
  };
}

export function compactOrionReport(report = {}) {
  const modules = Array.isArray(report.modulos) ? report.modulos : [];
  const moduleSummary = modules.slice(0, 10).map((item) => ({
    module: item.module || 'unknown',
    status: item.status || 'unknown',
    problems: (Array.isArray(item.problems) ? item.problems : []).slice(0, 3).map(compactProblem),
  }));
  const problems = moduleSummary.flatMap((item) => item.problems.map((problem) => ({
    module: item.module,
    ...problem,
  })));
  return {
    generatedAt: report.fecha_hora || report.timestamp || '',
    reviewType: report.tipo_revision || '',
    scope: report.metadata?.scope || report.scope || '',
    overall: report.estado_general || 'DESCONOCIDO',
    moduleCount: modules.length,
    problemCount: problems.length,
    modules: moduleSummary,
    importantProblems: problems.slice(0, 8),
  };
}

export function buildOrionSummaryPrompt(userMessage = '', execution = {}) {
  const compact = compactOrionReport(execution.report || {});
  const safeDraft = buildOrionFallbackSummary(execution);
  const scopeNames = {
    full: 'el estado general de Aester',
    bugs: 'los errores y senales de funcionamiento',
    memory: 'la memoria',
    models: 'los modelos y su router',
    extensions: 'las extensiones',
  };
  const subject = scopeNames[compact.scope] || 'el estado de Aester';
  const moduleStates = compact.modules
    .map((item) => `${item.module}: ${item.status}`)
    .join(', ')
    .slice(0, 500);
  const findings = compact.importantProblems.slice(0, 3).map((item, index) => {
    const evidence = String(item.evidence || '').slice(0, 180);
    const suggestion = String(item.suggestion || '').slice(0, 140);
    return `${index + 1}. ${evidence}${suggestion ? ` Siguiente paso sugerido: ${suggestion}` : ''}`;
  });
  return [
    `El usuario pidio: ${String(userMessage || '').trim()}`,
    'Tarea: responde SOLO en espanol natural, con la voz calida, cercana y breve de Aester.',
    'Habla en primera persona como Aester: tu revisaste el informe interno; Orion nunca habla directamente.',
    'No saludes. No uses listas, titulos, ingles, JSON, nombres de modulos, rutas, scopes ni jerga del sistema.',
    'Entrega un maximo de 3 frases y 70 palabras: estado general, hallazgo principal y siguiente paso solo si hace falta.',
    `Tema ya revisado: ${subject}. Habla siempre en pasado; no digas que vas a revisar ni que iniciaste una accion.`,
    'Formato obligatorio: comienza exactamente con "Listo, querido. Revise..." y continua como conversacion, sin enumeraciones.',
    `Revision: ${execution.source === 'latest' ? 'ultimo informe disponible' : 'ejecutada ahora'}. Estado general: ${compact.overall}.`,
    `Estado de componentes internos: ${moduleStates || 'sin detalle adicional'}.`,
    findings.length ? `Hallazgos confiables:\n${findings.join('\n')}` : 'Hallazgos confiables: no se detectaron problemas relevantes.',
    `Borrador factual seguro: ${safeDraft}`,
    'Devuelve solamente una version natural de ese borrador. Conserva sus hechos, no agregues acciones ni datos nuevos.',
    'Ahora responde directamente como Aester, sin repetir estas instrucciones ni el pedido del usuario.',
  ].join('\n');
}

export function isNaturalOrionSummary(text = '', context = {}) {
  const clean = String(text || '').trim();
  const normalized = fold(clean);
  if (!clean || clean.length > 450 || !/[.!?]$/.test(clean) || clean.includes('\n')) return false;
  if (!/^listo (querido|rey|compa|amigo) revise\b/.test(normalized)) return false;
  if (/based on|here'?s|the information|software or application|log analyzer|scope|json|orion_bridge/i.test(clean)) return false;
  if (/[A-Z]:\\|\\\\|\/orion\/|\.json\b|\.log\b/i.test(clean)) return false;
  if (/a continuacion|informacion proporcionada|estoy aqui para ayudar|me gustaria agradecer|estado general|componentes internos|siguiente paso sugerido|asteriscos/.test(normalized)) return false;
  if (/\b(revisare|voy a revisar|listo para revisar|iniciad[ao]|procedere|realizare|no hagas nada|no se ha|aun no|modulo)\b/.test(normalized)) return false;
  if (/memoria interno|memoria interna aun|ultimo\s*=/.test(normalized)) return false;
  if (/config_validator|log_analyzer|performance_monitor|router_checker|memory_auditor|model_checker|extension_checker/i.test(clean)) return false;
  if (/\n\s*(?:\d+[.)]|[-*+])|\b1\.\s|\b2\.\s/i.test(clean)) return false;
  if (/^\s*(hola|orion[, :]*)/i.test(clean)) return false;
  const scopeSignals = {
    full: /\b(aester|estado)\b/,
    bugs: /\b(error|errores|falla|fallas|funcionamiento|timeout|timeouts)\b/,
    memory: /\bmemoria\b/,
    models: /\b(?:modelo|modelos|router)\b/,
    extensions: /\bextension|extensiones\b/,
  };
  if (scopeSignals[context.scope] && !scopeSignals[context.scope].test(normalized)) return false;
  if (String(context.overall || '').toUpperCase() === 'OK' && /\b(problema|error|falla|no hagas|hasta que)\b/.test(normalized)) return false;
  return true;
}

export function buildOrionFallbackSummary(execution = {}) {
  if (!execution.ok) {
    return 'Uy, no pude completar la revision de Orion ahora mismo. Aester sigue funcionando normal; conviene intentarlo otra vez en un momento.';
  }
  const compact = compactOrionReport(execution.report || {});
  const state = String(compact.overall || 'DESCONOCIDO').toUpperCase();
  const scopeNames = {
    full: 'el estado general de Aester',
    bugs: 'los errores y señales de funcionamiento',
    memory: 'la memoria',
    models: 'los modelos y su router',
    extensions: 'las extensiones',
  };
  const subject = scopeNames[compact.scope] || 'el estado de Aester';
  const intro = state === 'OK'
    ? `Listo, querido. Revisé ${subject} y está todo estable por ese lado.`
    : state === 'CRITICO'
      ? `Ojo, querido. Revisé ${subject} y encontré un punto crítico que conviene mirar antes de seguir.`
      : `Listo, querido. Revisé ${subject}: Aester sigue operativo, pero hay algunos puntos que merecen atención.`;
  if (state === 'OK') return intro;
  if (compact.scope === 'models') {
    return `${intro} Lo principal es que el router registró errores repetidos en uno de los cerebros; conviene revisar ese diagnóstico antes de cambiar modelos.`;
  }
  const finding = String(compact.importantProblems[0]?.evidence || '')
    .replace(/[A-Z]:\\[^\s,;]+/g, 'un registro interno')
    .replace(/\s+/g, ' ')
    .slice(0, 170)
    .replace(/[.,:;=\s]+$/g, '')
    .trim();
  return finding ? `${intro} Lo principal: ${finding}.` : intro;
}
