import path from 'path';
import { mkdir } from 'fs/promises';
import { moduleConfig } from './module-paths.js';
import { id, readJson, writeJson } from './json-store.js';
import { logModuleEvent } from './module-logger.js';

function notesFile() {
  return path.join(moduleConfig().paths.notes, 'notes.json');
}

export async function listNotes(query = '') {
  await mkdir(moduleConfig().paths.notes, { recursive: true });
  const notes = await readJson(notesFile(), []);
  const q = String(query || '').trim().toLowerCase();
  const filtered = q
    ? notes.filter((note) => `${note.title} ${note.content} ${(note.tags || []).join(' ')}`.toLowerCase().includes(q))
    : notes;
  return { ok: true, state: 'ready', notes: filtered.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) };
}

export async function saveNote(payload = {}) {
  await mkdir(moduleConfig().paths.notes, { recursive: true });
  const notes = await readJson(notesFile(), []);
  const now = new Date().toISOString();
  if (payload.id) {
    const index = notes.findIndex((note) => note.id === payload.id);
    if (index < 0) return { ok: false, state: 'not_found', message: 'Nota no encontrada.' };
    notes[index] = { ...notes[index], title: payload.title || 'Sin titulo', content: payload.content || '', updatedAt: now };
    await writeJson(notesFile(), notes);
    await logModuleEvent('notes.update', { id: payload.id });
    return { ok: true, state: 'updated', note: notes[index] };
  }
  const note = { id: id('note'), title: payload.title || 'Nueva nota', content: payload.content || '', tags: payload.tags || [], createdAt: now, updatedAt: now };
  notes.push(note);
  await writeJson(notesFile(), notes);
  await logModuleEvent('notes.create', { id: note.id });
  return { ok: true, state: 'created', note };
}

export async function deleteNote(noteId) {
  const notes = await readJson(notesFile(), []);
  const next = notes.filter((note) => note.id !== noteId);
  if (next.length === notes.length) return { ok: false, state: 'not_found', message: 'Nota no encontrada.' };
  await writeJson(notesFile(), next);
  await logModuleEvent('notes.delete', { id: noteId });
  return { ok: true, state: 'deleted' };
}
