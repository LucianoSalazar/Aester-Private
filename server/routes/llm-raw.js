import { Router } from 'express';
import { getOllamaConfig, safeGenerate } from '../aester/ollama.js';
import { safePublicText } from '../aester/security/security_manager.js';

const router = Router();

function clampTimeoutMs(value) {
  return Math.min(60000, Math.max(1000, Number(value || 25000) || 25000));
}

function generationOptions() {
  const config = getOllamaConfig();
  return {
    temperature: config.temperature,
    top_p: 0.9,
    repeat_penalty: 1.08,
    num_ctx: Math.min(Number(config.num_ctx) || 1024, 1024),
    num_predict: Math.min(Number(config.num_predict) || 120, 160),
  };
}

router.post('/llm-raw', async (req, res) => {
  const started = Date.now();
  const config = getOllamaConfig();
  const prompt = String(req.body?.prompt || '').trim();
  const model = String(req.body?.model || config.default_model || 'qwen2.5:1.5b').trim();
  const timeoutMs = clampTimeoutMs(req.body?.timeout_ms);
  const stream = req.body?.stream !== false;

  if (!prompt) {
    return res.status(400).json({
      success: false,
      text: null,
      provider: 'ollama',
      model,
      error_type: 'unknown',
      error: 'prompt required',
      metrics: {
        total_duration_ms: Date.now() - started,
        timeout_ms: timeoutMs,
        stream_closed_cleanly: false,
        state_cleaned: true,
      },
    });
  }

  try {
    const result = await safeGenerate({
      prompt,
      system: '',
      model,
      options: generationOptions(),
      config,
      stream,
      timeoutMs,
      endpoint: '/api/llm-raw',
    });

    if (result.ok) {
      return res.json({
        success: true,
        text: result.text,
        provider: 'ollama',
        model: result.model,
        metrics: {
          total_duration_ms: result.metrics?.total_duration_ms ?? Math.round((result.elapsed || 0) * 1000),
          time_to_first_token_ms: result.metrics?.time_to_first_token_ms ?? result.first_token_ms ?? 0,
          tokens_estimated: result.metrics?.tokens_estimated ?? Math.ceil(String(result.text || '').length / 4),
          tokens_per_second: result.metrics?.tokens_per_second ?? 0,
          timeout_ms: timeoutMs,
          stream_closed_cleanly: Boolean(result.metrics?.stream_closed_cleanly),
          state_cleaned: true,
        },
      });
    }

    return res.json({
      success: false,
      text: null,
      provider: 'ollama',
      model: result.model || model,
      error_type: result.error_type || 'unknown',
      error: safePublicText(result.error || 'El motor local no respondio.', 160),
      metrics: {
        total_duration_ms: result.metrics?.total_duration_ms ?? Math.round((result.elapsed || 0) * 1000),
        timeout_ms: timeoutMs,
        stream_closed_cleanly: Boolean(result.metrics?.stream_closed_cleanly),
        state_cleaned: true,
      },
    });
  } catch (err) {
    return res.json({
      success: false,
      text: null,
      provider: 'ollama',
      model,
      error_type: 'unknown',
      error: safePublicText(err?.message || 'Error local breve.', 160),
      metrics: {
        total_duration_ms: Date.now() - started,
        timeout_ms: timeoutMs,
        stream_closed_cleanly: false,
        state_cleaned: true,
      },
    });
  }
});

export default router;
