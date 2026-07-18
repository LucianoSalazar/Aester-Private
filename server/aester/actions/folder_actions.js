import { constants } from 'fs';
import { access, readdir, rename, stat } from 'fs/promises';
import path from 'path';
import { defaultSafeBase, ensureAllowedDirectory, resolveSafePath, sanitizeFileName } from './file_guard.js';

async function exists(target) {
  try {
    await access(target, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function baseFromPayload(payload = {}) {
  return payload.base || payload.baseKey || payload.location || 'documents';
}

export async function createFolder(payload = {}) {
  const baseKey = baseFromPayload(payload);
  const base = defaultSafeBase(baseKey);
  const target = payload.path || payload.directory
    ? resolveSafePath(payload.path || payload.directory, { base: baseKey })
    : resolveSafePath(path.join(base, sanitizeFileName(payload.folder_name || payload.name || 'Nueva carpeta Aester')), { base: baseKey });
  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      action: 'create_folder',
      path: target,
      created: false,
      message: 'Carpeta validada en modo simulacion.',
    };
  }
  await ensureAllowedDirectory(target, { base: baseFromPayload(payload) });
  return {
    ok: true,
    success: true,
    state: 'created',
    action: 'create_folder',
    path: target,
    message: 'Carpeta creada en una ubicacion segura.',
  };
}

export async function listFolderPreview(payload = {}) {
  const target = resolveSafePath(payload.path || payload.directory || '', { base: baseFromPayload(payload) });
  const info = await stat(target);
  if (!info.isDirectory()) {
    const error = new Error('La ruta indicada no es una carpeta.');
    error.code = 'NOT_A_DIRECTORY';
    throw error;
  }
  const limit = Math.max(1, Math.min(Number(payload.limit) || 30, 80));
  const entries = await readdir(target, { withFileTypes: true });
  const items = await Promise.all(entries.slice(0, limit).map(async (entry) => {
    const fullPath = path.join(target, entry.name);
    let size = 0;
    try {
      size = (await stat(fullPath)).size;
    } catch {
      size = 0;
    }
    return {
      name: entry.name,
      type: entry.isDirectory() ? 'directory' : 'file',
      size,
    };
  }));
  return {
    ok: true,
    state: 'preview',
    action: 'list_folder_preview',
    path: target,
    count: entries.length,
    items,
    message: 'Vista previa de carpeta lista.',
  };
}

export async function moveItem(payload = {}) {
  const source = resolveSafePath(payload.source || '', { base: baseFromPayload(payload) });
  const destination = resolveSafePath(payload.destination || '', { base: baseFromPayload(payload) });
  const sourceExists = await exists(source);
  const destinationExists = await exists(destination);

  if (payload.dry_run === true) {
    return {
      ok: true,
      success: true,
      state: 'dry_run',
      action: payload.action || 'move_item',
      source,
      destination,
      source_exists: sourceExists,
      destination_exists: destinationExists,
      message: 'Movimiento validado en modo simulacion.',
    };
  }

  if (!sourceExists) {
    const error = new Error('El origen no existe.');
    error.code = 'SOURCE_NOT_FOUND';
    throw error;
  }
  if (destinationExists) {
    const error = new Error('El destino ya existe.');
    error.code = 'DESTINATION_EXISTS';
    throw error;
  }
  await ensureAllowedDirectory(path.dirname(destination), { base: baseFromPayload(payload) });
  await rename(source, destination);
  return {
    ok: true,
    success: true,
    state: 'moved',
    action: payload.action || 'move_item',
    source,
    destination,
    message: 'Movimiento completado dentro de carpetas seguras.',
  };
}
