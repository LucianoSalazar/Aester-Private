import { mkdir, readFile, readdir, rename, stat, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const DATA_ROOT = path.join(ROOT, 'data', 'aester', 'google_workspace');
const KNOWLEDGE_ROOT = path.join(DATA_ROOT, 'Aester Knowledge Center');

const KNOWLEDGE_FOLDERS = [
  ['00_Inbox', 'Archivos recibidos o pendientes de clasificar.'],
  ['01_Memory', 'Memoria documental de Aester.'],
  ['02_Knowledge', 'Notas, aprendizajes, indices y documentacion importante.'],
  ['03_Sources', 'Fuentes periodisticas, links, PDFs y evidencia.'],
  ['04_Journalism', 'Noticias, reportajes, pautas, minutas y entrevistas.'],
  ['05_Generated_Docs', 'Documentos creados o preparados por Aester.'],
  ['06_Downloads', 'Archivos descargados o generados desde busquedas.'],
  ['07_Finance', 'Exportaciones y resumenes de Aester Finance.'],
  ['08_Calendar', 'Planes, horarios, rutinas y agenda exportada.'],
  ['09_Gmail_Drafts_Metadata', 'Metadatos seguros de borradores Gmail.'],
  ['10_Backups', 'Backups utiles de Aester.'],
  ['99_Logs', 'Registros no sensibles de acciones.'],
];

const INDEX_JSON = path.join(KNOWLEDGE_ROOT, '02_Knowledge', 'aester_knowledge_index.json');
const INDEX_MD = path.join(KNOWLEDGE_ROOT, '02_Knowledge', 'Aester Knowledge Index.md');
const CALENDAR_STORE = path.join(KNOWLEDGE_ROOT, '08_Calendar', 'aester_calendar_events.json');

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanText(value = '', max = 3000) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function safeFilename(value = 'aester-note') {
  return cleanText(value, 90)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/[^a-zA-Z0-9._ -]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'aester-note';
}

function todayLabel(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function nowIso() {
  return new Date().toISOString();
}

function folderPath(name) {
  return path.join(KNOWLEDGE_ROOT, name);
}

function extractAfterColon(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text.includes(':')) return text;
  return text.split(':').slice(1).join(':').trim();
}

function extractTopic(rawText = '', fallback = 'Tema Aester') {
  const text = cleanText(rawText, 400);
  const sobre = text.match(/\bsobre\s+(.+)$/i);
  if (sobre) return cleanText(sobre[1], 120);
  const de = text.match(/\bde\s+(.+)$/i);
  if (de) return cleanText(de[1], 120);
  return cleanText(text
    .replace(/\b(aester|guarda|guardar|busca|buscar|crea|crear|google docs|docs|drive|memoria|conocimiento|fuente|fuentes|agenda|calendario|evento|trabajar|reportaje|noticia|pauta|sobre|esto|en|tu|mi|un|una|el|la|los|las|para|quiero verlo mientras escribes|paso a paso)\b/gi, ' '), 120)
    .replace(/\s+/g, ' ')
    .trim() || fallback;
}

function inferTags(text = '') {
  const words = fold(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 5 && !['aester', 'google', 'drive', 'docs', 'sobre', 'guardar', 'busca', 'crear', 'noticia', 'reportaje'].includes(word));
  return [...new Set(words)].slice(0, 8);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return fallback;
  }
}

async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(temp, file);
  return data;
}

async function renderIndexMarkdown(index) {
  const entries = Array.isArray(index.entries) ? index.entries : [];
  const lines = [
    '# Aester Knowledge Index',
    '',
    `Actualizado: ${index.updatedAt || nowIso()}`,
    '',
    `Total de entradas: ${entries.length}`,
    '',
  ];

  for (const entry of entries.slice().reverse()) {
    lines.push(`## ${entry.title || 'Sin titulo'}`);
    lines.push('');
    lines.push(`- Tipo: ${entry.type || 'note'}`);
    lines.push(`- Fecha: ${entry.createdAt || ''}`);
    lines.push(`- Fuente: ${entry.source || 'aester'}`);
    if (entry.tags?.length) lines.push(`- Tags: ${entry.tags.join(', ')}`);
    if (entry.path) lines.push(`- Archivo local: ${entry.path}`);
    if (entry.url) lines.push(`- URL: ${entry.url}`);
    if (entry.summary) lines.push(`- Resumen: ${entry.summary}`);
    lines.push('');
  }

  await writeFile(INDEX_MD, `${lines.join('\n')}\n`, 'utf8');
}

