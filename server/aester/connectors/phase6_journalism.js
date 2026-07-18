import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.m4a', '.mp4', '.ogg', '.flac', '.webm']);

function fold(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function clean(value = '', max = 2000) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function tasksFile() {
  return path.resolve(process.env.AESTER_PHASE6_TASKS_FILE || path.join(ROOT, 'tasks.json'));
}

async function readTasks() {
  try {
    const parsed = JSON.parse(await readFile(tasksFile(), 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeTasks(tasks) {
  const target = tasksFile();
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(tasks, null, 2)}\n`, 'utf8');
  await rename(temporary, target);
}

export async function listJournalismTasks({ status = 'pending', limit = 50 } = {}) {
  const tasks = await readTasks();
  const normalizedStatus = fold(status);
  const filtered = tasks.filter((task) => normalizedStatus === 'all' || fold(task.status || 'pending') === normalizedStatus);
  return {
    ok: true,
    provider: 'local_mirror',
    cloud_provider: 'google_tasks',
    cloud_sync: 'pending_google_tasks_oauth',
    count: Math.min(filtered.length, Math.max(1, Number(limit) || 50)),
    tasks: filtered.slice(0, Math.max(1, Math.min(100, Number(limit) || 50))),
  };
}

export async function addJournalismTask({ title = '', description = '', priority = 'medium', due = null, tags = [] } = {}) {
  const safeTitle = clean(title, 180);
  if (!safeTitle) throw new Error('task_title_required');
  const tasks = await readTasks();
  const now = Date.now();
  const task = {
    id: `phase6_${randomUUID()}`,
    title: safeTitle,
    description: clean(description, 1000),
    status: 'pending',
    priority: clean(priority, 30) || 'medium',
    tags: Array.isArray(tags) ? tags.map((tag) => clean(tag, 60)).filter(Boolean).slice(0, 12) : [],
    schedule: due ? clean(due, 120) : null,
    createdAt: now,
    updatedAt: now,
    source: 'aester_phase6',
  };
  tasks.unshift(task);
  await writeTasks(tasks);
  return {
    ok: true,
    provider: 'local_mirror',
    cloud_provider: 'google_tasks',
    cloud_sync: 'pending_google_tasks_oauth',
    task,
  };
}

function decodeXml(value = '') {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function xmlField(block, names) {
  for (const name of names) {
    const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
    if (match) return decodeXml(match[1]);
  }
  return '';
}

export function parseRss(xml = '', source = '') {
  const blocks = String(xml || '').match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  return blocks.slice(0, 200).map((block) => ({
    title: xmlField(block, ['title']),
    description: xmlField(block, ['description', 'summary', 'content']),
    link: xmlField(block, ['link']) || (block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] || ''),
    published: xmlField(block, ['pubDate', 'published', 'updated']),
    source,
  }));
}

export async function filterRssAlerts({ items = [], urls = [], keywords = [], limit = 25 } = {}) {
  const configuredKeywords = (Array.isArray(keywords) ? keywords : String(keywords).split(','))
    .map(fold)
    .filter(Boolean);
  let candidates = Array.isArray(items) ? [...items] : [];
  for (const url of Array.isArray(urls) ? urls.slice(0, 10) : []) {
    const response = await fetch(String(url), { headers: { 'user-agent': 'Aester/Phase6 RSS Monitor' }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`rss_http_${response.status}`);
    candidates.push(...parseRss(await response.text(), String(url)));
  }
  const alerts = candidates.filter((item) => {
    const haystack = fold(`${item.title || ''} ${item.description || ''}`);
    return configuredKeywords.length === 0 || configuredKeywords.some((keyword) => haystack.includes(keyword));
  }).slice(0, Math.max(1, Math.min(100, Number(limit) || 25)));
  return {
    ok: true,
    provider: 'rss_local_filter',
    input_count: candidates.length,
    keywords: configuredKeywords,
    alert_count: alerts.length,
    alerts,
    telegram_delivery: 'workflow_managed_not_sent_by_read_tool',
  };
}

function allowedAudioRoots() {
  const configured = String(process.env.AESTER_PHASE6_AUDIO_ROOTS || '').split(path.delimiter).filter(Boolean);
  return [ROOT, path.join(os.homedir(), 'Documents'), path.join(os.homedir(), 'Downloads'), path.join(os.homedir(), 'Desktop'), ...configured]
    .map((entry) => path.resolve(entry));
}

function isInside(candidate, root) {
  const relative = path.relative(root.toLowerCase(), candidate.toLowerCase());
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export async function transcribeInterview({ audio_path: audioPath = '' } = {}) {
  const resolved = path.resolve(String(audioPath || ''));
  if (!AUDIO_EXTENSIONS.has(path.extname(resolved).toLowerCase())) throw new Error('unsupported_audio_extension');
  if (!allowedAudioRoots().some((root) => isInside(resolved, root))) throw new Error('audio_path_outside_allowed_roots');
  await access(resolved);
  const python = process.env.AESTER_PHASE6_TRANSCRIBE_PYTHON || 'C:\\Python311\\python.exe';
  const script = path.join(ROOT, 'scripts', 'transcribe_interview.py');
  const output = await new Promise((resolve, reject) => {
    const child = spawn(python, [script, resolved], {
      cwd: ROOT,
      windowsHide: true,
      env: { ...process.env, AESTER_WHISPER_PRELOAD: '0', PYTHONUTF8: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('interview_transcription_timeout'));
    }, 120000);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(clean(stderr || stdout || `transcriber_exit_${code}`, 500)));
      try {
        const line = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
        resolve(JSON.parse(line));
      } catch (error) {
        reject(new Error(`invalid_transcriber_output:${error.message}`));
      }
    });
  });
  return { ...output, tool: 'journalism.transcribe_interview' };
}

function normalizedHtml(value = '') {
  return String(value || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashContent(value = '') {
  return createHash('sha256').update(normalizedHtml(value), 'utf8').digest('hex');
}

export async function checkPageChange({ url = '', previous_content = '', previous_hash = '', current_content = '' } = {}) {
  let current = String(current_content || '');
  if (!current && url) {
    const response = await fetch(String(url), { headers: { 'user-agent': 'Aester/Phase6 Page Watch' }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`page_http_${response.status}`);
    current = await response.text();
  }
  if (!current) throw new Error('current_content_or_url_required');
  const currentHash = hashContent(current);
  const priorHash = String(previous_hash || '') || (previous_content ? hashContent(previous_content) : '');
  return {
    ok: true,
    provider: 'local_html_hash',
    url: clean(url, 1000),
    previous_hash: priorHash || null,
    current_hash: currentHash,
    changed: Boolean(priorHash && priorHash !== currentHash),
    baseline_required: !priorHash,
    content_persisted: false,
  };
}

export function journalismArchiveStatus() {
  return {
    ok: false,
    status: 'pending_user_choice',
    choices: ['notion', 'obsidian'],
    reason: 'El prompt exige elección explícita del usuario antes de implementar el archivo de fichas.',
    data_written: false,
  };
}

function extractTaskTitle(message = '') {
  return clean(String(message).replace(/^.*?\b(?:pendiente|tarea)\b\s*(?:que|:|-)?\s*/i, ''), 180);
}

export function routePhase6Command(message = '', input = {}) {
  const text = fold(message);
  if (/\b(transcrib|desgrab)/.test(text)) return { action: 'journalism.transcribe_interview', arguments: { audio_path: input.audio_path || '' } };
  if (/\b(agrega|anota|crea|crear)\b.*\b(pendiente|tarea)\b/.test(text)) {
    return { action: 'journalism.tasks.add', arguments: { title: input.title || extractTaskTitle(message), ...input } };
  }
  if (/\b(pendientes|tareas)\b/.test(text)) return { action: 'journalism.tasks.list', arguments: input };
  if (/\b(rss|monitorea.*noticias|alertas.*noticias|fuentes.*noticias)\b/.test(text)) return { action: 'journalism.rss.filter', arguments: input };
  if (/\b(cambio|cambios|cambio|vigila|monitorea)\b.*\b(pagina|web|sitio)\b/.test(text)) return { action: 'journalism.page_change.check', arguments: input };
  if (/\b(notion|obsidian|ficha|fichas periodisticas)\b/.test(text)) return { action: 'journalism.archive.preference_required', arguments: {} };
  return null;
}

export const phase6ToolDefinitions = Object.freeze([
  {
    action: 'journalism.tasks.list',
    description: 'Lista pendientes periodísticos/universitarios desde el espejo local preparado para Google Tasks.',
    expected_parameters: { status: 'pending|all', limit: 'number' },
    risk_level: 'reading', autonomy_level: 1, timeout_ms: 5000, local: true, handler: listJournalismTasks,
  },
  {
    action: 'journalism.tasks.add',
    description: 'Agrega un pendiente al espejo local; sincronización Google Tasks queda pendiente de OAuth.',
    expected_parameters: { title: 'string', description: 'string?', priority: 'string?', due: 'string?' },
    risk_level: 'writing', autonomy_level: 3, timeout_ms: 5000, local: true, handler: addJournalismTask,
  },
  {
    action: 'journalism.rss.filter',
    description: 'Lee RSS y filtra noticias por palabras clave sin enviar mensajes por sí sola.',
    expected_parameters: { urls: 'string[]?', items: 'object[]?', keywords: 'string[]' },
    risk_level: 'reading', autonomy_level: 1, timeout_ms: 30000, local: true, handler: filterRssAlerts,
  },
  {
    action: 'journalism.transcribe_interview',
    description: 'Transcribe audio local de entrevista con faster-whisper base sin copiar ni borrar el archivo.',
    expected_parameters: { audio_path: 'string' },
    risk_level: 'reading', autonomy_level: 1, timeout_ms: 120000, local: true, handler: transcribeInterview,
  },
  {
    action: 'journalism.archive.preference_required',
    description: 'Informa que falta elegir Notion u Obsidian; no escribe datos.',
    expected_parameters: {},
    risk_level: 'reading', autonomy_level: 1, timeout_ms: 1000, local: true, handler: journalismArchiveStatus,
  },
  {
    action: 'journalism.page_change.check',
    description: 'Compara HTML o hashes de una página sin persistir su contenido.',
    expected_parameters: { url: 'string?', previous_content: 'string?', previous_hash: 'string?', current_content: 'string?' },
    risk_level: 'reading', autonomy_level: 1, timeout_ms: 30000, local: true, handler: checkPageChange,
  },
]);
