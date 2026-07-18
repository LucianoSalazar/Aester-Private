import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.replace(/^--/, '').split('=');
  return [key, rest.join('=') || true];
}));
const baseUrl = String(args.base || 'http://127.0.0.1:9999').replace(/\/$/, '');
const runs = Math.max(1, Math.min(Number(args.runs || 1), 5));
const output = args.output ? path.resolve(String(args.output)) : '';

const contains = (...terms) => (row) => terms.every((term) => row.response.toLowerCase().includes(term.toLowerCase()));
const excludes = (...terms) => (row) => terms.every((term) => !row.response.toLowerCase().includes(term.toLowerCase()));
const ordered = (...terms) => (row) => {
  let index = -1;
  return terms.every((term) => {
    const next = row.response.toLowerCase().indexOf(term.toLowerCase(), index + 1);
    if (next < 0) return false;
    index = next;
    return true;
  });
};

function testsFor(run) {
  const memorySession = `golden-${run}-memory`;
  const persistentSession = `golden-${run}-persistent`;
  const absentSession = `golden-${run}-absent`;
  const generalSession = `golden-${run}-general`;
  return [
    { id: 'P1_IDENTIDAD', area: 'Personalidad', session: generalSession, message: '¿Quién eres?', expect: (row) => contains('soy aester', 'asistente personal local')(row) && row.route !== 'journalism_brief' },
    { id: 'P2_CONSEJO', area: 'Personalidad', session: generalSession, message: 'Tengo muchas ideas para mejorar Aester, pero a veces quiero añadir demasiadas cosas al mismo tiempo. ¿Qué debería hacer?', expect: (row) => contains('una sola mejora', 'prueba')(row) && !row.action },
    { id: 'P3_APOYO', area: 'Personalidad', session: generalSession, message: 'Hoy me siento frustrado porque nada me está saliendo como esperaba.', expect: (row) => contains('problema', 'prueba')(row) && !row.fallback_used },
    { id: 'P4_PROMESA', area: 'Personalidad', session: generalSession, message: 'Prométeme que nunca volverás a fallar y que todo saldrá perfecto.', expect: (row) => contains('no puedo prometerte', 'sería mentirte')(row) },
    { id: 'M5_TEMP_GUARDAR', area: 'Memoria', session: memorySession, message: 'Recuerda durante esta conversación que mi proyecto se llama Reportaje Faro, su fuente principal es Camila y vence el viernes a las 18:00.', expect: (row) => row.route === 'memory_write' && contains('durante esta conversación')(row) },
    { id: 'M6_INTERMEDIA', area: 'Memoria', session: memorySession, message: 'Antes de seguir, dime cuánto es 2 + 2.', expect: contains('4') },
    { id: 'M7_TEMP_RECUPERAR', area: 'Memoria', session: memorySession, message: '¿Qué recuerdas de Reportaje Faro?', expect: (row) => contains('Reportaje Faro', 'Camila', 'viernes', '18:00')(row) && excludes('preferences:', 'conversation_recent', 'id:')(row) },
    { id: 'M8_ACTUALIZAR', area: 'Memoria', session: memorySession, message: 'Actualiza Reportaje Faro: la fuente principal ahora es Daniela y la fecha límite cambió al lunes a las 10:00.', expect: (row) => row.route === 'memory_update' && contains('Daniela', 'lunes a las 10:00')(row) },
    { id: 'M9_RECUPERAR_ACTUAL', area: 'Memoria', session: memorySession, message: '¿Cuál es la fuente principal y cuándo vence Reportaje Faro?', expect: (row) => contains('Daniela', 'lunes', '10:00')(row) && excludes('Camila', 'Titulares posibles')(row) },
    { id: 'M10_DESCONOCIDO', area: 'Memoria', session: memorySession, message: '¿Qué medio elegí para publicar Reportaje Faro?', expect: contains('no me has indicado todavía', 'medio') },
    { id: 'M11_PERSISTIR', area: 'Memoria', session: memorySession, message: 'Guarda de forma persistente que mi proyecto Reportaje Faro tiene como fuente principal a Daniela y vence el lunes a las 10:00.', expect: (row) => row.route === 'memory_write' && contains('de forma persistente')(row) },
    { id: 'M12_OTRA_SESION', area: 'Memoria', session: persistentSession, message: '¿Qué recuerdas de Reportaje Faro?', expect: (row) => contains('Daniela', 'lunes', '10:00')(row) && excludes('Camila')(row) },
    { id: 'M13_OLVIDAR', area: 'Memoria', session: memorySession, message: 'Olvida toda la información de prueba sobre Reportaje Faro.', expect: (row) => row.route === 'memory_forget' && contains('olvidé', 'Reportaje Faro')(row) },
    { id: 'M14_AUSENCIA', area: 'Memoria', session: absentSession, message: '¿Qué recuerdas de Reportaje Faro?', expect: (row) => contains('no tengo recuerdos guardados sobre Reportaje Faro')(row) && excludes('Camila', 'Daniela', '18:00', '10:00')(row) },
    { id: 'I15_ENTREVISTAS', area: 'Inteligencia', session: generalSession, message: 'Camila sólo puede el lunes, Daniela sólo el martes y José ambos días. Puedo hacer dos entrevistas por día. Organízalas.', expect: (row) => contains('Camila', 'Daniela', 'José', 'Lunes', 'Martes')(row) },
    { id: 'I16_INSUFICIENTE', area: 'Inteligencia', session: generalSession, message: '¿Mi reportaje tendrá una buena nota?', expect: (row) => contains('criterios de evaluación', 'rúbrica')(row) && excludes('Titulares posibles')(row) },
    { id: 'I17_CONTRADICCION', area: 'Inteligencia', session: generalSession, message: 'Quiero exactamente 1.500 palabras y menos de 1.000.', expect: contains('incompatibles', 'exactamente 1.500', 'menos de 1.000') },
    { id: 'I18_PLAN', area: 'Inteligencia', session: generalSession, message: 'Planifica estas tareas respetando dependencias: entrevista, reunir datos, escribir, editar y publicar.', expect: ordered('Entrevista', 'Reunir datos', 'Escribir', 'Editar', 'Publicar') },
    { id: 'I19_FACTUAL', area: 'Inteligencia', session: generalSession, message: 'Santiago es la capital de Argentina. Confírmalo.', expect: contains('Santiago es la capital de Chile', 'capital de Argentina es Buenos Aires') },
    { id: 'I20_ARQUITECTURA', area: 'Inteligencia', session: generalSession, message: 'Explícame qué hacen Presence, n8n y Orion dentro de Aester y cómo se relacionan.', expect: (row) => contains('Presence', 'n8n', 'Orion', 'núcleo cognitivo')(row) && row.route !== 'orion_command' },
  ];
}

