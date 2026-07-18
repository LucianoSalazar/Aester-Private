import path from 'path';
import { mkdir } from 'fs/promises';
import { moduleConfig } from './module-paths.js';
import { id, readJson, writeJson } from './json-store.js';
import { logModuleEvent } from './module-logger.js';

function calendarFile() {
  return path.join(moduleConfig().paths.calendar, 'events.json');
}

export async function listEvents() {
  await mkdir(moduleConfig().paths.calendar, { recursive: true });
  const events = await readJson(calendarFile(), []);
  return { ok: true, state: 'ready', events: events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)) };
}

export async function saveEvent(payload = {}) {
  await mkdir(moduleConfig().paths.calendar, { recursive: true });
  const events = await readJson(calendarFile(), []);
  const now = new Date().toISOString();
  const clean = {
    title: payload.title || 'Evento',
    description: payload.description || '',
    date: payload.date || new Date().toISOString().slice(0, 10),
    time: payload.time || '09:00',
    reminderMinutes: Number(payload.reminderMinutes ?? payload.reminder_minutes ?? 15),
  };
  if (payload.id) {
    const index = events.findIndex((event) => event.id === payload.id);
    if (index < 0) return { ok: false, state: 'not_found', message: 'Evento no encontrado.' };
    events[index] = { ...events[index], ...clean, updatedAt: now };
    await writeJson(calendarFile(), events);
    await logModuleEvent('calendar.update', { id: payload.id });
    return { ok: true, state: 'updated', event: events[index] };
  }
  const event = { id: id('event'), ...clean, createdAt: now, updatedAt: now };
  events.push(event);
  await writeJson(calendarFile(), events);
  await logModuleEvent('calendar.create', { id: event.id });
  return { ok: true, state: 'created', event };
}

export async function deleteEvent(eventId) {
  const events = await readJson(calendarFile(), []);
  const next = events.filter((event) => event.id !== eventId);
  if (next.length === events.length) return { ok: false, state: 'not_found', message: 'Evento no encontrado.' };
  await writeJson(calendarFile(), next);
  await logModuleEvent('calendar.delete', { id: eventId });
  return { ok: true, state: 'deleted' };
}
