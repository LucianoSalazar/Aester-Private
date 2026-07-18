import assert from 'node:assert/strict';
import { once } from 'events';
import { readFile } from 'fs/promises';
import { createSecureGateway } from '../../secure-gateway/app.js';

const config = {
  host: '127.0.0.1',
  port: 8787,
  gatewaySecret: 'g'.repeat(48),
  telegramSecret: 't'.repeat(32),
  allowedUserIds: new Set(['1']),
  allowedChatIds: new Set(['1']),
  rateLimit: 20,
  rateWindowMs: 60_000,
  idempotencyTtlMs: 600_000,
  backendUrl: 'http://127.0.0.1:9999',
  n8nActionUrl: 'http://127.0.0.1:5678/webhook/aester-action',
  n8nGoogleUrl: 'http://127.0.0.1:5678/webhook/aester-google-workspace-cloud-bridge',
  backendTimeoutMs: 1000,
  n8nTimeoutMs: 1000,
  googleTimeoutMs: 1000,
};

const { app } = createSecureGateway({ config, fetchImpl: fetch });
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const proxiedInternal = await fetch(`${base}/internal/status`, {
    headers: {
      'X-Aester-Secret': config.gatewaySecret,
      'X-Forwarded-For': '203.0.113.25',
    },
  });
  assert.equal(proxiedInternal.status, 403);
  assert.equal((await proxiedInternal.json()).code, 'INTERNAL_ROUTE_NOT_LOCAL');

  for (const path of ['/', '/rest/workflows', '/api/v1/workflows', '/webhook/aester-action']) {
    assert.equal((await fetch(`${base}${path}`)).status, 404, path);
  }

  const workflow = JSON.parse(await readFile('integrations/n8n_main_orchestrator.json', 'utf8'));
  assert.equal(workflow.nodes.find((node) => node.name === 'Telegram Trigger')?.disabled, true);
  assert.equal(Boolean(workflow.connections?.['Telegram Trigger']), false);
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.settings.saveDataErrorExecution, 'all');

  const starter = await readFile('scripts/Iniciar_Aester_Total_ControlCenter.ps1', 'utf8');
  assert.match(starter, /\$TunnelTarget = \$GatewayLocalUrl/);
  assert.doesNotMatch(starter, /\$TunnelTarget\s*=\s*['"]http:\/\/(?:localhost|127\.0\.0\.1):5678/i);
  assert.match(starter, /EXECUTIONS_DATA_PRUNE_MAX_COUNT\s*=\s*"1000"/);
  console.log('secure gateway phase 2 tests ok');
} finally {
  server.close();
}
