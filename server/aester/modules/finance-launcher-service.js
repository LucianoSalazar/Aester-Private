import path from 'path';
import { existsSync } from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { moduleConfig, ROOT } from './module-paths.js';
import { logModuleEvent, publicError } from './module-logger.js';

const execFileAsync = promisify(execFile);

function financeCandidates() {
  const configured = moduleConfig().paths.finance;
  return [
    configured,
    path.join(ROOT, 'AesterFinance'),
    path.join(ROOT, 'aester_finance'),
    path.join(ROOT, 'apps', 'finance'),
    path.join(ROOT, 'finance'),
  ].filter(Boolean);
}

export async function financeStatus() {
  const localPath = financeCandidates().find((candidate) => existsSync(candidate));
  if (!localPath) return { ok: false, state: 'requires_config', message: 'Aester Finance aun no esta configurado.' };
  return { ok: true, state: 'ready', path: localPath, message: 'Aester Finance detectado.' };
}

export async function openFinance() {
  const status = await financeStatus();
  if (!status.ok) return status;
  try {
    await execFileAsync('cmd', ['/c', 'start', '', status.path], { windowsHide: true });
    await logModuleEvent('finance.open', { path: status.path });
    return { ok: true, state: 'opened', path: status.path };
  } catch (error) {
    await logModuleEvent('finance.error', { error: publicError(error) });
    return { ok: false, state: 'error', message: 'No pude abrir Aester Finance.', error: publicError(error) };
  }
}
