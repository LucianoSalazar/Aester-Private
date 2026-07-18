import { Router } from 'express';
import { handleAesterChat } from '../aester/core.js';
import { listOllamaModels, ollamaHealth } from '../aester/ollama.js';
import { getOllamaProcessStatus } from '../aester/ollama-process.js';
import { routeMessage } from '../aester/brain/router.js';
import {
  getBrainRuntimeState,
  loadBrainConfig,
  selectBrain,
  setBrainMode,
  summarizeBrainConfig,
  validBrainModes,
} from '../aester/brain/multi_brain.js';

const router = Router();

router.get('/brain/status', async (req, res) => {
  try {
    const config = await loadBrainConfig();
    const [runtime, health] = await Promise.all([
      getBrainRuntimeState(),
      ollamaHealth(),
    ]);
    const sampleRoute = routeMessage('hola');
    const defaultSelection = await selectBrain({ message: 'hola', route: sampleRoute, health });
    return res.json({
      ok: true,
      modes: validBrainModes(),
      runtime,
      config: summarizeBrainConfig(config),
      default_selection: defaultSelection,
      ollama: health,
      ollama_process: getOllamaProcessStatus(),
    });
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: err.message || 'brain status error' });
  }
});

router.get('/brain/models', async (req, res) => {
  try {
    const config = await loadBrainConfig();
    let installed = [];
    let error = '';
    try {
      installed = await listOllamaModels();
    } catch (err) {
      error = err.message || 'ollama models unavailable';
    }
    return res.json({
      ok: !error,
      installed_models: installed,
      error,
      config: summarizeBrainConfig(config),
      ollama_process: getOllamaProcessStatus(),
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'brain models error' });
  }
});

router.post('/brain/mode', async (req, res) => {
  try {
    const state = await setBrainMode(req.body?.mode || 'auto');
    return res.json({
      ok: true,
      mode: state.mode,
      modes: validBrainModes(),
      runtime: await getBrainRuntimeState(),
    });
  } catch (err) {
    return res.status(err.status || 400).json({ ok: false, error: err.message || 'brain mode error', modes: validBrainModes() });
  }
});

router.post('/brain/test', async (req, res) => {
  try {
    const message = String(req.body?.message || 'hola');
    const mode = req.body?.mode || '';
    const execute = Boolean(req.body?.execute);
    const route = routeMessage(message);
    const health = await ollamaHealth({ force: true });
    const selection = await selectBrain({ message, route, health, requestedMode: mode });

    if (!execute) {
      return res.json({ ok: true, execute: false, route, selection, ollama: health });
    }

    const result = await handleAesterChat(message, { brainMode: mode });
    return res.json({ ok: true, execute: true, route, selection, result });
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: err.message || 'brain test error' });
  }
});

export default router;
