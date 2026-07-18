import { openSpotify, openYouTube, openYouTubeResult, searchSpotify, searchYouTube, spotifyStatus, youtubeStatus } from './app_launcher.js';
import { getCanonicalAction, listCanonicalActions } from './action-registry.js';
import { createWordDocument, openWordDocument } from './word_creator.js';
import { createFolder, listFolderPreview, moveItem } from './folder_actions.js';
import { sendToTrash } from './trash_actions.js';
import { phase6ToolDefinitions } from '../connectors/phase6_journalism.js';

function moveFileDryRun(payload = {}, context = {}) {
  return moveItem({ ...payload, dry_run: true, action: 'move_file_dry_run' }, context);
}

function moveFileConfirmed(payload = {}, context = {}) {
  return moveItem({ ...payload, action: 'move_file_confirmed' }, context);
}

function mediaTool(action, handler) {
  const definition = getCanonicalAction(action);
  return {
    action,
    description: definition?.real_capability || definition?.handler || action,
    local: true,
    enabled: true,
    requires_confirmation: definition?.requires_confirmation === true,
    aliases: definition?.aliases || [],
    category: definition?.category || 'media',
    status: definition?.status || 'partial',
    capability: definition?.real_capability || '',
    handler,
  };
}

const TOOLS = new Map([
  ['spotify.status', mediaTool('spotify.status', spotifyStatus)],
  ['spotify.open', mediaTool('spotify.open', openSpotify)],
  ['spotify.search', mediaTool('spotify.search', searchSpotify)],
  ['youtube.status', mediaTool('youtube.status', youtubeStatus)],
  ['youtube.open', mediaTool('youtube.open', openYouTube)],
  ['youtube.search', mediaTool('youtube.search', searchYouTube)],
  ['youtube.open_result', mediaTool('youtube.open_result', openYouTubeResult)],
  ['create_word_document', {
    action: 'create_word_document',
    description: 'Crea un documento Word en Documentos/Aester.',
    local: true,
    requires_confirmation: false,
    handler: createWordDocument,
  }],
  ['open_word_document', {
    action: 'open_word_document',
    description: 'Abre un .docx ubicado en carpetas seguras.',
    local: true,
    requires_confirmation: false,
    handler: openWordDocument,
  }],
  ['create_folder', {
    action: 'create_folder',
    description: 'Crea una carpeta dentro de una ubicacion segura.',
    local: true,
    requires_confirmation: false,
    handler: createFolder,
  }],
  ['list_folder_preview', {
    action: 'list_folder_preview',
    description: 'Muestra una vista previa limitada de una carpeta segura.',
    local: true,
    requires_confirmation: false,
    handler: listFolderPreview,
  }],
  ['move_item', {
    action: 'move_item',
    description: 'Mueve archivos o carpetas solo dentro de ubicaciones seguras.',
    local: true,
    requires_confirmation: true,
    handler: moveItem,
  }],
  ['move_file_dry_run', {
    action: 'move_file_dry_run',
    description: 'Simula un movimiento de archivo o carpeta sin modificar nada.',
    local: true,
    requires_confirmation: false,
    handler: moveFileDryRun,
  }],
  ['move_file_confirmed', {
    action: 'move_file_confirmed',
    description: 'Mueve archivos o carpetas dentro de ubicaciones seguras con confirmacion explicita.',
    local: true,
    requires_confirmation: true,
    handler: moveFileConfirmed,
  }],
  ['send_to_trash', {
    action: 'send_to_trash',
    description: 'Reservado para enviar elementos a la papelera; desactivado hasta integrar reciclaje seguro.',
    local: true,
    requires_confirmation: true,
    enabled: false,
    handler: sendToTrash,
  }],
]);

for (const tool of phase6ToolDefinitions) TOOLS.set(tool.action, tool);

function inferRisk(action = '', definition = {}) {
  const text = `${action} ${definition.risk || ''} ${definition.category || ''}`.toLowerCase();
  if (/trash|delete|destruct|elimina|borra|papelera/.test(text)) return 'destructive';
  if (/financ|money|payment|pago|transfer/.test(text)) return 'financial';
  if (/admin|credential|permission|usuario/.test(text)) return 'administrative';
  if (/gmail|email|telegram|message|communication|send|envia/.test(text)) return 'communication';
  if (/move|modify|update|organize|mueve|actualiza/.test(text)) return 'modification';
  if (/create|draft|write|save|crea|guarda/.test(text)) return 'writing';
  return 'reading';
}

function autonomyForRisk(risk) {
  return { reading: 1, writing: 3, modification: 4, communication: 4, destructive: 5, financial: 5, administrative: 5 }[risk] || 5;
}

function enrichTool(tool = {}, canonical = null) {
  const definition = canonical || getCanonicalAction(tool.action) || {};
  const risk = tool.risk_level || inferRisk(tool.action, definition);
  return {
    ...definition,
    ...tool,
    action: tool.action || definition.action,
    name: tool.action || definition.action,
    description: tool.description || definition.real_capability || definition.handler || definition.action,
    expected_parameters: { ...(definition.parameters || {}), ...(tool.expected_parameters || {}) },
    risk_level: risk,
    autonomy_level: Number(tool.autonomy_level ?? autonomyForRisk(risk)),
    requires_confirmation: ['destructive', 'financial', 'administrative'].includes(risk)
      || tool.requires_confirmation === true
      || definition.requires_confirmation === true,
    timeout_ms: Math.max(100, Number(tool.timeout_ms || (risk === 'reading' ? 5000 : 15000))),
    enabled: tool.enabled !== false && definition.status !== 'disabled',
  };
}

export function registerTool(definition = {}) {
  const action = String(definition.action || definition.name || '').trim();
  if (!action) throw new Error('tool_action_required');
  const tool = enrichTool({ ...definition, action });
  TOOLS.set(action, tool);
  return tool;
}

export function getTool(action = '') {
  const key = String(action || '').trim();
  const definition = getCanonicalAction(key);
  const raw = TOOLS.get(definition?.action || key);
  if (raw) return enrichTool(raw, definition);
  return definition ? enrichTool({ ...definition, action: definition.action }, definition) : null;
}

export function listTools() {
  const names = new Set([...TOOLS.keys(), ...listCanonicalActions().map((item) => item.action)]);
  return [...names].map((action) => getTool(action)).filter(Boolean).map((tool) => ({
    action: tool.action,
    name: tool.name,
    description: tool.description,
    expected_parameters: { ...tool.expected_parameters },
    risk_level: tool.risk_level,
    autonomy_level: tool.autonomy_level,
    timeout_ms: tool.timeout_ms,
    local: tool.local ?? tool.execution === 'local',
    execution: tool.execution || (tool.local ? 'local' : 'unknown'),
    enabled: tool.enabled !== false,
    requires_confirmation: tool.requires_confirmation,
    aliases: [...(tool.aliases || [])],
    category: tool.category || 'local',
    status: tool.status || 'functional',
    capability: tool.capability || tool.real_capability || tool.description,
  }));
}
