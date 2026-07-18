import { isProtectedPath as protectedBySecurity } from './security/path_guard.js';
import { safePublicText } from './security/secret_guard.js';

export const LOCAL_ACTION_ALLOWLIST = new Set([
  'calculate',
  'create_folder',
  'create_project_structure',
  'list_folder',
  'count_files',
  'recent_files',
  'find_files',
  'organize_folder',
  'open_spotify',
  'play_spotify_placeholder',
  'open_youtube',
  'play_youtube_music',
  'open_chrome_search',
  'search_web',
  'search_scientific_paper',
  'semantic_scholar_search',
  'system_status',
  'save_note_local',
  'open_folder',
  'open_url',
  'email_draft',
  'music_open',
  'n8n_action',
  'create_word_document',
  'extract_document_text',
  'journalism_brief',
  'finance_personal',
  'google_workspace',
  'creative_brief',
  'premium_memory_search',
]);

export const SENSITIVE_ACTIONS = new Set([
  'send_email',
  'delete_file',
  'move_file',
  'run_command',
  'install_package',
]);

export function isAllowedAction(action) {
  return LOCAL_ACTION_ALLOWLIST.has(String(action || '').trim());
}

export function isProtectedPath(target) {
  return protectedBySecurity(target);
}

export function actionNeedsConfirmation(action) {
  return SENSITIVE_ACTIONS.has(String(action || '').trim());
}

export function safeText(input, maxLength = 4000) {
  return safePublicText(input, maxLength);
}
