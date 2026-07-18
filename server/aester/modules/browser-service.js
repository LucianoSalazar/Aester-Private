import { execFile } from 'child_process';
import { promisify } from 'util';
import { existsSync } from 'fs';
import { logModuleEvent, publicError } from './module-logger.js';

const execFileAsync = promisify(execFile);

function chromeCandidates() {
  const env = process.env;
  return [
    env.ProgramFiles && `${env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    env['ProgramFiles(x86)'] && `${env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    env.LOCALAPPDATA && `${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
}

export async function openBrowser(url = 'https://www.google.com') {
  const target = String(url || 'https://www.google.com');
  try {
    const chrome = chromeCandidates().find((candidate) => existsSync(candidate));
    if (chrome) {
      await execFileAsync(chrome, [target], { windowsHide: true });
      await logModuleEvent('browser.open', { mode: 'chrome', url: target });
      return { ok: true, state: 'opened', browser: 'chrome', url: target };
    }
    await execFileAsync('cmd', ['/c', 'start', '', target], { windowsHide: true });
    await logModuleEvent('browser.open', { mode: 'default', url: target });
    return { ok: true, state: 'opened', browser: 'default', url: target };
  } catch (error) {
    await logModuleEvent('browser.error', { error: publicError(error), url: target });
    return { ok: false, state: 'error', message: 'No pude abrir el navegador.', error: publicError(error) };
  }
}
