import assert from 'node:assert/strict';
import { purgeMemory } from '../server/aester/memory/memory_store.js';

const baseUrl = process.env.AESTER_BASE_URL || 'http://127.0.0.1:9999';
const mode = process.argv[2] || '';
const context = {
  user_id: 'phase7-restart-probe',
  session_id: 'phase7-restart-session',
  conversation_id: 'phase7-restart-conversation',
};
const temporaryProject = 'Cuaderno Fugaz';
const persistentProject = 'Registro Permanente';

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(`${baseUrl}${path}`, { ...options, signal: controller.signal });
    const payload = await response.json();
    assert.equal(response.ok, true, JSON.stringify(payload));
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

async function chat(message) {
  return request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, ...context }),
  });
}

const query = new URLSearchParams(context);

if (mode === 'seed') {
  await purgeMemory(persistentProject, 'phase7_probe_preclean', { userId: context.user_id });
  const temporary = await chat(
    `Recuerda durante esta conversación que mi proyecto se llama ${temporaryProject}, su fuente principal es Abril y vence el martes a las 14:00.`,
  );
  const persistent = await chat(
    `Guarda de forma persistente que mi proyecto ${persistentProject} tiene como fuente principal a Bruno y vence el miércoles a las 16:00.`,
  );
  assert.equal(temporary.memory_transaction?.verified, true);
  assert.equal(persistent.memory_transaction?.verified, true);
  const session = await request(`/api/memory/session?${query}`);
  const disk = await request(`/api/memory/list?${query}`);
  assert.ok(session.items.some((item) => item.title === temporaryProject));
  assert.equal(disk.items.some((item) => item.title === temporaryProject), false);
  assert.ok(disk.items.some((item) => item.title === persistentProject));
  console.log(JSON.stringify({ mode, temporary: temporary.text, persistent: persistent.text, session_count: session.count }, null, 2));
} else if (mode === 'verify-after-restart') {
  const temporary = await chat(`¿Qué recuerdas de ${temporaryProject}?`);
  const persistent = await chat(`¿Qué recuerdas de ${persistentProject}?`);
  assert.match(temporary.text, /No tengo recuerdos guardados/i);
  assert.match(persistent.text, /Bruno/);
  assert.match(persistent.text, /mi[eé]rcoles a las 16:00/i);
  console.log(JSON.stringify({ mode, temporary: temporary.text, persistent: persistent.text }, null, 2));
} else if (mode === 'forget') {
  const forgotten = await chat(`Olvida toda la información de prueba sobre ${persistentProject}.`);
  assert.match(forgotten.text, /olvidé toda la información/i);
  console.log(JSON.stringify({ mode, forgotten: forgotten.text }, null, 2));
} else if (mode === 'verify-after-forget') {
  const persistent = await chat(`¿Qué recuerdas de ${persistentProject}?`);
  assert.match(persistent.text, /No tengo recuerdos guardados/i);
  const disk = await request(`/api/memory/list?${query}`);
  assert.equal(disk.items.some((item) => item.title === persistentProject), false);
  console.log(JSON.stringify({ mode, persistent: persistent.text, disk_matches: 0 }, null, 2));
} else {
  throw new Error('Use: seed | verify-after-restart | forget | verify-after-forget');
}
