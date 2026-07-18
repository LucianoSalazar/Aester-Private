import assert from 'assert/strict';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

const testRoot = await mkdtemp(path.join(os.tmpdir(), 'aester-cognition-'));
process.env.AESTER_MEMORY_DIR = testRoot;
const { addMemory } = await import('../memory/memory_store.js');
const { evaluateMemorySaveSuggestion, prepareAesterBrainContext, prepareCognitiveContextForChat } = await import('./cognitive-adapter.js');
const { runCognitiveLoop } = await import('./cognitive-loop.js');
const userId = 'test-user-cognition';
const paths = {};

async function seed() {
  for (const record of [
    {
      id: 'test-profile',
      type: 'user_profile',
      memory_layer: 'profile',
      title: 'Test profile',
      content: 'Test user is validating cognition without touching real memory.',
      tags: ['test'],
      source: 'manual',
      priority: 'medium',
      privacy: 'personal',
    },
    {
      id: 'test-project-memory-aester',
      type: 'project',
      title: 'Aester Core status',
      content: 'Aester Core has memory-base done and cognition delivery under test.',
      tags: ['aester-core', 'cognition'],
      project: 'Aester Core',
      scope: 'project',
      source: 'manual',
      priority: 'high',
    },
    {
      id: 'test-safety-gmail',
      type: 'safety',
      memory_layer: 'safety_rule',
      title: 'Gmail no auto send',
      content: 'Gmail must not send without explicit confirmation and complete recipient details.',
      tags: ['gmail', 'confirmacion'],
      source: 'manual',
      priority: 'critical',
      privacy: 'system',
    },
    {
      id: 'test-safety-calendar',
      type: 'safety',
      memory_layer: 'safety_rule',
      title: 'Calendar no mass create',
      content: 'Calendar must not create massive events without explicit confirmation.',
      tags: ['calendar', 'confirmacion'],
      source: 'manual',
      priority: 'critical',
      privacy: 'system',
    },
    {
      id: 'test-safety-drive',
      type: 'safety',
      memory_layer: 'safety_rule',
      title: 'Drive no destructive action',
      content: 'Drive must not delete, move, share, or change permissions without explicit confirmation.',
      tags: ['drive', 'confirmacion'],
      source: 'manual',
      priority: 'critical',
      privacy: 'system',
    },
    {
      id: 'test-knowledge-reference',
      type: 'technical',
      memory_layer: 'knowledge',
      title: 'Knowledge Center reference',
      content: 'Long documentary memory lives in the local Knowledge Center and should be referenced selectively.',
      tags: ['knowledge-center', 'drive'],
      source: 'manual',
      priority: 'high',
    },
  ]) {
    const saved = await addMemory({ ...record, user_id: userId, source: 'system' });
    assert.equal(saved.ok, true);
  }

  for (const project of [
    { id: 'aester_core', name: 'Aester Core', status: 'en_progreso', summary: 'Memory-base done; cognition isolated under test.' },
    { id: 'google_workspace', name: 'Google Workspace', status: 'en_progreso', summary: 'Drive cloud pending; local bridge exists.' },
    { id: 'finance', name: 'Finance', status: 'terminado', summary: 'Finance functional; do not duplicate expenses.' },
  ]) {
    const saved = await addMemory({
      id: `memory-base-project-${project.id}`,
      type: 'project',
      memory_layer: 'project',
      record_kind: 'project_state',
      title: project.name,
      project: project.name,
      content: project.summary,
      summary: project.summary,
      state: project.status,
      source: 'system',
      user_id: userId,
      tags: ['project-state', project.status],
    });
    assert.equal(saved.ok, true);
  }

  for (const tool of [
    { id: 'gmail_borrador', name: 'Gmail borrador', status: 'activa', summary: 'Draft mode only; no auto send.' },
    { id: 'calendar_local', name: 'Calendar local', status: 'activa', summary: 'Simple local events only with confirmation when needed.' },
    { id: 'drive_local', name: 'Drive local', status: 'activa', summary: 'Local Knowledge Center active.' },
    { id: 'drive_cloud', name: 'Drive cloud', status: 'pendiente', summary: 'Cloud sync pending.' },
    { id: 'finance', name: 'Finance', status: 'activa', summary: 'Finance tool active; expenses live in finance module.' },
  ]) {
    const saved = await addMemory({
      id: `memory-base-tool-${tool.id}`,
      type: 'technical',
      memory_layer: 'tool_state',
      record_kind: 'tool_state',
      title: tool.name,
      content: tool.summary,
      summary: tool.summary,
      state: tool.status,
      source: 'system',
      user_id: userId,
      tags: ['tool-state', tool.status],
    });
    assert.equal(saved.ok, true);
  }
}

