import { Router } from 'express';
import { readFile } from 'fs/promises';
import { getSessionKey, gwRequest, isReady } from '../gateway.js';
import { localModelStatus } from '../aester/core.js';
import { getMsgCount } from './chat.js';
import { integrationStatus } from '../aester/integrations/integration-status.js';
import { n8nPremiumStatus } from '../aester/automation/n8n-premium.js';
import { performanceConfig, PERFORMANCE_LOG } from '../aester/performance.js';
import { securityStatus } from '../aester/security/security_manager.js';
import { cognitiveHealth } from '../aester/cognition/cognitive_health.js';

const router = Router();

export default function statusRoutes(config, ocConfigPath) {
  router.get('/config', (req, res) => {
    res.json({
      name: config.name || 'Aester',
      agent: { ...(config.agent || {}), name: config.agent?.name || 'Aester', emoji: config.agent?.emoji || 'A' },
      theme: config.theme,
    });
  });

  router.get('/status', async (req, res) => {
    let channel = null;
    try {
      const ocConfig = JSON.parse(await readFile(ocConfigPath, 'utf-8'));
      const channels = ocConfig?.channels;
      if (channels) channel = Object.keys(channels).find((key) => channels[key]?.enabled !== false) || Object.keys(channels)[0] || null;
    } catch {}

    const health = await cognitiveHealth();
    res.json({
      gateway: isReady(),
      localAester: true,
      aester3Premium: true,
      performance: { ...performanceConfig(), logFile: PERFORMANCE_LOG },
      sessionKey: getSessionKey(),
      channel: channel || 'aester-local',
      msgCount: getMsgCount(),
      integrations: integrationStatus(),
      automation: { n8n: n8nPremiumStatus() },
      security: await securityStatus(),
      cognitiveHealth: health,
    });
  });

  router.get('/cognitive-health', async (_req, res) => {
    try {
      return res.json(await cognitiveHealth());
    } catch (error) {
      return res.status(503).json({
        overall: 'UNAVAILABLE',
        label: 'No se pudo comprobar la salud cognitiva de Aester.',
        error: error?.code || error?.name || 'HEALTH_CHECK_FAILED',
      });
    }
  });

  router.get('/model-status', async (req, res) => {
    try {
      if (!isReady()) return res.json(await localModelStatus());

      const hist = await gwRequest('chat.history', {
        sessionKey: req.app.locals.sessionKey,
        limit: 1,
      });
      const msgs = hist.messages || [];
      const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;

      let sessionInfo = {};
      try {
        const list = await gwRequest('sessions.list', { limit: 20 });
        const sessions = list.sessions || list;
        sessionInfo = sessions.find((session) => session.key === req.app.locals.sessionKey) || {};
      } catch {}

      return res.json({
        model: lastMsg?.model || sessionInfo.model || '',
        provider: lastMsg?.provider || '',
        contextTokens: sessionInfo.contextTokens || 0,
        totalTokens: sessionInfo.totalTokens || lastMsg?.usage?.totalTokens || 0,
        contextWindow: sessionInfo.contextWindow || 128000,
        usage: lastMsg?.usage || null,
      });
    } catch (err) {
      return res.status(502).json({ error: err.message || 'model status error' });
    }
  });

  return router;
}
