import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';

const memoryDir = await mkdtemp(path.join(os.tmpdir(), 'aester-cognitive-memory-'));
process.env.AESTER_MEMORY_DIR = memoryDir;

const { classifyCognitiveRoute } = await import('../cognition/cognitive_router.js');
const { deterministicConversationResponse } = await import('../cognition/deterministic_reasoning.js');
const { handleStructuredMemoryTurn } = await import('../memory/memory_writer.js');

after(async () => {
  await rm(memoryDir, { recursive: true, force: true });
});

test('central router keeps conversation, memory, web and journalism isolated', () => {
  assert.equal(classifyCognitiveRoute('Tengo poco tiempo para ordenar mis ideas, ¿qué debería hacer?').category, 'conversation');
  assert.equal(classifyCognitiveRoute('¿Qué recuerdas de Proyecto Aurora?').category, 'memory');
  assert.equal(classifyCognitiveRoute('Busca en internet las noticias actuales sobre energía solar.').category, 'web');
  assert.equal(classifyCognitiveRoute('¿Mi reportaje tendrá una buena nota?').category, 'conversation');
  assert.equal(classifyCognitiveRoute('Hazme una pauta periodística para Proyecto Aurora.').category, 'journalism');
  assert.equal(classifyCognitiveRoute('Explícame qué hacen Presence, n8n y Orion.').category, 'conversation');
  assert.equal(classifyCognitiveRoute('Orion, ejecuta un diagnóstico del backend.').category, 'system');
});

test('deterministic reasoning generalizes scheduling, contradictions and dependency plans', () => {
  const scheduleMessage = 'Ana sólo puede el lunes, Bruno sólo el martes y Carla ambos días. Puedo hacer dos entrevistas por día. Organízalas.';
  const schedule = deterministicConversationResponse(scheduleMessage, classifyCognitiveRoute(scheduleMessage));
  assert.match(schedule, /Ana/);
  assert.match(schedule, /Bruno/);
  assert.match(schedule, /Carla/);

  const contradictionMessage = 'Necesito al menos 1.200 palabras y como máximo 800.';
  const contradiction = deterministicConversationResponse(contradictionMessage, classifyCognitiveRoute(contradictionMessage));
  assert.match(contradiction, /incompatibles/i);

  const planMessage = 'Ordena por dependencias: definir alcance, diseñar, implementar, probar y desplegar.';
  const plan = deterministicConversationResponse(planMessage, classifyCognitiveRoute(planMessage));
  assert.ok(plan.indexOf('Definir alcance') < plan.indexOf('Implementar'));
  assert.ok(plan.indexOf('Implementar') < plan.indexOf('Probar'));
  assert.ok(plan.indexOf('Probar') < plan.indexOf('Desplegar'));
});

test('deterministic reasoning admits insufficient evidence and corrects stable facts', () => {
  const grade = '¿Mi ensayo tendrá una buena nota?';
  assert.match(deterministicConversationResponse(grade, classifyCognitiveRoute(grade)), /criterios de evaluación|rúbrica/i);
  const fact = 'Lima es la capital de Chile. Confírmalo.';
  const correction = deterministicConversationResponse(fact, classifyCognitiveRoute(fact));
  assert.match(correction, /capital de Chile es Santiago/i);
});

test('conversation-scoped memory updates attributes without persisting the session', async () => {
  const options = { sessionId: 'session-temporary', userId: 'cognitive-test', turnId: 'turn-temp' };
  const saved = await handleStructuredMemoryTurn(
    'Recuerda durante esta conversación que mi proyecto se llama Proyecto Aurora, su fuente principal es Elena y vence el viernes a las 18:00.',
    { ...options, operation: 'write' },
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.scope, 'conversation');

  const updated = await handleStructuredMemoryTurn(
    'Actualiza Proyecto Aurora: la fuente principal ahora es Marta y la fecha límite cambió al lunes a las 10:00.',
    { ...options, operation: 'update' },
  );
  assert.equal(updated.ok, true);

  const recalled = await handleStructuredMemoryTurn(
    '¿Cuál es la fuente principal y cuándo vence Proyecto Aurora?',
    { ...options, operation: 'read' },
  );
  assert.match(recalled.text, /Marta/);
  assert.match(recalled.text, /lunes a las 10:00/i);
  assert.doesNotMatch(recalled.text, /Elena/);

  const unknown = await handleStructuredMemoryTurn(
    '¿Qué medio elegí para publicar Proyecto Aurora?',
    { ...options, operation: 'read' },
  );
  assert.match(unknown.text, /No me has indicado todavía/i);
});

test('persistent memory verifies writes and transverse forgetting', async () => {
  const writeOptions = { sessionId: 'session-persist-a', userId: 'cognitive-test', turnId: 'turn-persist' };
  const saved = await handleStructuredMemoryTurn(
    'Guarda de forma persistente que mi proyecto Proyecto Boreal tiene como fuente principal a Luis y vence el martes a las 09:00.',
    { ...writeOptions, operation: 'write' },
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.scope, 'persistent');

  const recalled = await handleStructuredMemoryTurn(
    '¿Qué recuerdas de Proyecto Boreal?',
    { ...writeOptions, sessionId: 'session-persist-b', operation: 'read' },
  );
  assert.match(recalled.text, /Luis/);
  assert.match(recalled.text, /martes a las 09:00/i);

  const forgotten = await handleStructuredMemoryTurn(
    'Olvida toda la información de prueba sobre Proyecto Boreal.',
    { ...writeOptions, sessionId: 'session-persist-b', operation: 'forget' },
  );
  assert.equal(forgotten.ok, true);
  assert.equal(forgotten.remaining_matches, 0);

  const absent = await handleStructuredMemoryTurn(
    '¿Qué recuerdas de Proyecto Boreal?',
    { ...writeOptions, sessionId: 'session-persist-c', operation: 'read' },
  );
  assert.match(absent.text, /No tengo recuerdos guardados sobre Proyecto Boreal/i);
});
