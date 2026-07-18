import { Router } from 'express';
import { actionsStatus, executeAction } from '../aester/actions/action_router.js';

const router = Router();

router.get('/actions/status', async (req, res) => {
  try {
    res.json(await actionsStatus(req.query.limit));
  } catch {
    res.status(500).json({ ok: false, error: 'actions status unavailable' });
  }
});

router.post('/actions', async (req, res) => {
  try {
    const result = await executeAction(req.body || {}, {
      source: 'api',
      requestId: req.headers['x-request-id'] || '',
    });
    const status = Number(result.http_status)
      || (result.ok ? 200 : result.requires_confirmation ? 409 : result.state === 'unknown_action' ? 404 : 400);
    res.status(status).json(result);
  } catch {
    res.status(500).json({ ok: false, state: 'error', message: 'No pude procesar la accion local.' });
  }
});

export default router;
