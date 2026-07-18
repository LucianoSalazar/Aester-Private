import { Router } from 'express';
import { getSupabaseStatus, testSupabaseConnection } from '../aester/supabase/supabase-bridge.js';
import { safePublicText } from '../aester/security/security_manager.js';

const router = Router();

router.get('/supabase/status', async (req, res) => {
  try {
    const status = await getSupabaseStatus();
    return res.json(status);
  } catch (err) {
    return res.status(502).json({
      enabled: false,
      configured: false,
      urlPresent: false,
      anonKeyPresent: false,
      serviceRolePresent: false,
      connection: 'error',
      message: safePublicText(err.message || 'supabase status error', 220),
    });
  }
});

router.post('/supabase/test', async (req, res) => {
  try {
    const status = await testSupabaseConnection();
    return res.json(status);
  } catch (err) {
    return res.status(502).json({
      enabled: false,
      configured: false,
      connection: 'error',
      message: safePublicText(err.message || 'supabase test error', 220),
    });
  }
});

export default router;