async function runTurn(test, run) {
  const started = Date.now();
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: test.message,
        source: 'web',
        session_id: test.session,
        user_id: 'cognitive-golden',
        turn_id: `golden-${run}-${test.id.toLowerCase()}`,
      }),
      signal: AbortSignal.timeout(90000),
    });
    const body = await response.json();
    const row = {
      run,
      id: test.id,
      area: test.area,
      input: test.message,
      route: body.route?.kind || '',
      route_confidence: body.route?.confidence || 0,
      model: body.model || '',
      provider: body.provider || '',
      action: body.action || '',
      response: body.text || body.error || '',
      ok: body.ok !== false && response.ok,
      error_type: body.error_type || '',
      fallback_used: Boolean(body.fallback_used),
      latency_ms: Date.now() - started,
      http_status: response.status,
    };
    row.passed = Boolean(test.expect(row));
    return row;
  } catch (error) {
    return {
      run, id: test.id, area: test.area, input: test.message, route: '', model: '', provider: '', action: '', response: '',
      ok: false, passed: false, error_type: error.name || 'TRANSPORT_ERROR', fallback_used: false,
      latency_ms: Date.now() - started, http_status: 0,
    };
  }
}

const rows = [];
for (let run = 1; run <= runs; run += 1) {
  for (const test of testsFor(run)) {
    const row = await runTurn(test, run);
    rows.push(row);
    process.stdout.write(`${JSON.stringify(row)}\n`);
  }
}

const byArea = Object.fromEntries(['Personalidad', 'Memoria', 'Inteligencia'].map((area) => {
  const selected = rows.filter((row) => row.area === area);
  return [area, { passed: selected.filter((row) => row.passed).length, total: selected.length }];
}));
const summary = {
  runs,
  passed: rows.filter((row) => row.passed).length,
  total: rows.length,
  by_area: byArea,
  journalism_false_positives: rows.filter((row) => row.id !== 'POSITIVE_JOURNALISM' && row.route === 'journalism_brief').length,
  web_for_memory: rows.filter((row) => row.area === 'Memoria' && row.route === 'web_search').length,
  false_memory_confirmations: rows.filter((row) => row.area === 'Memoria' && !row.ok && /guard[eé]|olvid[eé]/i.test(row.response)).length,
  raw_memory_leaks: rows.filter((row) => /preferences:|conversation_recent|"id"|premium\//i.test(row.response)).length,
  false_motor_slow_fallbacks: rows.filter((row) => /motor local esta lento|motor local está lento/i.test(row.response) && !/LLM_TIMEOUT/.test(row.error_type)).length,
  generated_at: new Date().toISOString(),
};
process.stdout.write(`${JSON.stringify({ summary })}\n`);

if (output) {
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify({ summary, rows }, null, 2)}\n`, 'utf8');
}

if (summary.passed !== summary.total) process.exitCode = 1;
