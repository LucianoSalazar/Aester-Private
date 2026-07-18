import { appendFile, mkdir, readdir, stat } from 'fs/promises';
import { existsSync } from 'fs';
import { execFile } from 'child_process';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { callN8nAction } from './n8n-client.js';
import { isAllowedAction, safeText } from './safety.js';
import { guardAction, guardResponse } from './security/security_manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const NOTES_DIR = path.join(ROOT, 'data', 'aester', 'notes');

const CATEGORY_EXTENSIONS = {
  PDFs: ['.pdf'],
  Documentos: ['.doc', '.docx', '.txt', '.rtf', '.odt', '.md', '.csv', '.xls', '.xlsx', '.ppt', '.pptx'],
  Imagenes: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.svg', '.heic'],
  Videos: ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'],
  Audio: ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg'],
  Comprimidos: ['.zip', '.rar', '.7z', '.tar', '.gz'],
  Codigo: ['.py', '.js', '.ts', '.tsx', '.jsx', '.html', '.css', '.json', '.toml', '.yaml', '.yml', '.ps1', '.bat', '.sh'],
};

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sanitizeSegment(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\b(crea|crear|una|un|carpeta|llamada|llamado|nombre|en|el|la|escritorio|descargas|downloads|desktop|proyecto|estructura)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function resolveLocation(location = 'desktop') {
  const raw = String(location || 'desktop').trim().replace(/^["']|["']$/g, '');
  if (/^[a-zA-Z]:[\\/]/.test(raw) || path.isAbsolute(raw)) return path.resolve(raw);
  const home = os.homedir();
  const lowered = fold(raw);
  if (lowered.includes('descarga') || lowered.includes('download')) return path.join(home, 'Downloads');
  if (lowered.includes('document')) {
    const oneDriveDocs = path.join(home, 'OneDrive', 'Documents');
    return existsSync(oneDriveDocs) ? oneDriveDocs : path.join(home, 'Documents');
  }
  const oneDriveDesktop = path.join(home, 'OneDrive', 'Desktop');
  return existsSync(oneDriveDesktop) ? oneDriveDesktop : path.join(home, 'Desktop');
}

function resolveUserPath(input = '', defaultLocation = 'desktop') {
  const raw = String(input || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return resolveLocation(defaultLocation);
  const lowered = fold(raw);
  const aliases = { escritorio: 'desktop', desktop: 'desktop', descargas: 'downloads', downloads: 'downloads', documentos: 'documents', documents: 'documents' };
  if (aliases[lowered]) return resolveLocation(aliases[lowered]);
  if (/^[a-zA-Z]:[\\/]/.test(raw) || path.isAbsolute(raw)) return path.resolve(raw);
  return path.resolve(resolveLocation(defaultLocation), raw);
}

function isProtected(target) {
  const resolved = path.resolve(target).toLowerCase();
  const roots = [
    process.env.WINDIR || 'C:\\Windows',
    process.env.PROGRAMFILES || 'C:\\Program Files',
    process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
    process.env.PROGRAMDATA || 'C:\\ProgramData',
  ].map((item) => path.resolve(item).toLowerCase());
  return roots.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`));
}

function fileCategory(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
    if (extensions.includes(ext)) return category;
  }
  return 'Otros';
}

async function filePayload(filePath) {
  const s = await stat(filePath);
  return {
    name: path.basename(filePath),
    path: filePath,
    type: s.isDirectory() ? 'folder' : 'file',
    size: s.isDirectory() ? 0 : s.size,
    modified: s.mtimeMs,
    modified_label: s.mtime.toISOString().slice(0, 16).replace('T', ' '),
  };
}

export async function runTool(route) {
  if (!isAllowedAction(route.kind)) return null;
  const validation = validateRouteLightweight(route);
  if (!validation.ok) {
    const { logPremiumSafetyEvent } = await import('./safety/premium-safety.js');
    await logPremiumSafetyEvent({ kind: route?.kind || 'unknown', ok: false, reason: validation.message });
    return { ok: false, state: 'error', message: `Accion local invalida: ${validation.message}` };
  }

  if (route.kind !== 'n8n_action') {
    const guard = await guardAction(route, { module: 'tools' });
    if (guard.decision === 'deny' || guard.decision === 'ask_confirmation') return guardResponse(guard);
  }

  if (route.kind === 'calculate') return calculate(route.payload);
  if (route.kind === 'create_folder') return createFolder(route.data.name || route.payload, route.data.location || 'desktop');
  if (route.kind === 'create_project_structure') return createProjectStructure(route.data.name || route.payload, route.data.location || 'desktop');
  if (route.kind === 'list_folder') return listFolder(route.data.path || 'desktop');
  if (route.kind === 'count_files') return countFiles(route.data.path || 'desktop');
  if (route.kind === 'recent_files') return recentFiles(route.data.location || 'desktop');
  if (route.kind === 'find_files') return findFiles(route.data.query || route.payload);
  if (route.kind === 'organize_folder') return proposeOrganize(route.data.path || 'downloads');
  if (route.kind === 'open_url') return openUrl(route.data.url);
  if (route.kind === 'open_spotify') return openSpotify();
  if (route.kind === 'play_spotify_placeholder') return playSpotifyPlaceholder(route.data.query || route.payload);
  if (route.kind === 'open_youtube') return openYoutube(route.data.query || '');
  if (route.kind === 'play_youtube_music') return playYoutubeMusic(route.data.query || route.payload);
  if (route.kind === 'open_chrome_search') return searchWeb(route.data.query || route.payload);
  if (route.kind === 'search_web') return searchWeb(route.data.query || route.payload);
  if (route.kind === 'search_scientific_paper') return searchScientificPaper(route.data.query || route.payload);
  if (route.kind === 'semantic_scholar_search') return semanticScholarSearch(route.data.query || route.payload);
  if (route.kind === 'system_status') return systemStatus();
  if (route.kind === 'save_note_local') return saveNoteLocal(route.data.note || route.payload);
  if (route.kind === 'open_folder') return openFolder(route.data.path || route.payload);
  if (route.kind === 'n8n_action') return n8nAction(route.data.action, route.data.payload || {});
  if (route.kind === 'music_open') return musicOpen(route.data.query || route.payload);
  if (route.kind === 'email_draft') return emailDraft(route.payload);
  if (route.kind === 'create_word_document') return createWordDocument(route.data.prompt || route.payload);
  if (route.kind === 'extract_document_text') return extractDocument(route.data.path || route.data.prompt || route.payload);
  if (route.kind === 'journalism_brief') return journalismBrief(route.data.prompt || route.payload);
  if (route.kind === 'finance_personal') return financePersonal(route.data.prompt || route.payload);
  if (route.kind === 'google_workspace') return googleWorkspace(route.data.prompt || route.payload, route.data.route || '');
  if (route.kind === 'creative_brief') return creativeBrief(route.data.prompt || route.payload);
  if (route.kind === 'premium_memory_search') return premiumMemorySearch(route.data.query || route.payload);
  return null;
}

function validateRouteLightweight(route) {
  if (!route || typeof route !== 'object') return { ok: false, message: 'ruta vacia' };
  if (!route.kind || typeof route.kind !== 'string' || route.kind.length > 120) return { ok: false, message: 'tipo de accion invalido' };
  if (route.data && typeof route.data !== 'object') return { ok: false, message: 'datos de accion invalidos' };
  return { ok: true };
}

function execFileAsync(cmd, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, timeout: 8000, ...options }, (err) => (err ? reject(err) : resolve()));
  });
}

function assertOpenableUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (/^https?:\/\//i.test(url)) return url;
  if (/^mailto:/i.test(url)) return url;
  if (/^spotify:/i.test(url)) return url;
  throw new Error('URL no permitida.');
}

async function openExternal(target) {
  const value = String(target || '').trim();
  if (!value) throw new Error('Destino vacio.');

  if (process.platform === 'win32') {
    if (/^https?:\/\//i.test(value) || /^mailto:/i.test(value) || /^spotify:/i.test(value)) {
      await execFileAsync('rundll32.exe', ['url.dll,FileProtocolHandler', value]);
      return;
    }
    await execFileAsync('explorer.exe', [value]);
    return;
  }

  if (process.platform === 'darwin') await execFileAsync('open', [value]);
  else await execFileAsync('xdg-open', [value]);
}

async function openUrl(url) {
  try {
    const safeUrl = assertOpenableUrl(url);
    await openExternal(safeUrl);
    return { ok: true, state: 'executing', message: `Listo, abri: ${safeUrl}`, url: safeUrl };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir ese enlace: ${err.message}` };
  }
}

function cleanQuery(text, fallback = 'busqueda') {
  return safeText(text, 240)
    .replace(/\b(busca|buscar|buscame|googlea|abre|abrir|en internet|en google|youtube|spotify|musica|pon|reproduce|paper|cientifico|cientifica|articulo)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || fallback;
}

async function openSpotify() {
  const candidates = [
    path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe'),
  ].filter(Boolean);

  try {
    const installed = candidates.find((candidate) => existsSync(candidate));
    if (installed) {
      await execFileAsync(installed, []);
      return { ok: true, state: 'executing', message: 'Abri Spotify.' };
    }
    await openExternal('https://open.spotify.com/');
    return { ok: true, state: 'executing', message: 'No encontre la app de Spotify; abri Spotify Web.' };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir Spotify: ${err.message}` };
  }
}

async function playSpotifyPlaceholder(text) {
  const query = encodeURIComponent(cleanQuery(text, 'musica'));
  try {
    await openExternal(`https://open.spotify.com/search/${query}`);
    return {
      ok: true,
      state: 'executing',
      message: 'Te abri la busqueda en Spotify. Reproduccion directa queda preparada para API/n8n, sin credenciales hardcodeadas.',
    };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir Spotify: ${err.message}` };
  }
}

async function openYoutube(query = '') {
  const url = query
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery(query, ''))}`
    : 'https://www.youtube.com/';
  try {
    await openExternal(url);
    return { ok: true, state: 'executing', message: query ? 'Abri YouTube con esa busqueda.' : 'Abri YouTube.' };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir YouTube: ${err.message}` };
  }
}

async function playYoutubeMusic(text) {
  const query = encodeURIComponent(cleanQuery(text, 'musica para estudiar'));
  try {
    await openExternal(`https://music.youtube.com/search?q=${query}`);
    return { ok: true, state: 'executing', message: 'Abri YouTube Music con esa busqueda.' };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir YouTube Music: ${err.message}` };
  }
}

async function searchWeb(text) {
  const query = cleanQuery(text, 'busqueda');
  try {
    await openExternal(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
    return { ok: true, state: 'executing', message: `Abri una busqueda web para: ${query}` };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir la busqueda: ${err.message}` };
  }
}

async function searchScientificPaper(text) {
  const query = cleanQuery(text, 'paper cientifico');
  try {
    await openExternal(`https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`);
    return { ok: true, state: 'executing', message: `Abri Google Scholar para: ${query}` };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir la busqueda academica: ${err.message}` };
  }
}

async function semanticScholarSearch(text) {
  const { searchSemanticScholar } = await import('./research/semantic-scholar.js');
  const result = await searchSemanticScholar(text, { limit: 5 });
  if (!result.ok) return { ok: false, state: 'error', message: result.message, data: result };

  const lines = result.papers.map((paper, index) => {
    const authors = paper.authors?.length ? ` - ${paper.authors.join(', ')}` : '';
    const year = paper.year ? ` (${paper.year})` : '';
    const citations = Number.isFinite(paper.citationCount) ? `, citas: ${paper.citationCount}` : '';
    const url = paper.url ? `\n   ${paper.url}` : '';
    return `${index + 1}. ${paper.title}${year}${authors}${citations}${url}`;
  });

  return {
    ok: true,
    state: 'speaking',
    message: `${result.message}\n\n${lines.join('\n')}`,
    data: result,
  };
}

async function createWordDocument(text) {
  const { createWordDocumentFromPrompt } = await import('./documents/document-tools.js');
  const result = await createWordDocumentFromPrompt(text);
  return {
    ok: result.ok,
    state: result.ok ? 'speaking' : 'error',
    message: result.ok ? `Documento Word creado: ${result.path}` : `No pude crear el documento: ${result.message || 'error desconocido'}`,
    path: result.path,
  };
}

async function extractDocument(text) {
  const { extractDocumentText } = await import('./documents/document-tools.js');
  const result = await extractDocumentText(text);
  if (!result.ok) return { ok: false, state: 'error', message: result.message, path: result.path };
  const preview = result.text ? result.text.slice(0, 1200) : 'El documento no entrego texto legible.';
  return {
    ok: true,
    state: 'speaking',
    message: `Texto extraido de ${result.path}:\n\n${preview}`,
    data: result,
  };
}

async function journalismBrief(text) {
  const { buildJournalismBrief } = await import('./journalism/journalism-tools.js');
  const brief = buildJournalismBrief(text);
  return {
    ok: true,
    state: 'speaking',
    message: [
      `Tema: ${brief.topic}`,
      `Titulares posibles:\n- ${brief.headlineIdeas.join('\n- ')}`,
      `Estructura:\n- ${brief.structure.join('\n- ')}`,
      `Chequeos:\n- ${brief.checks.join('\n- ')}`,
    ].join('\n\n'),
    data: brief,
  };
}

async function financePersonal(text) {
  const { buildPersonalFinanceBrief, handleFinanceMessage, prepareFinanceIntent } = await import('./finance/finance-tools.js');
  const intent = prepareFinanceIntent({ rawText: text, source: 'desktop' });
  const lowered = fold(text);
  if (['open_app', 'add_expense', 'summary', 'help'].includes(intent.financeIntent)
    && /\b(finance|aester finance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto|registrar gasto|cuanto he gastado|cuanto gaste|cuanto llevo|muestrame mis gastos|revisar mis finanzas|ordenar mi plata|ayuda con mis gastos)\b/i.test(lowered)) {
    const result = await handleFinanceMessage(intent);
    return {
      ok: result.ok,
      state: result.ok ? 'speaking' : 'error',
      message: result.text || result.telegramText,
      data: result,
    };
  }
  const brief = buildPersonalFinanceBrief(text);
  return {
    ok: true,
    state: 'speaking',
    message: `${brief.message}\n\nChecklist:\n- ${brief.checklist.join('\n- ')}`,
    data: brief,
  };
}

async function googleWorkspace(text, explicitRoute = '') {
  const { handleGoogleWorkspaceMessage, prepareGoogleToolIntent } = await import('./google-workspace/google-tools.js');
  const intent = prepareGoogleToolIntent({ rawText: text, source: 'desktop', route: explicitRoute });
  const result = await handleGoogleWorkspaceMessage(intent);
  return {
    ok: result.ok,
    state: result.ok ? 'speaking' : 'error',
    message: result.text || result.telegramText,
    data: result,
  };
}

async function creativeBrief(text) {
  const { buildCreativeBrief } = await import('./creativity/creative-tools.js');
  const brief = buildCreativeBrief(text);
  return {
    ok: true,
    state: 'speaking',
    message: [
      `Concepto: ${brief.topic}`,
      `Opciones:\n- ${brief.concepts.join('\n- ')}`,
      `Plantilla de prompt: ${brief.promptTemplate}`,
    ].join('\n\n'),
    data: brief,
  };
}

async function premiumMemorySearch(text) {
  const { search_memory } = await import('./memory/premium-memory.js');
  const found = await search_memory(text, 8);
  return {
    ok: true,
    state: 'speaking',
    message: found.length
      ? `Memoria premium relevante:\n\n${found.map((item) => `- ${item.type}: ${item.text}`).join('\n')}`
      : 'No encontre recuerdos premium relevantes para esa busqueda.',
    data: { found },
  };
}

async function systemStatus() {
  const totalGb = os.totalmem() / 1024 / 1024 / 1024;
  const freeGb = os.freemem() / 1024 / 1024 / 1024;
  const usedPct = Math.round(((totalGb - freeGb) / totalGb) * 100);
  const uptimeMin = Math.round(os.uptime() / 60);
  return {
    ok: true,
    state: 'speaking',
    message: `Sistema estable: RAM ${usedPct}% usada (${freeGb.toFixed(1)} GB libres de ${totalGb.toFixed(1)} GB), uptime ${uptimeMin} min, CPU ${os.cpus()?.[0]?.model || 'desconocida'}.`,
    data: { totalGb, freeGb, usedPct, uptimeMin },
  };
}

async function saveNoteLocal(text) {
  const raw = safeText(text, 3000);
  const contentAfterColon = raw.includes(':') ? raw.split(':').slice(1).join(':').trim() : '';
  const note = (contentAfterColon || raw)
    .replace(/\b(guarda|guardar|anota|nota|recuerda esto|como nota)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!note) return { ok: false, state: 'error', message: 'Dime que quieres guardar como nota.' };

  await mkdir(NOTES_DIR, { recursive: true });
  const month = new Date().toISOString().slice(0, 7);
  const file = path.join(NOTES_DIR, `notes-${month}.md`);
  const line = `\n## ${new Date().toLocaleString('es-CL')}\n\n${note}\n`;
  await appendFile(file, line, 'utf8');
  return { ok: true, state: 'speaking', message: `Nota guardada en ${file}.`, path: file };
}

async function openFolder(input = 'desktop') {
  const target = resolveUserPath(input || 'desktop');
  if (!existsSync(target)) return { ok: false, state: 'error', message: `No encontre la carpeta: ${input}`, path: target };
  const s = await stat(target);
  const dir = s.isDirectory() ? target : path.dirname(target);
  if (isProtected(dir)) return { ok: false, blocked: true, state: 'error', message: 'No abro rutas criticas del sistema.', path: dir };
  try {
    await openExternal(dir);
    return { ok: true, state: 'executing', message: `Abri la carpeta: ${dir}`, path: dir };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude abrir la carpeta: ${err.message}`, path: dir };
  }
}

function weatherCondition(code) {
  const value = Number(code);
  if (value === 0) return 'despejado';
  if ([1, 2].includes(value)) return 'parcialmente nublado';
  if (value === 3) return 'nublado';
  if ([45, 48].includes(value)) return 'con niebla';
  if ([51, 53, 55, 56, 57].includes(value)) return 'con llovizna';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(value)) return 'con lluvia';
  if ([71, 73, 75, 77, 85, 86].includes(value)) return 'con nieve';
  if ([95, 96, 99].includes(value)) return 'con tormenta';
  return 'con condicion no clasificada';
}

function dailyValue(daily, key, index) {
  const values = Array.isArray(daily?.[key]) ? daily[key] : [];
  const value = values[index];
  return value === null || value === undefined || value === '' ? null : value;
}

function formatWeatherResult(result, payload = {}) {
  const weather = result.data?.weather || {};
  const current = weather.current || {};
  const daily = weather.daily || {};
  const location = [result.data?.location?.name || payload.location, result.data?.location?.country].filter(Boolean).join(', ') || 'la ubicacion solicitada';
  const source = 'Open-Meteo';
  if (payload.weather_mode === 'status') {
    return `El proveedor meteorologico ${source} respondio correctamente para ${location}.`;
  }
  if (payload.weather_mode === 'forecast') {
    const available = Array.isArray(daily.time) ? daily.time.length : 0;
    if (!available) return `El proveedor ${source} respondio, pero no entrego un pronostico diario util para ${location}.`;
    const start = Math.min(Math.max(0, Number(payload.target_day) || 0), available - 1);
    const count = Number(payload.target_day) > 0 ? 1 : Math.min(available - start, Number(payload.forecast_days) || 3);
    const lines = [];
    for (let index = start; index < start + count; index += 1) {
      const date = dailyValue(daily, 'time', index);
      const max = dailyValue(daily, 'temperature_2m_max', index);
      const min = dailyValue(daily, 'temperature_2m_min', index);
      const rain = dailyValue(daily, 'precipitation_probability_max', index);
      const precipitation = dailyValue(daily, 'precipitation_sum', index);
      const wind = dailyValue(daily, 'wind_speed_10m_max', index);
      const condition = weatherCondition(dailyValue(daily, 'weather_code', index));
      lines.push(`${date}: ${condition}; maxima ${max ?? 's/d'} °C, minima ${min ?? 's/d'} °C, probabilidad de precipitacion ${rain ?? 's/d'}%, acumulado ${precipitation ?? 's/d'} mm y viento maximo ${wind ?? 's/d'} km/h.`);
    }
    return `Pronostico real para ${location} (${source}):\n${lines.join('\n')}`;
  }
  if (!Number.isFinite(Number(current.temperature_2m))) {
    return `El proveedor ${source} respondio, pero no devolvio una temperatura actual util para ${location}.`;
  }
  return `En ${location}, a las ${current.time || 'hora no informada'}, esta ${weatherCondition(current.weather_code)}: ${current.temperature_2m} °C, sensacion de ${current.apparent_temperature} °C, humedad ${current.relative_humidity_2m}%, precipitacion ${current.precipitation} mm y viento ${current.wind_speed_10m} km/h. Fuente: ${source}.`;
}

async function n8nAction(action, payload = {}) {
  const result = await callN8nAction(action, payload);
  const errorCode = result.error?.code || '';
  const errorType = result.error_type || '';
  let message = result.message;
  if (result.ok && action === 'weather_request') {
    message = formatWeatherResult(result, payload);
  } else if (result.ok && action === 'gmail_list') {
    const messages = Array.isArray(result.data?.messages) ? result.data.messages.slice(0, 10) : [];
    message = messages.length
      ? ['Estos son los correos mas recientes de tu bandeja:', ...messages.map((item, index) => {
          const sender = item.from || item.sender || 'remitente no informado';
          const subject = item.subject || item.snippet || 'sin asunto';
          return `${index + 1}. ${sender} — ${subject}`;
        })].join('\n')
      : 'Gmail respondio correctamente y no devolvio correos para esa consulta.';
  } else if (result.ok && action === 'google_calendar_list') {
    const events = Array.isArray(result.data?.events) ? result.data.events.slice(0, 10) : [];
    message = events.length
      ? ['Estos son tus eventos:', ...events.map((item, index) => {
          const start = item.start?.dateTime || item.start?.date || item.start || 'sin hora';
          return `${index + 1}. ${start} — ${item.summary || item.name || 'sin titulo'}`;
        })].join('\n')
      : 'Google Calendar respondio correctamente y no hay eventos en ese periodo.';
  } else if (result.ok && action === 'google_drive_list') {
    const files = Array.isArray(result.data?.files) ? result.data.files.slice(0, 20) : [];
    message = files.length
      ? ['Estos son tus archivos recientes de Google Drive:', ...files.map((item, index) => `${index + 1}. ${item.name || item.id || 'archivo sin nombre'}`)].join('\n')
      : 'Google Drive respondio correctamente y no devolvio archivos para esa consulta.';
  } else if (result.ok && action === 'gmail_draft') {
    message = 'El borrador quedo creado en Gmail. No se envio ningun correo.';
  } else if (result.ok && action === 'google_docs_create') {
    message = 'El documento temporal quedo creado en Google Docs.';
  } else if (result.ok && action === 'google_docs_trash') {
    message = 'El documento temporal fue movido a la papelera de Drive; no se borro permanentemente.';
  } else if (result.ok && action === 'google_calendar_create') {
    message = 'El evento temporal quedo creado en Google Calendar.';
  } else if (result.ok && action === 'google_calendar_delete') {
    message = 'El evento temporal fue retirado del calendario.';
  } else if (result.ok && action === 'google_drive_create_temp') {
    message = 'El archivo temporal quedo creado en Google Drive.';
  } else if (result.ok && action === 'google_drive_trash') {
    message = 'El archivo temporal fue movido a la papelera de Drive; no se borro permanentemente.';
  } else if (!result.ok && errorType === 'AUTH_REQUIRED') {
    if (action === 'google_docs_create') message = 'No pude conectarme a Google Docs porque la credencial necesita autorizacion. No cree un documento local ni afirme que se sincronizo.';
    else if (action === 'gmail_draft') message = 'No pude crear el borrador porque Gmail necesita volver a autorizarse. No envie ningun correo.';
    else if (action === 'gmail_list') message = 'No pude revisar Gmail porque la credencial no respondio o necesita autorizacion.';
    else if (action === 'google_calendar_create') message = 'No pude crear el evento en Google Calendar porque la credencial necesita autorizacion. No agende nada localmente.';
    else if (action === 'google_calendar_list') message = 'No pude revisar Google Calendar porque la credencial no respondio o necesita autorizacion.';
    else if (action === 'google_drive_list') message = 'No pude revisar Google Drive porque la credencial no respondio o necesita autorizacion.';
  } else if (!result.ok && errorType === 'N8N_TIMEOUT') {
    message = 'No pude completar la accion porque el cerebro de conexiones excedio el tiempo limite.';
  } else if (!result.ok && errorType === 'N8N_UNAVAILABLE') {
    message = 'No pude completar la accion porque el cerebro de conexiones no respondio.';
  } else if (!result.ok && errorType === 'INVALID_PARAMETERS') {
    message = 'No pude ejecutar la accion porque faltan parametros validos.';
  } else if (!result.ok && errorType === 'DUPLICATE_ACTION') {
    message = 'La accion ya fue procesada y no la ejecutare de nuevo.';
  } else if (!result.ok && errorType === 'PROVIDER_ERROR' && action === 'weather_request') {
    message = 'No pude consultar el clima porque el proveedor no respondio correctamente.';
  } else if (!result.ok && errorCode === 'MISSING_DRAFT_ID') {
    message = 'Gmail respondio sin un identificador verificable; no puedo afirmar que el borrador exista.';
  }
  if (!result.ok) {
    console.info(JSON.stringify({
      event: 'TOOL_FALLBACK',
      request_id: result.request_id || '',
      provider: 'n8n',
      action,
      status: result.http_status || result.status || 'error',
      fallback: 'none',
    }));
  }
  return {
    ok: result.ok,
    state: result.ok ? 'executing' : 'error',
    provider: 'n8n',
    action,
    request_id: result.request_id || '',
    http_status: result.http_status,
    error_type: result.error_type || '',
    fallback_used: false,
    message,
    error: result.error || null,
    data: result.data || {},
    n8n: result,
  };
}

function calculate(text) {
  const expression = String(text || '').replace(/,/g, '.').replace(/%/g, '/100');
  if (!/^[\d\s+\-*/().]+$/.test(expression)) return { ok: false, state: 'error', message: 'No pude leer esa operacion de forma segura.' };
  try {
    const result = Function(`"use strict"; return (${expression})`)();
    return { ok: true, state: 'speaking', message: `Resultado: ${result}`, result };
  } catch (err) {
    return { ok: false, state: 'error', message: `No pude calcular eso: ${err.message}` };
  }
}

async function createFolder(name, location) {
  const clean = sanitizeSegment(name);
  if (!clean) return { ok: false, state: 'error', message: 'No pude identificar el nombre de la carpeta.' };
  const target = path.join(resolveLocation(location), clean);
  if (isProtected(target)) return { ok: false, blocked: true, state: 'error', message: 'No creo carpetas dentro de rutas criticas del sistema.', path: target };
  await mkdir(target, { recursive: true });
  return { ok: true, state: 'executing', message: `Listo. Carpeta creada o ya existente: ${target}`, path: target };
}

async function createProjectStructure(name, location) {
  const root = path.join(resolveLocation(location), sanitizeSegment(name));
  if (isProtected(root)) return { ok: false, blocked: true, state: 'error', message: 'No creo proyectos dentro de rutas criticas.', path: root };
  const folders = ['src', 'docs', 'tests', 'assets', 'scripts'];
  await mkdir(root, { recursive: true });
  for (const folder of folders) await mkdir(path.join(root, folder), { recursive: true });
  return { ok: true, state: 'executing', message: `Estructura de proyecto lista en ${root}.`, path: root, folders: folders.map((folder) => path.join(root, folder)) };
}

async function listFolder(input = 'desktop', limit = 40) {
  const target = resolveUserPath(input);
  if (!existsSync(target)) return { ok: false, state: 'error', message: `No encontre la carpeta: ${input}`, path: target, items: [] };
  const s = await stat(target);
  const dir = s.isDirectory() ? target : path.dirname(target);
  if (isProtected(dir)) return { ok: false, blocked: true, state: 'error', message: 'No listo rutas criticas del sistema.', path: dir, items: [] };
  const entries = await readdir(dir, { withFileTypes: true });
  const selected = entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name)).slice(0, limit);
  const items = await Promise.all(selected.map((entry) => filePayload(path.join(dir, entry.name))));
  const names = items.slice(0, 12).map((item) => item.name).join(', ') || 'esta vacia';
  return { ok: true, state: 'speaking', message: `En ${path.basename(dir)} veo ${items.length} elementos: ${names}.`, path: dir, items };
}

async function countFiles(input) {
  const listed = await listFolder(input, 10000);
  if (!listed.ok) return listed;
  const files = listed.items.filter((item) => item.type === 'file').length;
  const folders = listed.items.filter((item) => item.type === 'folder').length;
  return { ok: true, state: 'speaking', message: `Ahi hay ${files} archivos y ${folders} carpetas.`, path: listed.path, files, folders, total: files + folders };
}

async function recentFiles(location = 'desktop', limit = 10) {
  const roots = [resolveLocation(location)];
  const payload = [];
  for (const root of roots) {
    if (!existsSync(root) || isProtected(root)) continue;
    const entries = await readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) payload.push(await filePayload(path.join(root, entry.name)));
    }
  }
  payload.sort((a, b) => b.modified - a.modified);
  const matches = payload.slice(0, limit);
  return { ok: true, state: 'speaking', message: `Archivos recientes: ${matches.map((item) => item.name).join(', ') || 'no encontre archivos recientes'}.`, matches };
}

async function findFiles(query, limit = 20) {
  const clean = fold(query).replace(/\b(busca|buscar|encuentra|archivo|carpeta|llamado|llamada|abre|abrir|muestra|lista|de|en|mis|mi)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return { ok: false, state: 'error', message: 'Dime que archivo quieres buscar.', matches: [] };
  const roots = ['desktop', 'downloads', 'documents'].map(resolveLocation);
  const matches = [];
  for (const root of roots) {
    if (!existsSync(root) || isProtected(root)) continue;
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (fold(entry.name).includes(clean)) matches.push(await filePayload(path.join(root, entry.name)));
      if (matches.length >= limit) break;
    }
    if (matches.length >= limit) break;
  }
  return {
    ok: true,
    state: 'speaking',
    message: matches.length ? `Encontre ${matches.length} coincidencias: ${matches.slice(0, 8).map((item) => item.name).join(', ')}.` : `No encontre archivos con "${clean}" en Escritorio, Descargas o Documentos.`,
    matches,
  };
}

async function proposeOrganize(input = 'downloads') {
  const root = resolveUserPath(input, 'downloads');
  if (!existsSync(root) || isProtected(root)) return { ok: false, state: 'error', message: `No encontre una carpeta segura para ordenar: ${input}`, moves: [] };
  const entries = await readdir(root, { withFileTypes: true });
  const counts = {};
  const moves = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const source = path.join(root, entry.name);
    const category = fileCategory(source);
    const destination = path.join(root, category, entry.name);
    if (existsSync(destination)) continue;
    counts[category] = (counts[category] || 0) + 1;
    moves.push({ source, destination, category });
  }
  const summary = Object.entries(counts).map(([category, count]) => `${count} ${category}`).join(', ') || '0';
  return {
    ok: true,
    state: moves.length ? 'confirming' : 'speaking',
    requires_confirmation: moves.length > 0,
    message: moves.length ? `Encontre ${moves.length} archivos para ordenar: ${summary}. No los movi; falta confirmacion explicita.` : `No encontre archivos nuevos para ordenar en ${path.basename(root)}.`,
    path: root,
    moves,
    counts,
  };
}

async function musicOpen(text) {
  const query = encodeURIComponent(String(text || 'musica para estudiar').replace(/\b(pon|coloca|reproduce|busca|abre|youtube|spotify|musica)\b/gi, ' ').trim() || 'musica para estudiar');
  const urls = [
    { title: 'YouTube Music', url: `https://music.youtube.com/search?q=${query}` },
    { title: 'Spotify', url: `https://open.spotify.com/search/${query}` },
  ];
  try {
    await openExternal(urls[0].url);
  } catch {}
  return {
    ok: true,
    state: 'executing',
    message: 'Te abri una busqueda de musica en YouTube Music. Tambien queda preparada la alternativa de Spotify.',
    actions: [{ type: 'open_urls', urls }],
  };
}

async function emailDraft(text) {
  const subject = encodeURIComponent('Mensaje del usuario local');
  const body = encodeURIComponent(String(text || '').slice(0, 1200));
  const url = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${body}`;
  try {
    await openExternal(url);
  } catch {}
  return {
    ok: true,
    state: 'executing',
    message: 'Prepare un borrador seguro en Gmail Web. Aester no envia correos automaticamente.',
    actions: [{ type: 'open_url', url }],
  };
}
