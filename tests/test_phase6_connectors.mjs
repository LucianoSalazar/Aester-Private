import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const temp = await mkdtemp(path.join(os.tmpdir(), 'aester-phase6-'));
process.env.AESTER_EXECUTIVE_DB = path.join(temp, 'executive.sqlite');
process.env.AESTER_PHASE6_TASKS_FILE = path.join(temp, 'tasks.json');
process.env.AESTER_PHASE6_TRANSCRIBE_PYTHON = 'C:\\Python311\\python.exe';

const { routePhase6Command } = await import('../server/aester/connectors/phase6_journalism.js');
const { executePlan } = await import('../server/aester/executive/executor.js');
const { listTools } = await import('../server/aester/actions/tool_registry.js');
const { closeExecutiveDatabase } = await import('../server/aester/memory/executive_store.js');

async function runNatural(message, input = {}, autonomyLevel = 1) {
  const routed = routePhase6Command(message, input);
  assert.ok(routed, `No route for: ${message}`);
  const execution = await executePlan({
    objective: message,
    steps: [{ id: 'result', tool: routed.action, description: message, arguments: routed.arguments, depends_on: [] }],
  }, { task_id: `phase6-test-${Date.now()}-${Math.random()}`, autonomy_level: autonomyLevel, retry_backoff_ms: 1 });
  assert.equal(execution.ok, true, JSON.stringify(execution));
  return { routed, output: execution.results.result };
}

const emptyTasks = await runNatural('Aester, ¿qué pendientes tengo?');
assert.equal(emptyTasks.routed.action, 'journalism.tasks.list');
assert.equal(emptyTasks.output.count, 0);

const createdTask = await runNatural('Aester, agrega pendiente: preparar pauta TDI', { priority: 'high' }, 3);
assert.equal(createdTask.routed.action, 'journalism.tasks.add');
assert.match(createdTask.output.task.title, /preparar pauta TDI/i);
assert.equal(createdTask.output.cloud_sync, 'pending_google_tasks_oauth');
const listedTasks = await runNatural('Aester, ¿qué pendientes tengo?');
assert.equal(listedTasks.output.count, 1);

const rss = await runNatural('Aester, monitorea noticias por RSS', {
  keywords: ['universidad', 'TDI'],
  items: [
    { title: 'Universidad anuncia calendario académico', link: 'https://fixture.invalid/1' },
    { title: 'Resultado deportivo', link: 'https://fixture.invalid/2' },
  ],
});
assert.equal(rss.routed.action, 'journalism.rss.filter');
assert.equal(rss.output.alert_count, 1);
assert.equal(rss.output.telegram_delivery, 'workflow_managed_not_sent_by_read_tool');

const page = await runNatural('Aester, revisa cambios en esta página web', {
  url: 'https://fixture.invalid/gobierno',
  previous_content: '<html><body>Versión 1</body></html>',
  current_content: '<html><body>Versión 2</body></html>',
});
assert.equal(page.routed.action, 'journalism.page_change.check');
assert.equal(page.output.changed, true);
assert.equal(page.output.content_persisted, false);

const archive = await runNatural('Aester, guarda esta ficha periodística');
assert.equal(archive.routed.action, 'journalism.archive.preference_required');
assert.equal(archive.output.status, 'pending_user_choice');
assert.equal(archive.output.data_written, false);

const audioDir = path.join(ROOT, 'tmp', 'hotword_training', 'kokoro_dataset', 'positive_test');
const audioName = (await readdir(audioDir)).find((name) => name.endsWith('.wav'));
assert.ok(audioName, 'Phase 5 local speech fixture missing');
const transcription = await runNatural('Aester, transcribime este audio', { audio_path: path.join(audioDir, audioName) });
assert.equal(transcription.routed.action, 'journalism.transcribe_interview');
assert.equal(transcription.output.ok, true);
assert.ok(transcription.output.transcript.length > 0);
assert.equal(transcription.output.audio_modified, false);

const workflows = [
  ['google_tasks_pending_tracker.json', 'n8n-nodes-base.googleTasks'],
  ['rss_keyword_telegram_alerts.json', 'n8n-nodes-base.rssFeedRead'],
  ['page_change_telegram_alerts.json', 'n8n-nodes-base.httpRequest'],
];
const workflowResults = [];
for (const [file, requiredType] of workflows) {
  const workflow = JSON.parse(await (await import('node:fs/promises')).readFile(path.join(ROOT, 'integrations', 'n8n_phase6', file), 'utf8'));
  assert.equal(workflow.active, false);
  assert.ok(workflow.nodes.some((node) => node.type === requiredType));
  assert.ok(workflow.nodes.every((node) => !/openai|anthropic|tavily/i.test(node.type)));
  workflowResults.push({ file, nodes: workflow.nodes.length, active: workflow.active, requiredType });
}

const phase6Registry = listTools().filter((tool) => tool.action.startsWith('journalism.'));
assert.equal(phase6Registry.length, 6);
assert.deepEqual(Object.fromEntries(phase6Registry.map((tool) => [tool.action, tool.risk_level])), {
  'journalism.tasks.list': 'reading',
  'journalism.tasks.add': 'writing',
  'journalism.rss.filter': 'reading',
  'journalism.transcribe_interview': 'reading',
  'journalism.archive.preference_required': 'reading',
  'journalism.page_change.check': 'reading',
});

console.log(JSON.stringify({
  ok: true,
  natural_commands: {
    tasks_list: emptyTasks.output.count,
    tasks_add: createdTask.output.task.title,
    rss_alerts: rss.output.alert_count,
    page_changed: page.output.changed,
    archive_status: archive.output.status,
    transcript: transcription.output.transcript,
    transcription_ms: transcription.output.elapsed_ms,
  },
  workflows: workflowResults,
  registry: phase6Registry.map(({ action, risk_level, autonomy_level, enabled }) => ({ action, risk_level, autonomy_level, enabled })),
}, null, 2));

closeExecutiveDatabase();
await rm(temp, { recursive: true, force: true });
