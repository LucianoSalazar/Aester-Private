import { detectSafeActionIntent } from '../server/aester/actions/canonical_action_intent.js';
import { getTool } from '../server/aester/actions/canonical_tool_registry.js';
import { normalizeAesterInput } from '../server/aester/conversation/input_normalizer.js';

const BACKEND = String(process.env.AESTER_BACKEND_URL || 'http://127.0.0.1:9999').replace(/\/$/, '');

const ACTION_CASES = [
  ['Aester, abre Spotify', 'open_spotify_search'],
  ['Estelabre YouTube', 'open_youtube_search'],
  ['Asterable Gmail', 'open_gmail'],
  ['Oye a Ester abre calendario', 'open_calendar'],
  ['abre Chrome', 'open_chrome'],
  ['abre la interfaz de Aester', 'open_aester_interface'],
  ['sube el volumen', 'adjust_volume'],
  ['baja el volumen', 'adjust_volume'],
  ['silencia el volumen', 'adjust_volume'],
  ['dime la hora', 'get_local_time'],
  ['cual es el estado de n8n', 'get_n8n_status'],
  ['pon jazz en Spotify', 'play_spotify_search_safe'],
  ['abre YouTube y busca musica relajante', 'open_youtube_search'],
  ['pon musica para estudiar', 'music_platform_choice'],
  ['crea un documento Word que diga prueba dorada', 'create_word_document'],
];

const NON_ACTION_CASES = [
  'quiero hablar de mi calendario',
  'como te llamas',
  'hoy me siento cansado',
  'explicame que es una cronica periodistica',
  'abre una aplicacion que no existe llamada Nebulosa',
];

async function postChat(message, source) {
  const response = await fetch(`${BACKEND}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, source, voiceMode: false, brainMode: 'fast' }),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json();
  return {
    source,
    http_status: response.status,
    ok: response.ok && payload.ok !== false,
    route: payload.route?.kind || '',
    action: payload.action || payload.route?.data?.action || '',
    model: payload.model || '',
    provider: payload.provider || '',
    response_related: /son las/i.test(String(payload.text || '')),
  };
}

const classifications = ACTION_CASES.map(([phrase, expected]) => {
  const normalized = normalizeAesterInput(phrase);
  const intent = detectSafeActionIntent(normalized.text);
  const action = intent?.action || '';
  const clarification = action === 'music_platform_choice';
  const registered = clarification ? true : Boolean(getTool(action));
  const query = String(intent?.payload?.query || intent?.query || '');
  return {
    phrase,
    normalized: normalized.text,
    expected,
    action,
    confidence: intent?.confidence ?? null,
    registered,
    wakeword_removed: normalized.wakeword_removed,
    query_contains_wakeword: /\baester\b/i.test(query),
    passed: action === expected && registered && !/\baester\b/i.test(query),
  };
});

const nonActions = NON_ACTION_CASES.map((phrase) => {
  const normalized = normalizeAesterInput(phrase);
  const intent = detectSafeActionIntent(normalized.text);
  return {
    phrase,
    action: intent?.action || null,
    passed: intent === null,
  };
});

const channels = ['web', 'presence_hotword', 'presence_click', 'presence_hotkey', 'direct_backend'];
const parity = [];
for (const source of channels) {
  parity.push(await postChat('Aester dime la hora', source));
}
const parityPassed = parity.every((row) => (
  row.ok
  && row.http_status === 200
  && row.route === 'safe_action'
  && row.action === 'get_local_time'
  && row.response_related
));

const report = {
  backend: BACKEND,
  generated_at: new Date().toISOString(),
  acceptance_scope: 'post-capture semantic path; physical microphone remains manual',
  classifications: {
    passed: classifications.filter((row) => row.passed).length,
    total: classifications.length,
    rows: classifications,
  },
  non_actions: {
    passed: nonActions.filter((row) => row.passed).length,
    total: nonActions.length,
    rows: nonActions,
  },
  channel_parity: {
    passed: parity.filter((row) => row.ok && row.action === 'get_local_time').length,
    total: parity.length,
    same_route_and_action: parityPassed,
    rows: parity,
  },
};

console.log(JSON.stringify(report, null, 2));
if (
  report.classifications.passed !== report.classifications.total
  || report.non_actions.passed !== report.non_actions.total
  || !report.channel_parity.same_route_and_action
) process.exitCode = 1;
