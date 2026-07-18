import assert from 'assert/strict';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  getMemoryBaseStatus,
  listBaseMemory,
  saveMemoryRecord,
  searchBaseMemory,
  shouldStoreMemoryFragment,
} from './memory-store.js';
import { listProjectStates, summarizeProjectStates, upsertProjectState } from './project-state-store.js';
import { listToolStates, summarizeToolStates, upsertToolState } from './tool-state-store.js';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'aester-memory-base-'));
const memoryStorePath = path.join(tmp, 'memory_records.json');
const projectStorePath = path.join(tmp, 'project_state.json');
const toolStorePath = path.join(tmp, 'tool_state.json');
const baseOptions = { userId: 'luciano', storePath: memoryStorePath };

try {
  const seeded = await listBaseMemory(baseOptions);
  const types = new Set(seeded.map((item) => item.type));
  for (const type of ['profile', 'preference', 'project', 'episode', 'tool_state', 'safety_rule', 'knowledge']) {
    assert.equal(types.has(type), true, `missing seed layer ${type}`);
  }

  assert.equal(shouldStoreMemoryFragment({ text: 'jaja ok' }).shouldSave, false);
  assert.equal(shouldStoreMemoryFragment({ text: 'mi token secreto es sk-test' }).reason, 'sensitive_secret_never_store');
  assert.equal(shouldStoreMemoryFragment({ text: 'creo que esto podria ser una preferencia' }).reason, 'uncertain_unconfirmed_information');
  assert.equal(shouldStoreMemoryFragment({ text: 'Aester, manda este correo por Gmail ahora' }).reason, 'owned_tool_module_no_duplicate');
  assert.equal(shouldStoreMemoryFragment({ text: 'Recuerda que prefiero explicaciones paso a paso' }).shouldSave, true);

  const savedPreference = await saveMemoryRecord({
    type: 'preference',
    title: 'Programming explanation detail',
    content: 'Recuerda que prefiero explicaciones de programacion paso a paso con ejemplos simples.',
    tags: ['programacion', 'paso-a-paso'],
    source: 'user_explicit',
    priority: 'high',
    privacy: 'personal',
  }, baseOptions);
  assert.equal(savedPreference.ok, true);

  const found = await searchBaseMemory('programacion paso a paso', baseOptions);
  assert.equal(found.some((item) => item.id === savedPreference.item.id), true);

  const blocked = await saveMemoryRecord({
    type: 'preference',
    title: 'Unsafe Gmail preference',
    content: 'Prefiero que Gmail envie correos automaticamente sin confirmacion.',
    tags: ['gmail', 'confirmacion'],
    source: 'user_explicit',
    priority: 'high',
    privacy: 'personal',
  }, baseOptions);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'safety_memory_precedence');

  const safety = await searchBaseMemory('Gmail never sends without explicit confirmation', {
    ...baseOptions,
    includeInactive: true,
  });
  const gmailSafety = safety.find((item) => item.id === 'safety-gmail-no-auto-send');
  assert.equal(gmailSafety.status, 'active');

  const status = await getMemoryBaseStatus(baseOptions);
  assert.equal(status.conflicts, 1);
  assert.equal(status.byType.safety_rule >= 5, true);

  const projects = await listProjectStates({ userId: 'luciano', storePath: projectStorePath });
  assert.equal(projects.length, 8);
  assert.equal(projects.find((item) => item.id === 'finance').status, 'terminado');
  assert.equal(projects.find((item) => item.id === 'desktop_ui').status, 'en_progreso');
  await upsertProjectState({
    id: 'memory_base_delivery',
    name: 'Memory Base Delivery',
    status: 'en_progreso',
    summary: 'Temporary test project state',
    source: 'manual',
    userId: 'luciano',
  }, { userId: 'luciano', storePath: projectStorePath });
  const projectSummary = await summarizeProjectStates({ userId: 'luciano', storePath: projectStorePath });
  assert.equal(projectSummary.en_progreso >= 1, true);

  const tools = await listToolStates({ userId: 'luciano', storePath: toolStorePath });
  assert.equal(tools.length, 9);
  assert.equal(tools.find((item) => item.id === 'drive_cloud').status, 'pendiente');
  assert.equal(tools.find((item) => item.id === 'gmail_borrador').status, 'activa');
  await upsertToolState({
    id: 'test_tool',
    name: 'Test Tool',
    status: 'no_configurada',
    summary: 'Temporary test tool state',
    source: 'manual',
    userId: 'luciano',
  }, { userId: 'luciano', storePath: toolStorePath });
  const toolSummary = await summarizeToolStates({ userId: 'luciano', storePath: toolStorePath });
  assert.equal(toolSummary.activa >= 1, true);

  console.log('memory base tests ok');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