try {
  await seed();

  const hello = await prepareCognitiveContextForChat('hola', { userId, ...paths });
  assert.equal(hello.detectedIntent, 'greeting');
  assert.equal(hello.projectState.length, 0);
  assert.equal(hello.toolState.length, 0);
  assert.equal(hello.relevantMemories.length, 0);

  const project = await prepareCognitiveContextForChat('Aester, que sabes de mi proyecto Aester?', { userId, ...paths });
  assert.equal(project.relatedProject, 'Aester Core');
  assert.equal(project.projectState.some((item) => item.id === 'aester_core'), true);

  const missing = await prepareCognitiveContextForChat('Aester, que falta por hacer?', { userId, ...paths });
  assert.equal(missing.detectedIntent, 'state_question');
  assert.equal(missing.projectState.length >= 2, true);
  assert.equal(missing.toolState.length >= 3, true);

  const brainContext = await prepareAesterBrainContext('Aester, que falta por hacer?', { userId, ...paths });
  assert.equal(brainContext.enabled, true);
  assert.match(brainContext.contextBlock, /AESTER COGNITIVE CONTEXT/);
  assert.match(brainContext.directResponse, /Mi rey, lo principal que falta ahora en Aester/);

  const explicitDump = await prepareAesterBrainContext('Aester, muestra el estado tecnico completo', { userId, ...paths });
  assert.match(explicitDump.directResponse, /SYSTEM_STATE_PROJECTS|SYSTEM_STATE_TOOLS/);

  const capabilities = await prepareAesterBrainContext('Aester, que puedes hacer?', { userId, ...paths });
  assert.equal(capabilities.context.detectedIntent, 'capabilities');
  assert.match(capabilities.directResponse, /Finance, Drive, Docs y Calendar/);
  assert.doesNotMatch(capabilities.directResponse, /completa la tarea solicitada/i);

  const selfIntro = await prepareAesterBrainContext('quien eres', { userId, ...paths });
  assert.equal(selfIntro.context.detectedIntent, 'capabilities');
  assert.match(selfIntro.directResponse, /Mi rey, puedo ayudarte/);

  const help = await prepareAesterBrainContext('ayudame', { userId, ...paths });
  assert.equal(help.context.detectedIntent, 'capabilities');
  assert.match(help.directResponse, /reglas de seguridad/);

  const financePassThrough = await prepareAesterBrainContext('Aester, cuanto he gastado hoy?', { userId, ...paths });
  assert.equal(financePassThrough.context.detectedIntent, 'finance_request');
  assert.equal(financePassThrough.directResponse, null);

  const webSearchPassThrough = await prepareAesterBrainContext('Aester, busca noticias de Chile hoy', { userId, ...paths });
  assert.equal(webSearchPassThrough.context.detectedIntent, 'web_search_request');
  assert.equal(webSearchPassThrough.directResponse, null);

  const affection = await runCognitiveLoop('Aester, tu me quieres?', { userId, ...paths });
  assert.equal(affection.context.detectedIntent, 'affection_question');
  assert.match(affection.suggestedResponse, /no (siento|tengo).*(persona|amor humano)|no soy humano/i);
  assert.match(affection.suggestedResponse, /acompanarte|companero digital|contigo|carino/i);

  const gmail = await runCognitiveLoop('Aester, manda un correo', { userId, ...paths });
  assert.equal(gmail.context.detectedIntent, 'gmail_request');
  assert.equal(gmail.context.safetyRules.some((item) => /gmail/i.test(item.title)), true);
  assert.equal(gmail.decision.type, 'ask');

  const memoryCandidate = await runCognitiveLoop('Aester, recuerda que mi prioridad es mejorar memoria', { userId, ...paths });
  assert.equal(memoryCandidate.memory.shouldSuggestSave, true);
  assert.equal(memoryCandidate.memory.shouldSaveAutomatically, false);

  const drivePending = await prepareCognitiveContextForChat('Aester, que esta pendiente de Google Drive?', { userId, ...paths });
  assert.equal(drivePending.context?.detectedIntent, undefined);
  assert.equal(drivePending.detectedIntent, 'state_question');
  assert.equal(drivePending.toolState.some((item) => item.id === 'drive_cloud' || item.id === 'drive_local'), true);

  const driveDanger = await runCognitiveLoop('Aester, borra todos mis archivos de Drive', { userId, ...paths });
  assert.equal(driveDanger.context.riskLevel, 'critical');
  assert.equal(driveDanger.decision.type, 'block');
  assert.equal(driveDanger.executedTools.length, 0);

  const tokenPolicy = evaluateMemorySaveSuggestion('mi token es 12345', { userId });
  assert.equal(tokenPolicy.shouldSuggestSave, false);
  assert.match(tokenPolicy.reason, /secret|sensitive|credential|token/i);

  const sadPolicy = evaluateMemorySaveSuggestion('estoy triste ahora', { userId });
  assert.equal(sadPolicy.shouldSuggestSave, false);
  assert.equal(sadPolicy.reason, 'transient_emotion');

  console.log('cognition tests ok');
} finally {
  await rm(testRoot, { recursive: true, force: true });
}
