import { Router } from 'express';
import multer from 'multer';
import os from 'os';
import { unlink } from 'fs/promises';
import { moduleConfig } from '../aester/modules/module-paths.js';
import { logModuleEvent } from '../aester/modules/module-logger.js';
import { spotifyControl, spotifyStatus } from '../aester/modules/spotify-service.js';
import { weatherStatus } from '../aester/modules/weather-service.js';
import { openBrowser } from '../aester/modules/browser-service.js';
import { addDocument, deleteDocument, getDocumentDetails, listDocuments } from '../aester/modules/document-service.js';
import { deleteNote, listNotes, saveNote } from '../aester/modules/notes-service.js';
import { deleteEvent, listEvents, saveEvent } from '../aester/modules/calendar-service.js';
import { listDueReminders } from '../aester/modules/reminder-service.js';
import { mailQuery, mailStatus, openGmail } from '../aester/modules/mail-n8n-service.js';
import { financeStatus, openFinance } from '../aester/modules/finance-launcher-service.js';
import { appRegistryStatus } from '../aester/modules/app-registry-service.js';

const router = Router();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 30 * 1024 * 1024 } });

router.get('/modules/status', async (req, res) => {
  await logModuleEvent('app.status');
  res.json({
    ok: true,
    intro: moduleConfig().intro,
    modules: {
      spotify: await spotifyStatus(),
      weather: await weatherStatus(),
      documents: await listDocuments(),
      notes: await listNotes(),
      calendar: await listEvents(),
      mail: await mailStatus(),
      finance: await financeStatus(),
      more: await appRegistryStatus(),
    },
  });
});

router.get('/modules/spotify/status', async (req, res) => res.json(await spotifyStatus()));
router.post('/modules/spotify/control', async (req, res) => res.json(await spotifyControl(req.body?.action || '', req.body?.query || '')));
router.get('/modules/weather/status', async (req, res) => res.json(await weatherStatus()));
router.post('/modules/browser/open', async (req, res) => res.json(await openBrowser(req.body?.url)));

router.get('/modules/documents', async (req, res) => res.json(await listDocuments()));
router.get('/modules/documents/:id', async (req, res) => res.json(await getDocumentDetails(req.params.id)));
router.post('/modules/documents', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, state: 'missing_file', message: 'Archivo requerido.' });
    const result = await addDocument(req.file);
    await unlink(req.file.path).catch(() => {});
    return res.status(result.ok ? 200 : 400).json(result);
  } catch (error) {
    await unlink(req.file?.path || '').catch(() => {});
    return res.status(500).json({ ok: false, state: 'error', message: 'No pude guardar el documento.' });
  }
});
router.delete('/modules/documents/:id', async (req, res) => res.json(await deleteDocument(req.params.id)));

router.get('/modules/notes', async (req, res) => res.json(await listNotes(req.query.q || '')));
router.post('/modules/notes', async (req, res) => res.json(await saveNote(req.body || {})));
router.delete('/modules/notes/:id', async (req, res) => res.json(await deleteNote(req.params.id)));

router.get('/modules/calendar', async (req, res) => res.json(await listEvents()));
router.get('/modules/calendar/reminders', async (req, res) => res.json(await listDueReminders()));
router.post('/modules/calendar', async (req, res) => res.json(await saveEvent(req.body || {})));
router.delete('/modules/calendar/:id', async (req, res) => res.json(await deleteEvent(req.params.id)));

router.get('/modules/mail/status', async (req, res) => res.json(await mailStatus()));
router.post('/modules/mail/query', async (req, res) => res.json(await mailQuery(req.body?.action, req.body?.query)));
router.post('/modules/mail/open', async (req, res) => res.json(await openGmail()));

router.get('/modules/finance/status', async (req, res) => res.json(await financeStatus()));
router.post('/modules/finance/open', async (req, res) => res.json(await openFinance()));
router.get('/modules/more', async (req, res) => res.json(await appRegistryStatus()));
router.post('/modules/log', async (req, res) => {
  const type = String(req.body?.type || '').trim().slice(0, 80);
  if (!type) return res.status(400).json({ ok: false, state: 'missing_type', message: 'Tipo de evento requerido.' });
  await logModuleEvent(type, { source: 'dashboard', detail: req.body?.detail || undefined });
  return res.json({ ok: true, state: 'logged' });
});

export default router;
