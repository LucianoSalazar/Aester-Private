import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DEFAULT_PYTHON = process.platform === 'win32'
  ? path.join(ROOT, '.venv-memory', 'Scripts', 'python.exe')
  : path.join(ROOT, '.venv-memory', 'bin', 'python');
const BRIDGE = path.join(ROOT, 'server', 'aester', 'memory', 'chroma_bridge.py');

function runBridge(command, payload = {}, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const child = spawn(process.env.AESTER_MEMORY_PYTHON || DEFAULT_PYTHON, [BRIDGE, '--command', command], {
      cwd: ROOT,
      env: { ...process.env, ANONYMIZED_TELEMETRY: 'False' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, error: error.message, command, items: [] });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const line = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
      try {
        resolve({ ...JSON.parse(line || '{}'), exit_code: code, stderr: stderr.trim() || undefined });
      } catch {
        resolve({ ok: false, error: `invalid_chroma_bridge_output: ${line || stderr || 'empty output'}`, command, items: [] });
      }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

export function initializeEpisodicMemory() {
  return runBridge('init');
}

export function migrateEpisodicMemory(options = {}) {
  return runBridge('migrate', options, 60000);
}

export function rebuildEpisodicMemory(options = {}) {
  return runBridge('rebuild', options, 60000);
}

export async function searchEpisodicMemory(query, options = {}) {
  const result = await runBridge('query', {
    query,
    limit: options.limit || 5,
    include_inactive: Boolean(options.includeInactive),
  });
  return result.ok ? result.items || [] : [];
}

export function getEpisodicMemoryStatus() {
  return runBridge('status');
}
