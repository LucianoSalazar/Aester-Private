import { listEvents } from './calendar-service.js';
import { logModuleEvent } from './module-logger.js';

function eventTime(event) {
  const value = new Date(`${event.date}T${event.time || '00:00'}:00`);
  return Number.isNaN(value.getTime()) ? null : value;
}

export async function listDueReminders(nowValue = new Date()) {
  const now = new Date(nowValue);
  const { events } = await listEvents();
  const due = events.filter((event) => {
    const startsAt = eventTime(event);
    if (!startsAt) return false;
    const reminderAt = new Date(startsAt.getTime() - Math.max(0, Number(event.reminderMinutes || 0)) * 60000);
    return reminderAt <= now && startsAt >= new Date(now.getTime() - 60000);
  });
  if (due.length) await logModuleEvent('calendar.reminders_due', { ids: due.map((event) => event.id) });
  return { ok: true, state: 'ready', reminders: due };
}
