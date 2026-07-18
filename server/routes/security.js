import { Router } from 'express';
import { securityStatus } from '../aester/security/security_manager.js';

const router = Router();

router.get('/security/status', async (req, res) => {
  try {
    res.json(await securityStatus());
  } catch (err) {
    res.status(500).json({ securityLayer: false, error: 'security status unavailable' });
  }
});

export default router;
