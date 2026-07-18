import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..', '..');

export const SAFE_WRITE_DIRS = [
  path.join(ROOT, 'data', 'aester'),
  path.join(ROOT, 'data', 'aester', 'notes'),
  path.join(ROOT, 'data', 'aester', 'media', 'inbound'),
  path.join(ROOT, 'data', 'aester', 'exports'),
  path.join(ROOT, 'data', 'aester', 'logs'),
  path.join(ROOT, 'data', 'aester', 'documents'),
  path.join(ROOT, 'data', 'aester', 'memory'),
].map((item) => path.resolve(item));

const DANGEROUS_ROOTS = [
  process.env.WINDIR || 'C:\\Windows',
  process.env.PROGRAMFILES || 'C:\\Program Files',
  process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
  process.env.PROGRAMDATA || 'C:\\ProgramData',
  path.join(os.homedir(), 'AppData'),
  path.parse(os.homedir()).root,
].filter(Boolean).map((item) => path.resolve(item).toLowerCase());

function normalizePath(target = '') {
  const raw = String(target || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return '';
  return path.resolve(raw);
}

function isInside(target, root) {
  const resolved = path.resolve(target).toLowerCase();
  const base = path.resolve(root).toLowerCase();
  return resolved === base || resolved.startsWith(`${base}${path.sep}`);
}

function hasTraversal(target = '') {
  return /(^|[\\/])\.\.([\\/]|$)/.test(String(target || ''));
}

export function isProtectedPath(target = '') {
  const resolved = normalizePath(target);
  if (!resolved) return true;
  const lower = resolved.toLowerCase();
  if (/^[a-z]:\\?$/i.test(resolved)) return true;
  return DANGEROUS_ROOTS.some((root) => lower === root || lower.startsWith(`${root}${path.sep}`));
}

export function isSafeWritePath(target = '') {
  const resolved = normalizePath(target);
  if (!resolved || hasTraversal(target)) return false;
  return SAFE_WRITE_DIRS.some((dir) => isInside(resolved, dir));
}

export function assessPath(target = '', operation = 'read') {
  const resolved = normalizePath(target);
  if (!resolved) return { ok: false, decision: 'deny', reason: 'empty_path', path: '' };
  if (hasTraversal(target)) return { ok: false, decision: 'deny', reason: 'path_traversal', path: resolved };
  if (isProtectedPath(resolved)) return { ok: false, decision: 'deny', reason: 'protected_path', path: resolved };
  if (operation === 'write' && !isSafeWritePath(resolved)) {
    return { ok: false, decision: 'ask_confirmation', reason: 'write_outside_safe_dirs', path: resolved };
  }
  if (operation === 'delete_dir') return { ok: false, decision: 'deny', reason: 'delete_directory_blocked', path: resolved };
  if (operation === 'delete' && !isSafeWritePath(resolved)) {
    return { ok: false, decision: 'ask_confirmation', reason: 'delete_outside_safe_dirs', path: resolved };
  }
  return { ok: true, decision: 'allow', reason: 'path_allowed', path: resolved };
}

export function ensureSafeWritePath(target = '') {
  const assessed = assessPath(target, 'write');
  if (assessed.decision !== 'allow') {
    const error = new Error(`Ruta no autorizada para escritura: ${assessed.reason}`);
    error.security = assessed;
    throw error;
  }
  return assessed.path;
}

export function resolveExistingPath(target = '') {
  const resolved = normalizePath(target);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

export function projectRoot() {
  return ROOT;
}
