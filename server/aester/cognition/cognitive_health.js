import { open, unlink } from 'fs/promises';
import path from 'path';
import { ollamaHealth } from '../ollama.js';
import { MEMORY_DIR } from '../memory.js';
import { getMemoryStatus } from '../memory/memory_store.js';
import { readLatestOrionReport } from '../orion/orion_bridge.js';

async function probeHttp(url, accepted = (status) => status >= 200 && status < 500) {
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return { ok: accepted(response.status), http_status: response.status, latency_ms: Date.now() - started };
  } catch (error) {
    return { ok: false, error: error.name || 'connection_failed', latency_ms: Date.now() - started };
  }
}

async function probeMemory() {
  let readOk = false;
  let writeOk = false;
  let error = '';
  try {
    const status = await getMemoryStatus();
    readOk = Boolean(status.ok);
    const probe = path.join(MEMORY_DIR, `.health-${process.pid}-${Date.now()}.tmp`);
    const handle = await open(probe, 'wx');
    await handle.writeFile('ok', 'utf8');
    await handle.close();
    await unlink(probe);
    writeOk = true;
  } catch (caught) {
    error = caught?.code || caught?.name || 'memory_probe_failed';
  }
  return {
    status: readOk && writeOk ? 'OPERATIONAL' : (readOk ? 'DEGRADED' : 'UNAVAILABLE'),
    read: readOk,
    write: writeOk,
    ...(error ? { error } : {}),
  };
}

async function probeOrion() {
  try {
    const report = await readLatestOrionReport();
    const overall = String(report?.estado_general || 'DESCONOCIDO').toUpperCase();
    return {
      status: ['CRITICO', 'CRITICAL', 'ERROR'].includes(overall) ? 'DEGRADED' : 'OPERATIONAL',
      latest_overall: overall,
      checked_at: report?.fecha_hora || report?.timestamp || null,
    };
  } catch (error) {
    return { status: 'UNAVAILABLE', error: error?.code || error?.name || 'orion_report_unavailable' };
  }
}

function overallStatus(components = {}) {
  const statuses = Object.values(components).map((item) => item.status);
  if (statuses.every((status) => status === 'OPERATIONAL')) return 'OPERATIONAL';
  if (statuses.includes('AUTH_REQUIRED')) return 'AUTH_REQUIRED';
  if (statuses.includes('UNAVAILABLE')) return 'PARTIAL_OUTAGE';
  return 'DEGRADED';
}

function statusLabel(overall, components) {
  if (overall === 'OPERATIONAL') return 'Aester operativa — todos los sistemas cognitivos están saludables.';
  const degraded = Object.entries(components)
    .filter(([, value]) => value.status !== 'OPERATIONAL')
    .map(([name]) => name);
  if (degraded.length === 1 && degraded[0] === 'memory') return 'Aester operativa — memoria degradada.';
  return `Aester operativa con degradación en: ${degraded.join(', ')}.`;
}

export async function cognitiveHealth() {
  const [ollama, memory, n8n, gateway, orion] = await Promise.all([
    ollamaHealth().catch((error) => ({ ollama_connected: false, error_type: error?.name || 'ollama_health_failed' })),
    probeMemory(),
    probeHttp('http://127.0.0.1:5678/healthz', (status) => status === 200),
    probeHttp('http://127.0.0.1:8787/'),
    probeOrion(),
  ]);
  const components = {
    backend: { status: 'OPERATIONAL' },
    ollama: {
      status: ollama.ollama_connected ? (ollama.local_only_active ? 'DEGRADED' : 'OPERATIONAL') : 'UNAVAILABLE',
      connected: Boolean(ollama.ollama_connected),
      local_only_active: Boolean(ollama.local_only_active),
      selected_model: ollama.selected_model || ollama.primary_model || '',
    },
    memory,
    n8n: { status: n8n.ok ? 'OPERATIONAL' : 'UNAVAILABLE', ...n8n },
    gateway: { status: gateway.ok ? 'OPERATIONAL' : 'UNAVAILABLE', ...gateway },
    orion,
  };
  const overall = overallStatus(components);
  return {
    overall,
    label: statusLabel(overall, components),
    components,
    checked_at: new Date().toISOString(),
  };
}
