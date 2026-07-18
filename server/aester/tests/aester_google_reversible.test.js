import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyIntegrationAction } from '../actions/action-registry.js';
import { callN8nAction } from '../n8n-client.js';
import { googleBridgeSchema } from '../../secure-gateway/schemas.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const bridge = JSON.parse(fs.readFileSync(path.join(root, 'integrations', 'n8n_google_workspace_cloud_bridge.json'), 'utf8'));
const main = JSON.parse(fs.readFileSync(path.join(root, 'integrations', 'n8n_main_orchestrator.json'), 'utf8'));
const byName = (workflow, name) => workflow.nodes.find((node) => node.name === name);

assert.equal(byName(bridge, 'Operation Switch').parameters.numberOutputs, 15);
const bridgePrepare = byName(bridge, 'Prepare Cloud Request').parameters.jsCode;
assert.match(bridgePrepare, /docs_trash:\s*12/);
assert.match(bridgePrepare, /drive_trash:\s*13/);

const docsTrash = byName(bridge, 'Google Docs Move to Trash');
assert.equal(docsTrash.type, 'n8n-nodes-base.httpRequest');
assert.equal(docsTrash.parameters.method, 'PATCH');
assert.equal(docsTrash.parameters.authentication, 'predefinedCredentialType');
assert.equal(docsTrash.parameters.nodeCredentialType, 'googleDocsOAuth2Api');
assert.match(docsTrash.parameters.url, /^=\{\{ "https:\/\/www\.googleapis\.com\/drive\/v3\/files\//);
assert.equal(docsTrash.parameters.jsonBody, '={{ ({ trashed: true }) }}');

const driveTrash = byName(bridge, 'Google Drive Move to Trash');
assert.equal(driveTrash.type, 'n8n-nodes-base.httpRequest');
assert.equal(driveTrash.parameters.method, 'PATCH');
assert.equal(driveTrash.parameters.authentication, 'predefinedCredentialType');
assert.equal(driveTrash.parameters.nodeCredentialType, 'googleDriveOAuth2Api');
assert.match(driveTrash.parameters.url, /^=\{\{ "https:\/\/www\.googleapis\.com\/drive\/v3\/files\//);
assert.equal(driveTrash.parameters.jsonBody, '={{ ({ trashed: true }) }}');
assert.equal(byName(bridge, 'Google Drive List').alwaysOutputData, true);
assert.match(byName(bridge, 'Normalize Drive List').parameters.jsCode, /item\.id/);
assert.equal(byName(bridge, 'Gmail List').alwaysOutputData, true);

assert.equal(googleBridgeSchema.safeParse({ operation: 'docs_trash', fileId: 'temp-doc' }).success, true);
assert.equal(googleBridgeSchema.safeParse({ operation: 'drive_trash', fileId: 'temp-file' }).success, true);
assert.equal(googleBridgeSchema.safeParse({ operation: 'drive_trash', fileId: 'temp-file', url: 'http://169.254.169.254' }).success, false);

const mainPrepare = byName(main, 'Action API - Prepare Request').parameters.jsCode;
assert.match(mainPrepare, /google_docs_trash:\s*'docs_trash'/);
assert.match(mainPrepare, /google_drive_create_temp:\s*'drive_upload_text'/);
assert.match(mainPrepare, /google_drive_trash:\s*'drive_trash'/);
assert.doesNotMatch(mainPrepare, /gmail_send_message:\s*'gmail_send_message'/);

const unconfirmed = classifyIntegrationAction('Crea un documento de Google llamado Prueba y escribe: contenido temporal.');
assert.equal(unconfirmed.data.action, 'google_docs_create');
assert.equal(unconfirmed.data.confirmed, false);
const confirmed = classifyIntegrationAction('Confirmo: crea un documento de Google llamado Prueba y escribe: contenido temporal.');
assert.equal(confirmed.data.action, 'google_docs_create');
assert.equal(confirmed.data.confirmed, true);

const originalFetch = globalThis.fetch;
const originalSecret = process.env.AESTER_GATEWAY_SECRET;
const calls = [];
const opaqueFileId = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
process.env.AESTER_GATEWAY_SECRET = 'r'.repeat(48);
globalThis.fetch = async (url, options = {}) => {
  const body = JSON.parse(options.body);
  calls.push({ url: String(url), body, redirect: options.redirect });
  return new Response(JSON.stringify({
    success: true,
    action: body.action,
    request_id: body.request_id,
    data: { fileId: body.parameters.fileId, trashed: true },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

try {
  const pending = await callN8nAction('google_drive_trash', { fileId: opaqueFileId });
  assert.equal(pending.status, 'pending_confirmation');
  assert.equal(calls.length, 0);

  const blockedSend = await callN8nAction('gmail_send_message', { to: 'owner@example.invalid', subject: 'x', message: 'x' }, { confirmed: true });
  assert.equal(blockedSend.status, 'blocked');
  assert.equal(calls.length, 0);

  const trashed = await callN8nAction('google_drive_trash', { fileId: opaqueFileId, confirmed: true });
  assert.equal(trashed.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://127.0.0.1:8787/internal/n8n/action');
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(calls[0].body.action, 'google_drive_trash');
  assert.equal(calls[0].body.confirmed, true);
  assert.deepEqual(calls[0].body.parameters, { fileId: opaqueFileId });
} finally {
  globalThis.fetch = originalFetch;
  if (originalSecret == null) delete process.env.AESTER_GATEWAY_SECRET;
  else process.env.AESTER_GATEWAY_SECRET = originalSecret;
}

console.log('Aester Google reversible action tests ok');
