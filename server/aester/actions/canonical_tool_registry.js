import { getTool as getExistingTool, listTools as listExistingTools } from './tool_registry.js';
import { adjustSystemVolume, getLocalTime, getN8nStatus, openDesktopTarget } from './desktop_controls.js';

const BASIC_TOOLS = new Map([
  ['open_chrome', {
    action: 'open_chrome',
    description: 'Abre Google Chrome y verifica que el proceso exista.',
    local: true,
    requires_confirmation: false,
    handler: openDesktopTarget,
  }],
  ['open_gmail', {
    action: 'open_gmail',
    description: 'Envia Gmail a Chrome sin afirmar que la pestana sea visible.',
    local: true,
    requires_confirmation: false,
    handler: openDesktopTarget,
  }],
  ['open_calendar', {
    action: 'open_calendar',
    description: 'Envia Google Calendar a Chrome sin afirmar que la pestana sea visible.',
    local: true,
    requires_confirmation: false,
    handler: openDesktopTarget,
  }],
  ['open_aester_interface', {
    action: 'open_aester_interface',
    description: 'Envia la interfaz local de Aester a Chrome.',
    local: true,
    requires_confirmation: false,
    handler: openDesktopTarget,
  }],
  ['adjust_volume', {
    action: 'adjust_volume',
    description: 'Despacha una tecla multimedia de volumen en Windows.',
    local: true,
    requires_confirmation: false,
    handler: adjustSystemVolume,
  }],
  ['get_local_time', {
    action: 'get_local_time',
    description: 'Consulta la hora local observada por el proceso.',
    local: true,
    requires_confirmation: false,
    handler: getLocalTime,
  }],
  ['get_n8n_status', {
    action: 'get_n8n_status',
    description: 'Consulta el endpoint local de salud de n8n.',
    local: true,
    requires_confirmation: false,
    handler: getN8nStatus,
  }],
]);

function publicTool(tool) {
  return {
    action: tool.action,
    description: tool.description,
    local: tool.local,
    enabled: tool.enabled !== false,
    requires_confirmation: tool.requires_confirmation,
  };
}

export function getTool(action = '') {
  const key = String(action || '').trim();
  return BASIC_TOOLS.get(key) || getExistingTool(key);
}

export function resolveToolAction(action = '') {
  const key = String(action || '').trim();
  return getTool(key)?.action || key;
}

export function listTools() {
  const combined = [...BASIC_TOOLS.values()].map(publicTool);
  const seen = new Set(combined.map((tool) => tool.action));
  for (const tool of listExistingTools()) {
    if (!seen.has(tool.action)) combined.push(tool);
  }
  return combined;
}
