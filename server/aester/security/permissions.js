export const PERMISSION_LEVELS = {
  SAFE: 0,
  LOW: 1,
  CONFIRM: 2,
  STRONG_CONFIRM: 3,
  BLOCKED: 4,
};

export const ACTION_PERMISSIONS = {
  calculate: { level: 0, risk: 'safe_compute' },
  system_status: { level: 0, risk: 'status_read' },
  premium_memory_search: { level: 0, risk: 'memory_search' },
  memory_show: { level: 0, risk: 'memory_search' },
  memory_search: { level: 0, risk: 'memory_search' },
  memory_remember: { level: 2, risk: 'memory_write' },
  memory_save_decision: { level: 2, risk: 'memory_write' },
  save_note_local: { level: 1, risk: 'local_note_write' },
  open_spotify: { level: 1, risk: 'open_external_app' },
  play_spotify_placeholder: { level: 1, risk: 'open_external_url' },
  open_youtube: { level: 1, risk: 'open_external_url' },
  play_youtube_music: { level: 1, risk: 'open_external_url' },
  open_url: { level: 1, risk: 'open_external_url' },
  music_open: { level: 1, risk: 'open_external_url' },
  list_folder: { level: 1, risk: 'file_read' },
  count_files: { level: 1, risk: 'file_read' },
  recent_files: { level: 1, risk: 'file_read' },
  find_files: { level: 1, risk: 'file_read' },
  open_folder: { level: 2, risk: 'open_local_folder' },
  open_chrome_search: { level: 2, risk: 'external_search' },
  search_web: { level: 2, risk: 'external_search' },
  search_scientific_paper: { level: 2, risk: 'external_search' },
  semantic_scholar_search: { level: 2, risk: 'external_search' },
  create_folder: { level: 2, risk: 'file_write' },
  create_project_structure: { level: 2, risk: 'file_write' },
  organize_folder: { level: 2, risk: 'file_move_plan' },
  create_word_document: { level: 2, risk: 'document_write' },
  extract_document_text: { level: 2, risk: 'private_document_read' },
  n8n_action: { level: 2, risk: 'webhook_external' },
  email_draft: { level: 2, risk: 'email_draft' },
  journalism_brief: { level: 0, risk: 'local_analysis' },
  finance_personal: { level: 0, risk: 'local_analysis' },
  google_workspace: { level: 0, risk: 'safe_google_workspace_bridge' },
  creative_brief: { level: 0, risk: 'local_analysis' },
  send_email: { level: 4, risk: 'external_send' },
  delete_file: { level: 4, risk: 'destructive_file' },
  move_file: { level: 3, risk: 'file_move' },
  rename_file: { level: 3, risk: 'file_rename' },
  run_command: { level: 4, risk: 'arbitrary_command' },
  install_package: { level: 4, risk: 'install_software' },
  download_model: { level: 3, risk: 'download_model' },
};

export function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

export function securityConfig() {
  const recoveryMode = envFlag('AESTER_RECOVERY_MODE', false);
  const enabled = envFlag('AESTER_SECURITY_LAYER', true);
  return {
    enabled,
    recoveryMode,
    sensitiveActionsEnabled: enabled && !recoveryMode && envFlag('AESTER_SENSITIVE_ACTIONS_ENABLED', true),
    n8nProtected: envFlag('AESTER_N8N_SECURITY', true),
    pathGuardEnabled: envFlag('AESTER_PATH_GUARD', true),
    secretGuardEnabled: envFlag('AESTER_SECRET_GUARD', true),
    promptGuardEnabled: envFlag('AESTER_PROMPT_GUARD', true),
    rateLimiterEnabled: envFlag('AESTER_RATE_LIMITER', true),
  };
}

export function permissionForAction(action = '') {
  return ACTION_PERMISSIONS[String(action || '').trim()] || { level: 4, risk: 'unknown_action' };
}

export function decisionForLevel(level, config = securityConfig(), confirmed = false) {
  if (!config.enabled) return 'allow';
  if (config.recoveryMode && level > 0) return 'deny';
  if (level >= 4) return 'deny';
  if (!config.sensitiveActionsEnabled && level >= 2) return 'deny';
  if (level >= 2 && !confirmed) return 'ask_confirmation';
  return 'allow';
}

export function confirmationMessage(level, risk = 'accion sensible') {
  if (level >= 3) return 'Esto puede modificar archivos o configuracion. Necesito una confirmacion explicita antes de hacerlo.';
  if (level >= 2) return 'Esto puede tocar datos, archivos o servicios externos. Confirma explicitamente si quieres que lo haga.';
  return '';
}
