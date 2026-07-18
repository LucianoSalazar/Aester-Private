import { spawn, execFile } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';

const CHROME_CANDIDATES = [
  path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
];

const BROWSER_TARGETS = {
  open_chrome: { label: 'Chrome', url: 'about:blank' },
  open_gmail: { label: 'Gmail', url: 'https://mail.google.com/' },
  open_calendar: { label: 'Google Calendar', url: 'https://calendar.google.com/' },
  open_aester_interface: { label: 'la interfaz de Aester', url: 'http://127.0.0.1:8001/' },
};

function boundedSteps(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(1, Math.min(parsed, 5)) : 2;
}

function findChrome() {
  return CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate)) || '';
}

function spawnDetached(command, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(Object.assign(new Error('Tiempo agotado al iniciar la aplicacion.'), { code: 'LAUNCH_TIMEOUT' }));
    }, 3500);
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref();
      resolve();
    });
  });
}

function execFileAsync(command, args = []) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true, timeout: 6000 }, (error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

export async function openDesktopTarget(payload = {}) {
  const action = String(payload.action || '').trim();
  const target = BROWSER_TARGETS[action];
  if (!target) {
    return { ok: false, state: 'invalid_request', message: 'Destino de escritorio no reconocido.' };
  }

  const executable = findChrome();
  if (!executable) {
    return {
      ok: false,
      state: 'app_not_found',
      error_code: 'APP_NOT_FOUND',
      message: 'No encontre Google Chrome instalado en las rutas conocidas.',
    };
  }

  if (payload.dry_run === true) {
    return {
      ok: true,
      state: 'dry_run',
      opened: false,
      target: target.url,
      label: target.label,
      executable,
      message: `Apertura de ${target.label} preparada.`,
    };
  }

  await spawnDetached(executable, [target.url]);
  return {
    ok: true,
    state: 'executed',
    opened: true,
    target: target.url,
    label: target.label,
    executable,
    message: `Chrome acepto abrir ${target.label}.`,
  };
}

export async function adjustSystemVolume(payload = {}) {
  const direction = String(payload.direction || payload.mode || '').toLowerCase();
  const keyCode = direction === 'up' ? 175 : direction === 'down' ? 174 : direction === 'mute' ? 173 : 0;
  if (!keyCode) {
    return { ok: false, state: 'invalid_request', message: 'Indica si quieres subir, bajar o silenciar el volumen.' };
  }
  if (process.platform !== 'win32') {
    return { ok: false, state: 'unsupported', message: 'El control de volumen implementado requiere Windows.' };
  }

  const steps = direction === 'mute' ? 1 : boundedSteps(payload.steps);
  if (payload.dry_run === true) {
    return {
      ok: true,
      state: 'dry_run',
      dispatched: false,
      direction,
      steps,
      message: `Control de volumen ${direction} preparado.`,
    };
  }

  const command = [
    '$shell = New-Object -ComObject WScript.Shell',
    `1..${steps} | ForEach-Object { $shell.SendKeys([char]${keyCode}); Start-Sleep -Milliseconds 80 }`,
  ].join('; ');
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command]);
  return {
    ok: true,
    state: 'executed',
    dispatched: true,
    direction,
    steps,
    message: 'Windows acepto el control multimedia.',
  };
}

export async function getLocalTime() {
  const now = new Date();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
  const time = new Intl.DateTimeFormat('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  return {
    ok: true,
    state: 'observed',
    observed: true,
    time,
    timezone,
    iso: now.toISOString(),
    message: `Son las ${time}, hora ${timezone}.`,
  };
}

export async function getN8nStatus(payload = {}, context = {}) {
  const healthUrl = String(process.env.AESTER_N8N_HEALTH_URL || 'http://127.0.0.1:5678/healthz');
  if (payload.dry_run === true) {
    return {
      ok: true,
      state: 'dry_run',
      observed: false,
      health_url: healthUrl,
      message: 'Consulta de estado de n8n preparada.',
    };
  }

  const request = context.fetch || globalThis.fetch;
  try {
    const response = await request(healthUrl, { signal: AbortSignal.timeout(3000) });
    const available = response.ok;
    return {
      ok: true,
      state: 'observed',
      observed: true,
      available,
      http_status: response.status,
      health_url: healthUrl,
      message: available
        ? `n8n responde correctamente en ${healthUrl}.`
        : `n8n respondio HTTP ${response.status}; no esta saludable.`,
    };
  } catch (error) {
    return {
      ok: true,
      state: 'observed',
      observed: true,
      available: false,
      http_status: 0,
      health_url: healthUrl,
      error_code: error?.name || error?.code || 'N8N_UNREACHABLE',
      message: 'n8n no responde en el endpoint local de salud.',
    };
  }
}
