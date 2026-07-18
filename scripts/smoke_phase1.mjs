import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

const frontendUrl = process.env.AESTER_FRONTEND_URL || 'http://127.0.0.1:8001/';
const backendUrl = process.env.AESTER_BACKEND_URL || 'http://127.0.0.1:9999';
const tempMemory = await mkdtemp(path.join(os.tmpdir(), 'aester-phase1-memory-'));
const report = {
  frontend: null,
  backend: null,
  fastBrain: null,
  unifiedMemory: null,
};

async function getText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const text = await response.text();
  assert.equal(response.ok, true, `${url} respondio ${response.status}`);
  return { response, text };
}

try {
  assert.equal(new URL(frontendUrl).port, '8001', 'el frontend debe cargar desde 8001');
  assert.equal(new URL(backendUrl).port, '9999', 'el backend debe escuchar en 9999');

  const frontend = await getText(frontendUrl);
  assert.match(frontend.text, /<!doctype html>/i);
  report.frontend = { ok: true, port: 8001, status: frontend.response.status };

  const status = await getText(`${backendUrl}/api/status`);
  const statusJson = JSON.parse(status.text);
  assert.equal(statusJson.localAester, true);
  report.backend = { ok: true, port: 9999, status: status.response.status };

  const chatResponse = await fetch(`${backendUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'hola', source: 'phase1-smoke', user: 'phase1-smoke' }),
    signal: AbortSignal.timeout(30_000),
  });
  const chat = await chatResponse.json();
  assert.equal(chatResponse.ok, true, `chat respondio ${chatResponse.status}`);
  assert.equal(typeof chat.text, 'string');
  assert.ok(chat.text.trim().length > 0);
  report.fastBrain = {
    ok: true,
    status: chatResponse.status,
    model: chat.model || null,
    provider: chat.provider || null,
    ultraFast: Boolean(chat.ultra_fast),
  };

  process.env.AESTER_MEMORY_DIR = tempMemory;
  const { addMemory, searchMemory } = await import('../server/aester/memory/memory_store.js');
  const marker = `phase1-smoke-${Date.now()}`;
  const saved = await addMemory({
    type: 'technical',
    content: marker,
    summary: marker,
    source: 'system',
    tags: ['phase1-smoke'],
  });
  assert.equal(saved.ok, true);
  const found = await searchMemory(marker, { limit: 3 });
  assert.ok(found.some((item) => item.content === marker));
  report.unifiedMemory = { ok: true, isolated: true, matches: found.length };

  console.log(JSON.stringify({ ok: true, report }, null, 2));
} finally {
  await rm(tempMemory, { recursive: true, force: true });
}

