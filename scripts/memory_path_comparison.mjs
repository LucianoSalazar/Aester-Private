import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.replace(/^--/, '').split('=');
  return [key, rest.join('=') || true];
}));
const baseUrl = String(args.base || 'http://127.0.0.1:9999').replace(/\/$/, '');
const output = args.output ? path.resolve(String(args.output)) : '';
const run = randomUUID().slice(0, 8);
const tempDir = await mkdtemp(path.join(os.tmpdir(), `aester-memory-path-${run}-`));
process.env.AESTER_MEMORY_DIR = tempDir;

const writeMessage = 'Recuerda durante esta conversación que mi proyecto se llama Proyecto Luna, su fuente principal es Valentina y vence el martes a las 12:00.';
const readMessage = '¿Cuál es la fuente principal y cuándo vence Proyecto Luna?';

function summarizeResult(pathName, identifiers, writeResult, readResult, storeSnapshot = null) {
  const response = String(readResult?.text || readResult?.response || '');
  const storedItem = storeSnapshot?.items?.find((item) => item.entity_id === 'proyecto-luna') || null;
  const attributesSaved = writeResult?.attributes_saved
    || writeResult?.diagnostics?.memory?.attributes_saved
    || storedItem?.attributes
    || {};
  return {
    path: pathName,
    identifiers,
    write: {
      ok: writeResult?.ok !== false,
      route: writeResult?.route?.kind || writeResult?.kind || '',
      response: writeResult?.text || '',
      scope: writeResult?.scope || writeResult?.diagnostics?.memory?.scope || '',
      attributes_saved: attributesSaved,
    },
    read: {
      ok: readResult?.ok !== false,
      route: readResult?.route?.kind || readResult?.kind || '',
      response,
      records_found: readResult?.records_found ?? readResult?.diagnostics?.memory?.records_found ?? null,
    },
    store_snapshot: storedItem,
    assertions: {
      project: /Proyecto Luna/i.test(`${writeResult?.text || ''} ${response}`),
      source: /Valentina/i.test(response),
      deadline: /martes/i.test(response) && /12:00/.test(response),
    },
  };
}

let report;
try {
  const { handleStructuredMemoryTurn } = await import('../server/aester/memory/memory_writer.js');
  const { handleAesterChat } = await import('../server/aester/core.js');

  const unitIds = {
    session_id: `unit-${run}`,
    user_id: `unit-user-${run}`,
    conversation_id: `unit-conversation-${run}`,
    write_turn_id: `unit-write-${run}`,
    read_turn_id: `unit-read-${run}`,
  };
  const unitWrite = await handleStructuredMemoryTurn(writeMessage, {
    operation: 'write',
    sessionId: unitIds.session_id,
    userId: unitIds.user_id,
    conversationId: unitIds.conversation_id,
    turnId: unitIds.write_turn_id,
  });
  const unitRead = await handleStructuredMemoryTurn(readMessage, {
    operation: 'read',
    sessionId: unitIds.session_id,
    userId: unitIds.user_id,
    conversationId: unitIds.conversation_id,
    turnId: unitIds.read_turn_id,
  });

  const integrationIds = {
    session_id: `integration-${run}`,
    user_id: `integration-user-${run}`,
    conversation_id: `integration-conversation-${run}`,
    write_turn_id: `integration-write-${run}`,
    read_turn_id: `integration-read-${run}`,
  };
  const integrationWrite = await handleAesterChat(writeMessage, {
    source: 'integration-test',
    sessionId: integrationIds.session_id,
    userId: integrationIds.user_id,
    conversationId: integrationIds.conversation_id,
    turnId: integrationIds.write_turn_id,
  });
  const integrationRead = await handleAesterChat(readMessage, {
    source: 'integration-test',
    sessionId: integrationIds.session_id,
    userId: integrationIds.user_id,
    conversationId: integrationIds.conversation_id,
    turnId: integrationIds.read_turn_id,
  });

  const apiIds = {
    session_id: `api-${run}`,
    user_id: `api-user-${run}`,
    conversation_id: `api-conversation-${run}`,
    write_turn_id: `api-write-${run}`,
    read_turn_id: `api-read-${run}`,
  };
  const apiCall = async (message, turnId) => {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message,
        source: 'api-comparison',
        session_id: apiIds.session_id,
        user_id: apiIds.user_id,
        conversation_id: apiIds.conversation_id,
        turn_id: turnId,
      }),
      signal: AbortSignal.timeout(30000),
    });
    return response.json();
  };
  const apiWrite = await apiCall(writeMessage, apiIds.write_turn_id);
  const apiRead = await apiCall(readMessage, apiIds.read_turn_id);
  const apiStore = await fetch(
    `${baseUrl}/api/memory/session?session_id=${encodeURIComponent(apiIds.session_id)}&user_id=${encodeURIComponent(apiIds.user_id)}&conversation_id=${encodeURIComponent(apiIds.conversation_id)}`,
    { signal: AbortSignal.timeout(30000) },
  ).then((response) => response.json());

  const rows = [
    summarizeResult('unit', unitIds, unitWrite, unitRead),
    summarizeResult('integration', integrationIds, integrationWrite, integrationRead),
    summarizeResult('api', apiIds, apiWrite, apiRead, apiStore),
  ];
  report = {
    generated_at: new Date().toISOString(),
    run,
    fixture: { write: writeMessage, read: readMessage },
    temp_memory_dir: tempDir,
    rows,
    summary: {
      passed: rows.filter((row) => Object.values(row.assertions).every(Boolean)).length,
      total: rows.length,
    },
  };
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

const json = `${JSON.stringify(report, null, 2)}\n`;
process.stdout.write(json);
if (output) {
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, json, 'utf8');
}
if (report.summary.passed !== report.summary.total) process.exitCode = 1;
