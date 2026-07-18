// ── JARVIS  ──

import express from 'express';
import path from 'path';
import os from 'os';
import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';

import { initGateway, gwRequest } from './gateway.js';
import { addClient, removeClient, broadcastChat } from './sse.js';
import { initTTS } from './tts.js';
import { startSystemMonitor } from './system-monitor.js';
import { ensureMemoryFiles } from './aester/memory.js';
import { logPerformance, performanceConfig } from './aester/performance.js';

// Routes
import chatRoutes from './routes/chat.js';
import statusRoutes from './routes/status.js';
import ttsRoutes from './routes/tts-routes.js';
import tasksRoutes from './routes/tasks.js';
import skillsRoutes from './routes/skills.js';
import memoryRoutes from './routes/memory.js';
import scheduleRoutes from './routes/schedule.js';
import voiceRoutes from './routes/voice.js';
import automationRoutes from './routes/automations.js';
import brainRoutes from './routes/brain.js';
import securityRoutes from './routes/security.js';
import llmRawRoutes from './routes/llm-raw.js';
import uiSettingsRoutes from './routes/ui-settings.js';
import actionsRoutes from './routes/actions.js';
import webSearchRoutes from './routes/web-search.js';
import financeRoutes from './routes/finance.js';
import supabaseRoutes from './routes/supabase.js';
import googleWorkspaceRoutes from './routes/google-workspace.js';
import modulesRoutes from './routes/modules.js';
import { startManagedOllama } from './aester/ollama-process.js';
import { rateLimitMiddleware } from './aester/security/rate_limiter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

// ──  ──
let config;
try {
  config = JSON.parse(await readFile(path.join(ROOT, 'config.local.json'), 'utf-8'));
} catch {
  config = JSON.parse(await readFile(path.join(ROOT, 'config.json'), 'utf-8'));
}

const GATEWAY_URL = process.env.GATEWAY_URL || config.server.gatewayUrl;
const GATEWAY_TOKEN = process.env.GATEWAY_TOKEN;
const GATEWAY_ENABLED = process.env.GATEWAY_ENABLED === 'true' || Boolean(GATEWAY_TOKEN);
const PORT = process.env.PORT || config.server.port;
const HOST = process.env.AESTER_BIND_HOST || '127.0.0.1';
const SERVE_STATIC = process.env.SERVE_STATIC !== 'false';
const SESSION_KEY = config.agent.sessionKey;
const OC_CONFIG = path.join(os.homedir(), '.openclaw', 'openclaw.json');

// ── Express ──
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api', rateLimitMiddleware({ limit: 240, windowMs: 60000 }));

// sessionKey
app.locals.sessionKey = SESSION_KEY;

// ── SSE ──
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
    Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*',
  });
  res.write('data: {"type":"connected"}\n\n');
  addClient(res);
  req.on('close', () => removeClient(res));
});

// ──  ──
app.use('/api', chatRoutes);
app.use('/api', statusRoutes(config, OC_CONFIG));
app.use('/api', ttsRoutes);
app.use('/api', tasksRoutes);
app.use('/api', skillsRoutes);
app.use('/api', memoryRoutes);
app.use('/api', scheduleRoutes);
app.use('/api', voiceRoutes);
app.use('/api', automationRoutes);
app.use('/api', brainRoutes);
app.use('/api', securityRoutes);
app.use('/api', llmRawRoutes);
app.use('/api', uiSettingsRoutes);
app.use('/api', actionsRoutes);
app.use('/api', webSearchRoutes);
app.use('/api', financeRoutes);
app.use('/api', supabaseRoutes);
app.use('/api', googleWorkspaceRoutes);
app.use('/api', modulesRoutes);

// ──  ──
if (SERVE_STATIC) {
  const distPath = path.join(ROOT, 'dist');
  app.use(express.static(distPath));
  app.get('/{*splat}', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

// ──  ──
startManagedOllama({ waitMs: 12000 })
  .then((status) => {
    if (status.online) {
      console.log(`[AESTER] Ollama listo (${status.reason}).`);
    } else {
      console.log(`[AESTER] Ollama no esta listo (${status.reason}); Aester sigue con fallback local.`);
    }
  })
  .catch((err) => {
    console.log(`[AESTER] No se pudo gestionar Ollama: ${err.message}`);
  });
initTTS(config.tts);
await ensureMemoryFiles();
if (GATEWAY_ENABLED) {
  initGateway({ url: GATEWAY_URL, token: GATEWAY_TOKEN, sessionKey: SESSION_KEY, onChat: broadcastChat });
} else {
  console.log('[AESTER] Gateway legacy desactivado; usando backend local Aester/Ollama.');
}
startSystemMonitor();

app.listen(PORT, HOST, () => {
  console.log(`[AESTER] API server on http://${HOST}:${PORT}`);
  if (SERVE_STATIC) console.log('[AESTER] Serving static files from dist/');
  logPerformance('server.start', { host: HOST, port: PORT, performance: performanceConfig() });
});