export async function ensureKnowledgeRoot() {
  await mkdir(KNOWLEDGE_ROOT, { recursive: true });
  for (const [name] of KNOWLEDGE_FOLDERS) await mkdir(folderPath(name), { recursive: true });

  const index = await readJson(INDEX_JSON, {
    ok: true,
    owner: 'local-user',
    rootName: 'Aester Knowledge Center',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    entries: [],
  });

  if (!Array.isArray(index.entries)) index.entries = [];
  index.updatedAt = index.updatedAt || nowIso();
  await writeJsonAtomic(INDEX_JSON, index);
  await renderIndexMarkdown(index);

  const readme = path.join(KNOWLEDGE_ROOT, 'README.md');
  try {
    await stat(readme);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    const descriptions = KNOWLEDGE_FOLDERS.map(([name, description]) => `- ${name}: ${description}`).join('\n');
    await writeFile(readme, `# Aester Knowledge Center\n\n${descriptions}\n`, 'utf8');
  }

  return {
    ok: true,
    root: KNOWLEDGE_ROOT,
    folders: KNOWLEDGE_FOLDERS.map(([name]) => path.join(KNOWLEDGE_ROOT, name)),
    indexJson: INDEX_JSON,
    indexMarkdown: INDEX_MD,
    entries: index.entries.length,
  };
}

export async function updateKnowledgeIndex(entry = {}) {
  await ensureKnowledgeRoot();
  const index = await readJson(INDEX_JSON, { owner: 'local-user', entries: [] });
  const now = nowIso();
  const next = {
    id: entry.id || randomUUID(),
    title: cleanText(entry.title || 'Nota Aester', 180),
    type: entry.type || 'note',
    driveFileId: entry.driveFileId || '',
    url: entry.url || '',
    path: entry.path || '',
    tags: Array.isArray(entry.tags) ? entry.tags.slice(0, 12) : inferTags(`${entry.title || ''} ${entry.summary || ''}`),
    summary: cleanText(entry.summary || '', 600),
    createdAt: entry.createdAt || now,
    updatedAt: now,
    source: entry.source || 'telegram',
    owner: 'local-user',
    sync: {
      provider: 'google_drive',
      state: entry.syncState || 'local_mirror_pending_n8n_sync',
    },
  };

  const entries = Array.isArray(index.entries) ? index.entries : [];
  const existing = entries.findIndex((item) => item.id === next.id);
  if (existing >= 0) entries[existing] = { ...entries[existing], ...next };
  else entries.push(next);
  index.entries = entries;
  index.updatedAt = now;
  await writeJsonAtomic(INDEX_JSON, index);
  await renderIndexMarkdown(index);
  return next;
}

export async function saveKnowledgeNote({
  rawText = '',
  title = '',
  type = 'note',
  folder = '02_Knowledge',
  source = 'telegram',
  summary = '',
  body = '',
  tags = [],
} = {}) {
  await ensureKnowledgeRoot();
  const content = cleanText(body || extractAfterColon(rawText) || rawText, 5000);
  const resolvedTitle = cleanText(title || extractTopic(rawText, 'Nota Aester'), 140);
  if (!content) {
    return { ok: false, message: 'No encontre contenido para guardar en el Knowledge Center.' };
  }

  const id = randomUUID();
  const file = path.join(folderPath(folder), `${todayLabel()}-${safeFilename(resolvedTitle)}-${id.slice(0, 8)}.md`);
  const md = [
    `# ${resolvedTitle}`,
    '',
    `Fecha: ${nowIso()}`,
    `Tipo: ${type}`,
    `Fuente: ${source}`,
    '',
    '## Contenido',
    '',
    content,
    '',
  ].join('\n');
  await writeFile(file, md, 'utf8');

  const entry = await updateKnowledgeIndex({
    id,
    title: resolvedTitle,
    type,
    path: file,
    tags: tags.length ? tags : inferTags(`${resolvedTitle} ${content}`),
    summary: summary || content.slice(0, 260),
    source,
  });

  return { ok: true, entry, path: file };
}

