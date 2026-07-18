import { Router } from 'express';
import { handleFinanceMessage, prepareFinanceIntent, ensureFinanceStore } from '../aester/finance/finance-tools.js';
import { financeLinkStatus } from '../aester/finance/finance-config.js';
import { safePublicText } from '../aester/security/security_manager.js';

const router = Router();

router.get('/finance/status', async (req, res) => {
  try {
    const store = await ensureFinanceStore();
    return res.json({
      ok: true,
      route: 'finance',
      ...financeLinkStatus({ device: 'default' }),
      appsScript: { ok: false, status: 'requires_google_auth' },
      storage: { type: 'local_json', path: store.path, count: store.count },
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: safePublicText(err.message || 'finance status error', 180) });
  }
});

router.post('/finance/intent', async (req, res) => {
  try {
    return res.json({ ok: true, ...prepareFinanceIntent(req.body || {}) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: safePublicText(err.message || 'finance intent error', 180) });
  }
});

router.post('/finance/handle', async (req, res) => {
  try {
    const result = await handleFinanceMessage(req.body || {});
    return res.json({
      ...result,
      texto: result.text || result.telegramText || '',
      response: result.text || result.telegramText || '',
      reply: result.text || result.telegramText || '',
      answer: result.text || result.telegramText || '',
      message: result.text || result.telegramText || '',
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      route: 'finance',
      telegramText: 'Mi rey, no pude procesar Finance ahora mismo. El dato no se borro; revisemos la conexion local.',
      error: safePublicText(err.message || 'finance handler error', 180),
    });
  }
});

export default router;
