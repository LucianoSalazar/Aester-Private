import { constants, createWriteStream } from 'fs';
import { access, mkdir, writeFile } from 'fs/promises';
import { execFile, spawn } from 'child_process';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const LOG_DIR = path.join(ROOT, 'data', 'aester', 'logs');
const PROCESS_FILE = path.join(ROOT, 'data', 'aester', 'ollama_process.json');
const LOG_FILE = path.join(LOG_DIR, 'ollama_process.log');

let managedProcess = null;
let managedStream = null;
let lastStatus = {
  managed: false,
  started: false,
  online: false,
  pid: null,
  reason: 'not_checked',
};

function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function normalizeUrl(value) {
  const raw = String(value || 'http://127.0.0.1:11434').trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  return withScheme.replace(/\/+$/, '');
}

function publicConfig() {
  return {
    host: normalizeUrl(process.env.AESTER_OLLAMA_HOST || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'),
    manage: envFlag('AESTER_MANAGE_OLLAMA', true),
    start_on_launch: envFlag('AESTER_START_OLLAMA_ON_LAUNCH', true),
    keep_after_close: envFlag('AESTER_OLLAMA_KEEP_AFTER_CLOSE', true),
  };
}

async function appendLog(event, payload = {}) {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    await writeFile(LOG_FILE, `${JSON.stringify({ ts: new Date().toISOString(), event, ...payload })}\n`, { flag: 'a' });
  } catch {
    // Process logging must never block Aester startup.
  }
}

async function pathExists(file) {
  try {
    await access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findOllamaExecutable() {
  const explicit = process.env.AESTER_OLLAMA_EXE;
  if (explicit && await pathExists(explicit)) return explicit;

  try {
    const command = process.platform === 'win32' ? 'where' : 'which';
    const { stdout } = await execFileAsync(command, ['ollama'], { windowsHide: true, timeout: 3000 });
    const found = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)[0];
    if (found && await pathExists(found)) return found;
  } catch {}

  const candidates = [
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Ollama', 'ollama.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return candidate;
  }
  return '';
}

async function pingOllama(url, timeoutMs = 1800) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  try {
    const res = await fetch(`${url}/api/tags`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForOllama(url, waitMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < waitMs) {
    if (await pingOllama(url, 1200)) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

export async function startManagedOllama({ waitMs = 12000 } = {}) {
  const config = publicConfig();
  if (envFlag('AESTER_RECOVERY_MODE', false)) {
    lastStatus = { managed: config.manage, started: false, online: false, pid: null, reason: 'recovery_mode', config };
    await appendLog('skip_recovery_mode', { host: config.host });
    return lastStatus;
  }
  if (!config.manage || !config.start_on_launch) {
    lastStatus = { managed: config.manage, started: false, online: false, pid: null, reason: 'disabled', config };
    return lastStatus;
  }

  if (await pingOllama(config.host)) {
    lastStatus = { managed: true, started: false, online: true, pid: null, reason: 'already_running', config };
    await appendLog('already_running', { host: config.host });
    return lastStatus;
  }

  const executable = await findOllamaExecutable();
  if (!executable) {
    lastStatus = { managed: true, started: false, online: false, pid: null, reason: 'ollama_executable_not_found', config };
    await appendLog('not_found', { host: config.host });
    return lastStatus;
  }

  await mkdir(LOG_DIR, { recursive: true });
  managedStream = createWriteStream(LOG_FILE, { flags: 'a' });
  await new Promise((resolve, reject) => {
    if (typeof managedStream.fd === 'number') {
      resolve();
      return;
    }
    managedStream.once('open', resolve);
    managedStream.once('error', reject);
  });
  managedProcess = spawn(executable, ['serve'], {
    cwd: ROOT,
    env: process.env,
    stdio: ['ignore', managedStream, managedStream],
    windowsHide: true,
    detached: Boolean(config.keep_after_close),
  });

  managedProcess.on('exit', (code, signal) => {
    appendLog('exit', { pid: managedProcess?.pid || null, code, signal });
  });

  if (config.keep_after_close) {
    managedProcess.unref();
  }

  await writeFile(PROCESS_FILE, `${JSON.stringify({
    pid: managedProcess.pid,
    executable,
    host: config.host,
    keep_after_close: config.keep_after_close,
    started_at: new Date().toISOString(),
  }, null, 2)}\n`, 'utf8').catch(() => {});
  await appendLog('start', { pid: managedProcess.pid, executable, host: config.host, keep_after_close: config.keep_after_close });

  const online = await waitForOllama(config.host, waitMs);
  lastStatus = {
    managed: true,
    started: true,
    online,
    pid: managedProcess.pid,
    reason: online ? 'started' : 'started_but_not_ready',
    config,
    log_file: LOG_FILE,
  };
  return lastStatus;
}

export function getOllamaProcessStatus() {
  return {
    ...lastStatus,
    pid: managedProcess?.pid || lastStatus.pid || null,
    process_running: managedProcess ? managedProcess.exitCode == null : null,
    log_file: LOG_FILE,
    process_file: PROCESS_FILE,
  };
}

export function cleanupManagedOllama() {
  const config = publicConfig();
  if (managedProcess && managedProcess.exitCode == null && !config.keep_after_close) {
    try {
      managedProcess.kill();
    } catch {}
  }
  if (managedStream) {
    try {
      managedStream.end();
    } catch {}
  }
}