export async function saveMemoryToDrive(rawText = '', source = 'telegram') {
  return saveKnowledgeNote({
    rawText,
    type: 'memory',
    folder: '01_Memory',
    source,
    title: extractTopic(rawText, 'Memoria documental'),
  });
}

export async function saveSourceToDrive(rawText = '', source = 'telegram') {
  return saveKnowledgeNote({
    rawText,
    type: 'source',
    folder: '03_Sources',
    source,
    title: extractTopic(rawText, 'Fuente guardada'),
  });
}

export async function saveDownloadedFileMetadata(metadata = {}) {
  return saveKnowledgeNote({
    rawText: metadata.description || metadata.url || metadata.name || 'Archivo descargado',
    type: 'download',
    folder: '06_Downloads',
    source: metadata.source || 'web_search',
    title: metadata.name || metadata.title || 'Descarga Aester',
    body: [
      metadata.url ? `URL: ${metadata.url}` : '',
      metadata.description || metadata.summary || '',
    ].filter(Boolean).join('\n\n'),
  });
}

export async function searchKnowledgeCenter(query = '', limit = 8) {
  await ensureKnowledgeRoot();
  const normalized = fold(query).replace(/\b(aester|busca|buscar|conocimiento|memoria|drive|en|tu|mi|sobre)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const index = await readJson(INDEX_JSON, { entries: [] });
  const terms = normalized.split(/\s+/).filter(Boolean);
  const entries = Array.isArray(index.entries) ? index.entries : [];
  const scored = entries.map((entry) => {
    const haystack = fold(`${entry.title || ''} ${entry.summary || ''} ${(entry.tags || []).join(' ')}`);
    const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
    return { entry, score };
  }).filter((item) => item.score > 0 || !terms.length);
  scored.sort((a, b) => b.score - a.score || String(b.entry.createdAt || '').localeCompare(String(a.entry.createdAt || '')));
  return {
    ok: true,
    query: normalized,
    matches: scored.slice(0, limit).map((item) => item.entry),
    indexJson: INDEX_JSON,
  };
}

function docTemplate(mode, topic) {
  const title = topic || 'Tema por definir';
  const sections = {
    news_draft: ['Titulo tentativo', 'Bajada', 'Lead', 'Contexto', 'Datos principales', 'Fuentes', 'Preguntas pendientes', 'Proximos pasos'],
    report_draft: ['Hipotesis de trabajo', 'Escena inicial', 'Contexto', 'Evidencia', 'Voces necesarias', 'Estructura narrativa', 'Pendientes'],
    outline: ['Objetivo', 'Angulo', 'Estructura', 'Fuentes', 'Preguntas', 'Checklist'],
    interview_questions: ['Objetivo de entrevista', 'Preguntas principales', 'Preguntas de seguimiento', 'Datos a verificar'],
    source_summary: ['Fuente', 'Resumen', 'Datos utiles', 'Citas o puntos a verificar', 'Uso posible'],
    class_summary: ['Tema', 'Ideas clave', 'Conceptos', 'Aplicacion', 'Pendientes'],
    email_brief: ['Destinatario', 'Objetivo', 'Puntos clave', 'Borrador'],
    article_revision: ['Diagnostico', 'Cambios sugeridos', 'Titular', 'Lead', 'Edicion de estilo'],
  };
  return [
    `# ${title}`,
    '',
    `Modo: ${mode}`,
    `Creado: ${nowIso()}`,
    '',
    ...(sections[mode] || sections.news_draft).flatMap((section) => [`## ${section}`, '', 'Pendiente.', '']),
  ].join('\n');
}

export function inferDocMode(rawText = '', fallback = 'news_draft') {
  const text = fold(rawText);
  if (/\b(reportaje|cronica|largo)\b/.test(text)) return 'report_draft';
  if (/\b(pauta|estructura|outline)\b/.test(text)) return 'outline';
  if (/\b(entrevista|preguntas)\b/.test(text)) return 'interview_questions';
  if (/\b(resumen de fuente|resume fuente|source)\b/.test(text)) return 'source_summary';
  if (/\b(clase|universidad|apuntes)\b/.test(text)) return 'class_summary';
  if (/\b(correo|email|mail)\b/.test(text)) return 'email_brief';
  if (/\b(revisa|revision|editar|pulir)\b/.test(text)) return 'article_revision';
  return fallback;
}

export async function createLiveDoc({ rawText = '', title = '', mode = '', source = 'telegram', body = '' } = {}) {
  await ensureKnowledgeRoot();
  const topic = extractTopic(rawText, 'Documento Aester');
  const docMode = normalizeDocMode(mode || inferDocMode(rawText));
  const resolvedTitle = cleanText(title || `${topic} - ${docMode}`, 140);
  const id = randomUUID();
  const file = path.join(folderPath('05_Generated_Docs'), `${todayLabel()}-${safeFilename(resolvedTitle)}-${id.slice(0, 8)}.md`);
  const phaseLines = [
    docTemplate(docMode, resolvedTitle),
    body ? ['## Base entregada', '', body, ''].join('\n') : '',
    '## Fases de escritura',
    '',
    '- Fase 1: estructura creada.',
    '- Fase 2: titulo, bajada y lead preparados.',
    '- Fase 3: contexto y datos pendientes de completar.',
    '- Fase 4: fuentes y preguntas pendientes agregadas.',
    '- Fase 5: falta confirmacion del usuario para pulir/cerrar.',
    '',
  ].filter(Boolean).join('\n');

  await writeFile(file, phaseLines, 'utf8');
  const entry = await updateKnowledgeIndex({
    id,
    title: resolvedTitle,
    type: 'doc',
    path: file,
    tags: inferTags(`${resolvedTitle} ${rawText}`),
    summary: `Documento vivo preparado en modo ${docMode}.`,
    source,
  });

  return {
    ok: true,
    entry,
    path: file,
    localLink: file,
    mode: docMode,
    phases: ['estructura', 'lead', 'contexto', 'fuentes', 'confirmacion'],
  };
}

function normalizeDocMode(mode = '') {
  const normalized = fold(mode);
  if (normalized.includes('report')) return 'report_draft';
  if (normalized.includes('outline') || normalized.includes('pauta')) return 'outline';
  if (normalized.includes('interview') || normalized.includes('entrevista')) return 'interview_questions';
  if (normalized.includes('source')) return 'source_summary';
  if (normalized.includes('class') || normalized.includes('minuta')) return 'class_summary';
  if (normalized.includes('email')) return 'email_brief';
  if (normalized.includes('revision')) return 'article_revision';
  return 'news_draft';
}

async function readCalendarStore() {
  return readJson(CALENDAR_STORE, { owner: 'local-user', events: [], updatedAt: nowIso() });
}

async function writeCalendarStore(store) {
  store.updatedAt = nowIso();
  return writeJsonAtomic(CALENDAR_STORE, store);
}

function localDateFromPhrase(rawText = '') {
  const text = fold(rawText);
  const base = new Date();
  if (text.includes('manana')) base.setDate(base.getDate() + 1);
  return todayLabel(base);
}

function calendarTitle(rawText = '') {
  return cleanText(String(rawText || '')
    .replace(/\b(aester|agenda|agendar|programa|programar|crea|crear|evento|calendario|calendar|recuerdame|recordatorio|para|el|la|los|las|un|una)\b/gi, ' ')
    .replace(/\b(hoy|manana|mañana|esta semana|semana)\b/gi, ' ')
    .replace(/\b(a\s+las|las)\s+\d{1,2}(?::\d{2})?\s*(am|pm)?\b/gi, ' ')
    .replace(/\ba\s+\d{1,2}(?::\d{2})?\s*(am|pm)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, ''), 140) || 'Bloque de trabajo';
}

function extractTime(rawText = '') {
  const match = String(rawText || '').match(/\b(?:a\s+las\s+|las\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const minutes = match[2] || '00';
  const suffix = fold(match[3] || '');
  if (suffix === 'pm' && hour < 12) hour += 12;
  if (suffix === 'am' && hour === 12) hour = 0;
  if (hour > 23) return '';
  return `${String(hour).padStart(2, '0')}:${minutes}`;
}

function isCalendarRead(rawText = '') {
  return /\b(que tengo|agenda de|calendario de|mi agenda|hoy|manana|semana)\b/.test(fold(rawText));
}

function isWeeklyPlan(rawText = '') {
  return /\b(plan semanal|organizame|organiza|esta semana|por fases)\b/.test(fold(rawText));
}

export async function handleCalendarIntent(rawText = '', source = 'telegram') {
  await ensureKnowledgeRoot();
  const text = fold(rawText);
  const store = await readCalendarStore();
  const date = localDateFromPhrase(rawText);

  if (isWeeklyPlan(rawText)) {
    const topic = extractTopic(rawText, 'trabajo importante');
    const plan = [
      `Lunes: buscar fuentes sobre ${topic}.`,
      `Martes: leer documentos y marcar datos clave.`,
      `Miercoles: entrevista o contacto de fuente.`,
      `Jueves: escribir lead y contexto.`,
      `Viernes: revision y pendientes.`,
    ];
    const note = await saveKnowledgeNote({
      rawText,
      title: `Plan semanal - ${topic}`,
      type: 'calendar',
      folder: '08_Calendar',
      source,
      body: plan.join('\n'),
      summary: `Plan semanal propuesto para ${topic}. Requiere confirmacion antes de crear eventos reales.`,
    });
    return {
      ok: true,
      action: 'weekly_plan_proposed',
      requiresConfirmation: true,
      plan,
      note,
      text: [
        'Mi rey, te propongo este plan semanal sin crear eventos masivos todavia:',
        '',
        ...plan.map((item) => `- ${item}`),
        '',
        'Si te sirve, dime que lo confirme y lo bajamos a eventos.',
      ].join('\n'),
    };
  }

  if (isCalendarRead(rawText) && !/\b(agenda|agendar|crea|crear|programa|recuerdame|recordatorio)\b/.test(text.replace(/\bque tengo\b/g, ''))) {
    const week = text.includes('semana');
    const tomorrow = text.includes('manana');
    const target = tomorrow ? localDateFromPhrase('manana') : date;
    const events = store.events.filter((event) => {
      if (week) return true;
      return String(event.date || '').startsWith(target);
    }).slice(0, 12);
    return {
      ok: true,
      action: week ? 'list_week' : 'list_day',
      events,
      text: events.length
        ? ['Mi rey, tengo esto registrado:', '', ...events.map((event) => `- ${event.date} ${event.time || ''} - ${event.title}`)].join('\n')
        : 'Mi rey, no tengo eventos registrados en el calendario local de Aester para ese periodo.',
    };
  }

  const time = extractTime(rawText);
  const title = calendarTitle(rawText);
  if (!time) {
    return {
      ok: true,
      action: 'ask_missing_time',
      requiresConfirmation: true,
      text: `Mi rey, puedo agendar "${title}", pero me falta la hora exacta. Dime algo como: manana a las 18:00.`,
    };
  }

  const event = {
    id: randomUUID(),
    title,
    date,
    time,
    source,
    createdAt: nowIso(),
    status: 'local_pending_google_calendar_sync',
  };
  store.events = Array.isArray(store.events) ? store.events.concat(event) : [event];
  await writeCalendarStore(store);
  await updateKnowledgeIndex({
    id: event.id,
    title: `Evento calendario - ${title}`,
    type: 'calendar',
    path: CALENDAR_STORE,
    tags: inferTags(title),
    summary: `Evento preparado para ${date} ${time}.`,
    source,
  });

  return {
    ok: true,
    action: 'event_created_local',
    event,
    text: `Listo, mi rey. Deje preparado el evento "${title}" para ${date} a las ${time}.`,
  };
}

export async function knowledgeCenterStatus() {
  const ensured = await ensureKnowledgeRoot();
  const index = await readJson(INDEX_JSON, { entries: [] });
  const calendar = await readCalendarStore();
  let fileCount = 0;
  for (const [name] of KNOWLEDGE_FOLDERS) {
    const entries = await readdir(folderPath(name)).catch(() => []);
    fileCount += entries.length;
  }
  return {
    ...ensured,
    fileCount,
    indexEntries: Array.isArray(index.entries) ? index.entries.length : 0,
    calendarEvents: Array.isArray(calendar.events) ? calendar.events.length : 0,
  };
}
