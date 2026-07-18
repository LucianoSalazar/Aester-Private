import { mkdir } from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(path.join(__dirname, '..', '..', '..'));
const HOME = os.homedir();

function compactPath(target = '') {
  return path.resolve(String(target || '')).toLowerCase();
}

function oneDriveDesktopOutput() {
  return path.join(HOME, 'OneDrive', 'Desktop', 'Aester-Output');
}

export const SAFE_ACTION_DIRECTORIES = Object.freeze({
  documents: path.join(HOME, 'Documents', 'Aester'),
  desktop_output: path.join(HOME, 'Desktop', 'Aester-Output'),
  onedrive_desktop_output: oneDriveDesktopOutput(),
  downloads: path.join(HOME, 'Downloads'),
});

const DANGEROUS_ROOTS = [
  process.env.WINDIR || 'C:\\Windows',
  path.join(process.env.WINDIR || 'C:\\Windows', 'System32'),
  process.env.ProgramFiles || 'C:\\Program Files',
  process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  path.join(HOME, 'AppData'),
  ROOT,
].filter(Boolean).map(compactPath);

function expandWindowsEnv(input = '') {
  return String(input || '').replace(/%([^%]+)%/g, (_, name) => process.env[name] || '');
}

function stripQuotes(input = '') {
  return String(input || '').trim().replace(/^["']|["']$/g, '');
}

function isInside(target, base) {
  const relative = path.relative(path.resolve(base), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function rejectPathTraversal(input = '') {
  const value = String(input || '');
  if (/(^|[\\/])\.\.([\\/]|$)/.test(value) || value.includes('\0')) {
    const error = new Error('Ruta bloqueada por seguridad.');
    error.code = 'PATH_TRAVERSAL';
    throw error;
  }
}

export function sanitizeFileName(name = 'aester') {
  const clean = String(name || 'aester')
    .normalize('NFKC')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 96);
  return clean || `aester_${Date.now()}`;
}

export function safeDirectoryList() {
  return Object.entries(SAFE_ACTION_DIRECTORIES).map(([key, value]) => ({
    key,
    path: path.resolve(value),
  }));
}

export function defaultSafeBase(key = 'documents') {
  return path.resolve(SAFE_ACTION_DIRECTORIES[key] || SAFE_ACTION_DIRECTORIES.documents);
}

export function isPathAllowed(target = '') {
  if (!target) return false;
  const resolved = path.resolve(expandWindowsEnv(stripQuotes(target)));
  const lowered = compactPath(resolved);
  if (DANGEROUS_ROOTS.some((root) => lowered === root || lowered.startsWith(`${root}${path.sep}`))) {
    return false;
  }
  return Object.values(SAFE_ACTION_DIRECTORIES).some((base) => isInside(resolved, base));
}

export function resolveSafePath(input = '', options = {}) {
  const base = defaultSafeBase(options.base || options.baseKey || 'documents');
  const cleaned = expandWindowsEnv(stripQuotes(input));
  const raw = cleaned || base;
  rejectPathTraversal(raw);
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(base, raw);
  if (!isPathAllowed(resolved)) {
    const error = new Error('Ruta fuera de las carpetas seguras de Aester.');
    error.code = 'PATH_NOT_ALLOWED';
    error.path = resolved;
    throw error;
  }
  return resolved;
}

export async function ensureAllowedDirectory(input = '', options = {}) {
  const target = resolveSafePath(input, options);
  await mkdir(target, { recursive: true });
  return target;
}

export function safePathError(err) {
  if (err?.code === 'PATH_TRAVERSAL') return 'Ruta bloqueada por seguridad.';
  if (err?.code === 'PATH_NOT_ALLOWED') return 'Solo puedo usar carpetas seguras de Aester.';
  return err?.message || 'Ruta no autorizada.';
}
