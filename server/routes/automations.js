import { Router } from 'express';
import {
  automationHistory,
  createCustomAutomation,
  listAutomations,
  runAutomation,
  setAutomationEnabled,
} from '../aester/automations.js';
import { broadcastEvent } from '../sse.js';

const router = Router();

router.get('/automations', async (req, res) => {
  try {
    res.json(await listAutomations());
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to list automations' });
  }
});

router.post('/automations/run', async (req, res) => {
  try {
    const result = await runAutomation(req.body.automation_id, req.body.payload || {}, Boolean(req.body.confirmed));
    broadcastEvent('automation-update');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to run automation' });
  }
});

router.post('/automations/enable', async (req, res) => {
  try {
    const state = await setAutomationEnabled(req.body.automation_id, true, req.body.schedule || '');
    broadcastEvent('automation-update');
    res.json({ ok: true, state });
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to enable automation' });
  }
});

router.post('/automations/disable', async (req, res) => {
  try {
    const state = await setAutomationEnabled(req.body.automation_id, false);
    broadcastEvent('automation-update');
    res.json({ ok: true, state });
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to disable automation' });
  }
});

router.post('/automations/create', async (req, res) => {
  try {
    const automation = await createCustomAutomation(req.body || {});
    broadcastEvent('automation-update');
    res.json({ ok: true, automation });
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to create automation' });
  }
});

router.get('/automations/history', async (req, res) => {
  try {
    res.json(await automationHistory(parseInt(req.query.limit) || 80));
  } catch (err) {
    res.status(500).json({ error: err.message || 'failed to read automation history' });
  }
});

export default router;
