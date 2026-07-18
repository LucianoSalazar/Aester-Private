import { Router } from 'express';
import {
  ensureGooglePendingStore,
  handleGoogleWorkspaceMessage,
  prepareGoogleToolIntent,
} from '../aester/google-workspace/google-tools.js';
import { safePublicText } from '../aester/security/security_manager.js';

const router = Router();

router.get('/google-workspace/status', async (req, res) => {
  try {
    const pending = await ensureGooglePendingStore();
    return res.json({
      ok: true,
      route: 'google_workspace',
      credentials: {
        googleConfigured: Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID),
        gmailConfigured: Boolean(process.env.GMAIL_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID),
        n8nGoogleCredentials: 'missing_or_not_verified',
      },
      pendingActions: pending,
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: safePublicText(err.message || 'google workspace status error', 220) });
  }
});

router.post('/google-workspace/intent', async (req, res) => {
  try {
    return res.json({ ok: true, ...prepareGoogleToolIntent(req.body || {}) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: safePublicText(err.message || 'google workspace intent error', 220) });
  }
});

router.post('/google-workspace/handle', async (req, res) => {
  try {
    const result = await handleGoogleWorkspaceMessage(req.body || {});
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
      route: 'google_workspace',
      telegramText: 'Mi rey, no pude procesar Google Workspace ahora mismo. No envie ni modifique nada.',
      error: safePublicText(err.message || 'google workspace handler error', 220),
    });
  }
});

export default router;
