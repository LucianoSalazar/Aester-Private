import { moduleConfig } from './module-paths.js';
import { openBrowser } from './browser-service.js';
import { logModuleEvent, publicError } from './module-logger.js';

export async function mailStatus() {
  const config = moduleConfig().mail;
  if (!config.enabled || !config.webhookUrl) {
    return { ok: false, state: 'requires_config', configured: false, message: 'Mail requiere configurar n8n.' };
  }
  return { ok: true, state: 'configured', configured: true, message: 'Webhook n8n configurado.' };
}

export async function mailQuery(action = 'latest', query = '') {
  const config = moduleConfig().mail;
  if (!config.enabled || !config.webhookUrl) return { ok: false, state: 'requires_config', message: 'Mail requiere configurar n8n.' };
  try {
    const res = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, query }),
    });
    if (!res.ok) throw new Error(`n8n mail ${res.status}`);
    const data = await res.json();
    await logModuleEvent('mail.query', { action });
    return { ok: true, state: 'ready', data };
  } catch (error) {
    await logModuleEvent('mail.error', { action, error: publicError(error) });
    return { ok: false, state: 'error', message: 'No pude consultar n8n Mail.', error: publicError(error) };
  }
}

export async function openGmail() {
  return openBrowser(moduleConfig().mail.gmailUrl);
}
