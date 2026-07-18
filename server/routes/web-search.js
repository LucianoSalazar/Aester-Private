import { Router } from 'express';
import { webSearchStatus } from '../aester/tools/n8n_web_search.js';

const router = Router();

router.get('/tools/web-search/status', async (_req, res) => {
  try {
    const status = await webSearchStatus();
    return res.json(status);
  } catch {
    return res.json({
      enabled: false,
      provider: 'n8n+tavily',
      urlConfigured: false,
      lastCheck: new Date().toISOString(),
      ok: false,
      errorType: 'status_error',
    });
  }
});

export default router;
