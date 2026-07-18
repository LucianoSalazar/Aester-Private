import { mkdir, readFile, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { rememberPreference } from './memory.js';
import { guardAction, guardResponse, safePublicText } from './security/security_manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const STORE_FILE = path.join(ROOT, 'data', 'aester', 'automations.json');

function automation(id, name, description, category, actionType, extra = {}) {
  return {
    id,
    name,
    description,
    category,
    action_type: actionType,
    requires: extra.requires || [],
    default_payload: extra.default_payload || {},
    safe: extra.safe ?? true,
    enabled: extra.enabled ?? false,
    schedule_hint: extra.schedule_hint || 'manual',
  };
}

export const AUTOMATION_DEFINITIONS = [
  automation('recordatorio_simple', 'Recordatorio simple', 'Guarda un recordatorio puntual dentro de Aester.', 'Recordatorios', 'memory_add', { default_payload: { category: 'recordatorios' } }),
  automation('planificador_dia', 'Planificador del dia', 'Crea una nota de plan diario usando contexto y memoria.', 'Planificacion', 'memory_add', { default_payload: { category: 'planificacion' } }),
  automation('planificador_estudio', 'Planificador de estudio', 'Organiza sesiones de estudio y prioridades academicas.', 'Estudio', 'memory_add', { default_payload: { category: 'estudio' } }),
  automation('tareas_pendientes_diarias', 'Tareas pendientes diarias', 'Prepara una vista diaria de tareas pendientes.', 'Productividad', 'tasks_report', { schedule_hint: 'daily' }),
  automation('correo_borrador_formal', 'Correo formal seguro', 'Prepara un borrador en Gmail Web sin enviarlo automaticamente.', 'Correos', 'email_draft', { safe: false }),
  automation('drive_guardar_texto', 'Guardar texto en Drive local', 'Guarda texto si existe GOOGLE_DRIVE_LOCAL_PATH.', 'Drive', 'drive_save', { requires: ['GOOGLE_DRIVE_LOCAL_PATH'] }),
  automation('drive_exportar_memoria', 'Exportar memoria a Drive', 'Exporta recuerdos importantes a JSON local/Drive.', 'Drive', 'memory_export', { requires: ['GOOGLE_DRIVE_LOCAL_PATH'] }),
  automation('resumen_noticias_chile', 'Noticias Chile', 'Prepara busquedas de noticias de Chile.', 'Noticias', 'web_search', { schedule_hint: 'weekly', default_payload: { query: 'noticias Chile semana' } }),
  automation('resumen_noticias_ia', 'Noticias IA', 'Prepara busquedas semanales de inteligencia artificial.', 'Noticias', 'web_search', { schedule_hint: 'weekly', default_payload: { query: 'inteligencia artificial noticias semana' } }),
  automation('busqueda_papers_semanal', 'Busqueda semanal de papers', 'Abre busquedas academicas preparadas.', 'Investigacion', 'paper_search', { schedule_hint: 'weekly' }),
  automation('abrir_playlist_estudio', 'Playlist de estudio', 'Prepara musica para estudiar.', 'Musica', 'music_open', { default_payload: { query: 'playlist para estudiar concentracion' } }),
  automation('abrir_gmail', 'Abrir Gmail', 'Abre Gmail Web.', 'Web', 'open_url', { default_payload: { url: 'https://mail.google.com/' } }),
  automation('abrir_google_drive', 'Abrir Google Drive', 'Abre Google Drive.', 'Web', 'open_url', { default_payload: { url: 'https://drive.google.com/' } }),
  automation('reporte_estado_aester', 'Reporte de estado de Aester', 'Genera reporte local de estado y configuracion.', 'Sistema', 'status_report'),
  automation('backup_memoria_local', 'Backup memoria local', 'Prepara copia de memoria local.', 'Sistema', 'memory_backup'),
  automation('importar_texto_a_memoria', 'Importar texto a memoria', 'Guarda texto directamente en memoria.', 'Memoria', 'memory_add'),
];

function configured(name) {
  return Boolean(process.env[name]?.trim());
}

function statusFor(defn) {
  const missing = (defn.requires || []).filter((name) => !configured(name));
  if (missing.length) return { status: 'requiere_configuracion', requires_config: true, missing };
  if (['email_draft'].includes(defn.action_type)) return { status: 'funciona_con_borrador_web', requires_config: false, missing: [] };
  return { status: 'funciona', requires_config: false, missing: [] };
}

async function loadStore() {
  await mkdir(path.dirname(STORE_FILE), { recursive: true });
  if (!existsSync(STORE_FILE)) return { state: {}, custom: [], history: [] };
  try {
    return JSON.parse(await readFile(STORE_FILE, 'utf8'));
  } catch {
    return { state: {}, custom: [], history: [] };
  }
}

async function saveStore(store) {
  await mkdir(path.dirname(STORE_FILE), { recursive: true });
  await writeFile(STORE_FILE, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

export async function listAutomations() {
  const store = await loadStore();
  const items = AUTOMATION_DEFINITIONS.map((defn) => {
    const state = store.state?.[defn.id] || {};
    return { ...defn, ...statusFor(defn), enabled: state.enabled ?? defn.enabled, schedule: state.schedule || defn.schedule_hint, config: state.config || {} };
  });
  const stats = automationStats(items, store);
  return { items, custom: store.custom || [], stats };
}

function automationStats(items, store) {
  return {
    ok: true,
    automations_total: items.length + (store.custom || []).length,
    automations_active: items.filter((item) => item.enabled).length + (store.custom || []).filter((item) => item.enabled).length,
    automations_requiring_config: items.filter((item) => item.requires_config).length,
    functional_now: items.filter((item) => !item.requires_config).length,
    custom: (store.custom || []).length,
    history: (store.history || []).length,
    scheduler_running: false,
    scheduler_note: 'Scheduler local preparado; ejecucion manual activa en esta version.',
  };
}

export async function setAutomationEnabled(id, enabled, schedule = '') {
  const store = await loadStore();
  store.state ||= {};
  store.state[id] = { ...(store.state[id] || {}), enabled: Boolean(enabled), schedule: schedule || store.state[id]?.schedule || '', updated_at: new Date().toISOString() };
  await saveStore(store);
  return store.state[id];
}

export async function createCustomAutomation({ name, description = '', trigger_text = '', action_type = 'memory_add', payload = {} }) {
  const store = await loadStore();
  store.custom ||= [];
  const item = {
    id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: safePublicText(name || 'Automatizacion personalizada', 120),
    description: safePublicText(description, 500),
    category: 'Personalizada',
    trigger_text: safePublicText(trigger_text, 300),
    action_type: safePublicText(action_type, 80),
    payload: sanitizePayload(payload),
    enabled: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  store.custom.unshift(item);
  store.history ||= [];
  store.history.unshift({ automation_id: item.id, status: 'created', message: 'Automatizacion personalizada creada', created_at: new Date().toISOString(), result: item });
  await saveStore(store);
  return item;
}

export async function runAutomation(id, payload = {}, confirmed = false) {
  const store = await loadStore();
  const listed = await listAutomations();
  const defn = [...listed.items, ...(listed.custom || [])].find((item) => item.id === id);
  let result;
  if (!defn) {
    result = { ok: false, status: 'not_found', message: `Automatizacion no encontrada: ${id}`, actions: [] };
  } else if (defn.requires_config) {
    result = { ok: false, status: 'requires_config', message: `${defn.name} requiere configuracion: ${(defn.missing || defn.requires || []).join(', ')}`, actions: [] };
  } else if (defn.safe === false && !confirmed) {
    result = { ok: false, status: 'pending_confirmation', requires_confirmation: true, message: `${defn.name} es sensible. No lo ejecuto sin confirmacion explicita.`, actions: [] };
  } else {
    const guard = await guardAction({
      kind: routeKindForAutomation(defn.action_type),
      payload: defn.name,
      data: { payload, confirmed },
      confirmed,
    }, { module: 'automations', confirmed });
    if (guard.decision === 'deny' || guard.decision === 'ask_confirmation') {
      const guarded = guardResponse(guard);
      result = { ...guarded, status: guarded.requires_confirmation ? 'pending_confirmation' : 'blocked', actions: [] };
    } else {
    result = await executeAutomation(defn, { ...(defn.default_payload || defn.payload || {}), ...(payload || {}) });
    }
  }
  store.history ||= [];
  store.history.unshift({ automation_id: id, status: result.status || 'unknown', message: result.message || '', created_at: new Date().toISOString(), result });
  store.history = store.history.slice(0, 120);
  await saveStore(store);
  return result;
}

function routeKindForAutomation(actionType = '') {
  const map = {
    memory_add: 'memory_remember',
    email_draft: 'email_draft',
    drive_save: 'create_word_document',
    memory_export: 'create_word_document',
    web_search: 'search_web',
    paper_search: 'search_scientific_paper',
    music_open: 'music_open',
    open_url: 'open_url',
    status_report: 'system_status',
    memory_backup: 'create_word_document',
  };
  return map[actionType] || 'n8n_action';
}

function sanitizePayload(payload = {}) {
  if (typeof payload === 'string') return safePublicText(payload, 1000);
  if (Array.isArray(payload)) return payload.slice(0, 20).map(sanitizePayload);
  if (payload && typeof payload === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(payload)) out[key] = sanitizePayload(value);
    return out;
  }
  return payload;
}

async function executeAutomation(defn, payload) {
  if (defn.action_type === 'memory_add') {
    const text = payload.text || payload.content || `${defn.name}: ${defn.description}`;
    await rememberPreference(`[${payload.category || 'automatizaciones'}] ${text}`);
    return { ok: true, status: 'success', message: 'Guarde el texto en memoria.', actions: [] };
  }
  if (defn.action_type === 'open_url') return { ok: true, status: 'success', message: `Enlace listo: ${payload.url}`, actions: [{ type: 'open_url', url: payload.url }] };
  if (defn.action_type === 'email_draft') return { ok: true, status: 'success', message: 'Borrador seguro preparado; Aester no envia automaticamente.', actions: [{ type: 'open_url', url: 'https://mail.google.com/mail/?view=cm&fs=1' }] };
  if (defn.action_type === 'web_search') {
    const query = encodeURIComponent(payload.query || defn.name);
    return { ok: true, status: 'success', message: `Busqueda preparada: ${payload.query || defn.name}`, actions: [{ type: 'open_url', url: `https://www.google.com/search?q=${query}` }] };
  }
  if (defn.action_type === 'paper_search') {
    const query = encodeURIComponent(payload.query || 'tema academico');
    return { ok: true, status: 'success', message: 'Busqueda academica preparada.', actions: [{ type: 'open_url', url: `https://scholar.google.com/scholar?q=${query}` }] };
  }
  if (defn.action_type === 'music_open') {
    const query = encodeURIComponent(payload.query || 'playlist para estudiar');
    return { ok: true, status: 'success', message: 'Musica preparada.', actions: [{ type: 'open_url', url: `https://music.youtube.com/search?q=${query}` }] };
  }
  if (defn.action_type === 'status_report') return { ok: true, status: 'success', message: 'Aester activo: memoria local, Ollama opcional, herramientas seguras y Automation Core migrado.', actions: [] };
  return { ok: true, status: 'pending', message: `${defn.name} quedo registrada; accion ${defn.action_type} preparada para completar integracion.`, actions: [] };
}

export async function automationHistory(limit = 80) {
  const store = await loadStore();
  return { items: (store.history || []).slice(0, limit) };
}
