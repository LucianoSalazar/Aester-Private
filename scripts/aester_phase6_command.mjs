import process from 'node:process';

const args = process.argv.slice(2);
const message = args.find((item) => !item.startsWith('--')) || '';
const audioIndex = args.indexOf('--audio');
const inputIndex = args.indexOf('--input-json');
const input = inputIndex >= 0 ? JSON.parse(args[inputIndex + 1] || '{}') : {};
if (audioIndex >= 0) input.audio_path = args[audioIndex + 1] || '';

const { routePhase6Command } = await import('../server/aester/connectors/phase6_journalism.js');
const { executePlan } = await import('../server/aester/executive/executor.js');
const routed = routePhase6Command(message, input);
if (!routed) {
  console.log(JSON.stringify({ ok: false, error: 'phase6_command_not_recognized', message }, null, 2));
  process.exitCode = 2;
} else {
  const execution = await executePlan({
    objective: message,
    steps: [{ id: 'phase6', tool: routed.action, description: message, arguments: routed.arguments, depends_on: [] }],
  }, {
    task_id: `phase6-cli-${Date.now()}`,
    autonomy_level: routed.action === 'journalism.tasks.add' ? 3 : 1,
  });
  console.log(JSON.stringify({ routed, execution }, null, 2));
  process.exitCode = execution.ok ? 0 : 1;
}
