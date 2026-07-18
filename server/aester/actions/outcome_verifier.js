import { execFile } from 'child_process';
import { statSync } from 'fs';

const SPOTIFY_ACTIONS = new Set([
  'spotify.open',
  'spotify.search',
]);

const YOUTUBE_ACTIONS = new Set([
  'youtube.open',
  'youtube.search',
  'youtube.open_result',
]);

const CHROME_DISPATCH_ACTIONS = new Set([
  'open_gmail',
  'open_calendar',
  'open_aester_interface',
]);

const FILE_ACTIONS = new Map([
  ['create_word_document', { kind: 'file', field: 'path' }],
  ['create_folder', { kind: 'directory', field: 'path' }],
  ['move_item', { kind: 'any', field: 'destination' }],
  ['move_file_confirmed', { kind: 'any', field: 'destination' }],
]);

function execFileOutput(command, args = []) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, timeout: 4000 }, (err, stdout = '') => {
      if (err) return reject(err);
      resolve(String(stdout));
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function defaultProcessProbe(processName) {
  if (process.platform === 'win32') {
    try {
      const output = await execFileOutput('tasklist.exe', [
        '/FI',
        `IMAGENAME eq ${processName}.exe`,
        '/FO',
        'CSV',
        '/NH',
      ]);
      return output.toLowerCase().includes(`"${processName.toLowerCase()}.exe"`);
    } catch {
      return false;
    }
  }

  try {
    const output = await execFileOutput('pgrep', ['-x', processName]);
    return Boolean(output.trim());
  } catch {
    return false;
  }
}

async function observeProcess(processName, options = {}) {
  const probe = options.processProbe || defaultProcessProbe;
  const sleep = options.sleep || delay;
  const delays = options.pollDelays || [0, 250, 600, 1000];
  for (const waitMs of delays) {
    if (waitMs > 0) await sleep(waitMs);
    if (await probe(processName)) return true;
  }
  return false;
}

function verifyFilesystemOutcome(action, result) {
  const rule = FILE_ACTIONS.get(action);
  const target = String(result?.[rule.field] || result?.path || '').trim();
  if (!target) {
    return {
      ok: false,
      state: 'verification_failed',
      observed: false,
      kind: 'filesystem',
      message: 'La accion termino sin informar una ruta verificable.',
    };
  }

  try {
    const stat = statSync(target);
    const matchesKind = rule.kind === 'any'
      || (rule.kind === 'file' && stat.isFile())
      || (rule.kind === 'directory' && stat.isDirectory());
    if (!matchesKind) throw new Error('unexpected_target_type');
    return {
      ok: true,
      state: result.state || 'effect_observed',
      observed: true,
      kind: 'filesystem',
      target,
    };
  } catch {
    return {
      ok: false,
      state: 'verification_failed',
      observed: false,
      kind: 'filesystem',
      target,
      message: `La accion fue enviada, pero no pude comprobar el resultado en ${target}.`,
    };
  }
}

function dispatchedToBrowser(result, platform) {
  const dispatched = result?.ok !== false && result?.opened === true;
  return {
    ok: dispatched,
    state: dispatched ? 'dispatch_confirmed' : 'verification_failed',
    observed: dispatched,
    kind: 'external_dispatch',
    target: result?.opened_url_or_uri || result?.target || '',
    message: dispatched
      ? `Windows acepto enviar la busqueda de ${platform} al navegador predeterminado; Aester no puede confirmar la pestana.`
      : `No pude confirmar que Windows enviara la busqueda de ${platform} al navegador.`,
  };
}

export async function verifyActionOutcome(action = '', result = {}, options = {}) {
  if (result?.ok === false) {
    return {
      ok: false,
      state: result.state || 'error',
      observed: false,
      kind: 'handler_failure',
      message: result.message,
    };
  }

  if (result?.state === 'dry_run') {
    return {
      ok: true,
      state: 'dry_run',
      observed: false,
      kind: 'dry_run',
      message: result.message,
    };
  }

  if (FILE_ACTIONS.has(action)) {
    return verifyFilesystemOutcome(action, result);
  }

  if (action === 'spotify.status' || action === 'youtube.status') {
    const observed = result?.observed === true;
    return {
      ok: observed,
      state: observed ? 'observed' : 'verification_failed',
      observed,
      kind: 'provider_status',
      message: result?.message,
    };
  }

  if (SPOTIFY_ACTIONS.has(action)) {
    const target = String(result.opened_url_or_uri || result.target || '');
    if (result.fallback_used || /^https?:/i.test(target)) {
      return dispatchedToBrowser(result, 'Spotify');
    }

    const observed = await observeProcess('Spotify', options);
    return {
      ok: observed,
      state: observed ? 'effect_observed' : 'verification_failed',
      observed,
      kind: 'process',
      process: 'Spotify.exe',
      target,
      message: observed
        ? 'Spotify esta en ejecucion y Windows acepto la busqueda; no afirmo que la vista haya cambiado sin observarla.'
        : 'Windows acepto la solicitud, pero no pude comprobar que Spotify quedara abierto.',
    };
  }

  if (YOUTUBE_ACTIONS.has(action)) {
    return dispatchedToBrowser(result, 'YouTube');
  }

  if (action === 'open_chrome' || CHROME_DISPATCH_ACTIONS.has(action)) {
    const observed = await observeProcess('chrome', options);
    const dispatched = result?.opened === true && observed;
    const label = result?.label || 'el destino solicitado';
    return {
      ok: dispatched,
      state: action === 'open_chrome' && dispatched ? 'effect_observed' : dispatched ? 'dispatch_confirmed' : 'verification_failed',
      observed: dispatched,
      kind: action === 'open_chrome' ? 'process' : 'external_dispatch',
      process: 'chrome.exe',
      target: result?.target || '',
      message: dispatched
        ? action === 'open_chrome'
          ? 'Google Chrome esta en ejecucion.'
          : `Chrome esta en ejecucion y acepto abrir ${label}; Aester no puede confirmar la pestana.`
        : `No pude comprobar que Chrome atendiera la solicitud para ${label}.`,
    };
  }

  if (action === 'adjust_volume') {
    const dispatched = result?.dispatched === true;
    return {
      ok: dispatched,
      state: dispatched ? 'dispatch_confirmed' : 'verification_failed',
      observed: dispatched,
      kind: 'media_key_dispatch',
      direction: result?.direction || '',
      steps: result?.steps || 0,
      message: dispatched
        ? 'Windows acepto la tecla multimedia; Aester no puede leer el nivel final de volumen.'
        : 'No pude confirmar que Windows aceptara el control de volumen.',
    };
  }

  if (action === 'get_local_time' || action === 'get_n8n_status') {
    return {
      ok: result?.observed === true,
      state: result?.observed === true ? 'observed' : 'verification_failed',
      observed: result?.observed === true,
      kind: 'data_observed',
      message: result?.message,
    };
  }

  if (action === 'open_word_document') {
    const dispatched = result?.opened === true && result?.ok !== false;
    return {
      ok: dispatched,
      state: dispatched ? 'dispatch_confirmed' : 'verification_failed',
      observed: dispatched,
      kind: 'external_dispatch',
      target: result?.path || result?.target || '',
      message: dispatched
        ? 'Windows acepto abrir el documento; Aester no puede confirmar la ventana.'
        : 'No pude confirmar que Windows aceptara abrir el documento.',
    };
  }

  return {
    ok: true,
    state: result.state || 'success',
    observed: null,
    kind: 'not_required',
  };
}
