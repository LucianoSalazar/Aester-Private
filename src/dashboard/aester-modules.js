import { submitChatMessage } from '../components/chat.js';

const state = {
  root: null,
  panel: null,
  status: null,
  active: 'Messages',
  introPromise: null,
};

const MODULES = {
  Navigator: { title: 'Navigator', subtitle: 'Chrome o navegador predeterminado' },
  Files: { title: 'Documents', subtitle: 'Documentos locales para conocimiento' },
  Notes: { title: 'Notes', subtitle: 'Notas persistentes de Aester' },
  Calendar: { title: 'Calendar', subtitle: 'Eventos y recordatorios locales' },
  Mail: { title: 'Mail', subtitle: 'Correo via n8n' },
  Messages: { title: 'Messages', subtitle: 'Chat estable del dashboard' },
  Music: { title: 'Music', subtitle: 'Spotify mediante Aester y n8n' },
  Weather: { title: 'Weather', subtitle: 'Clima mediante Aester y n8n' },
  Finance: { title: 'Finance', subtitle: 'Acceso local a Aester Finance' },
  More: { title: 'More', subtitle: 'Registro de futuras mini apps' },
};

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, state: 'error', message: data.message || `HTTP ${res.status}`, ...data };
  return data;
}

export function logAesterEvent(type, detail) {
  api('/api/modules/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, detail }),
  }).catch(() => {});
}

function fmtDate(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return String(value);
  }
}

function moduleStateLabel(item = {}) {
  if (item.ok) return item.state === 'ready' || item.state === 'configured' || item.state === 'playing' ? 'Listo' : item.state || 'OK';
  if (item.state === 'requires_config') return 'Pendiente';
  if (item.state === 'error') return 'Error';
  return item.message || 'Pendiente';
}

function setDashboardStatus(message, mood = 'Optimal') {
  document.querySelectorAll('[data-system-sub]').forEach((node) => { node.textContent = message; });
  document.querySelectorAll('[data-system-status]').forEach((node) => { node.textContent = mood; });
}

function ensurePanel() {
  if (state.panel) return state.panel;
  const panel = document.createElement('section');
  panel.className = 'ad-module-panel';
  panel.setAttribute('aria-hidden', 'true');
  panel.innerHTML = `
    <div class="ad-module-backdrop" data-module-close></div>
    <article class="ad-module-window" role="dialog" aria-modal="false" aria-labelledby="adModuleTitle">
      <header class="ad-module-header">
        <div>
          <div class="ad-module-kicker">AESTER MODULE</div>
          <h2 id="adModuleTitle">Messages</h2>
          <p id="adModuleSubtitle">Chat estable del dashboard</p>
        </div>
        <button class="ad-module-close" type="button" data-module-close aria-label="Cerrar">x</button>
      </header>
      <div class="ad-module-body" id="adModuleBody"></div>
    </article>
  `;
  state.root.appendChild(panel);
  panel.addEventListener('click', (event) => {
    if (event.target.closest('[data-module-close]')) closeAesterModule();
  });
  state.panel = panel;
  return panel;
}

function setBody(html) {
  ensurePanel().querySelector('#adModuleBody').innerHTML = html;
}

function openShell(name) {
  state.active = name;
  const meta = MODULES[name] || MODULES.More;
  const panel = ensurePanel();
  panel.querySelector('#adModuleTitle').textContent = meta.title;
  panel.querySelector('#adModuleSubtitle').textContent = meta.subtitle;
  panel.classList.add('is-open');
  panel.setAttribute('aria-hidden', 'false');
  setDashboardStatus(`Modulo abierto: ${meta.title}`, 'Activo');
  logAesterEvent('panel.open', { module: name });
}

export function closeAesterModule() {
  if (typeof toggleIntegratedChat === 'function') toggleIntegratedChat(false);
  if (!state.panel) return;
  state.panel.classList.remove('is-open');
  state.panel.setAttribute('aria-hidden', 'true');
}

async function refreshStatus() {
  const data = await api('/api/modules/status');
  state.status = data;
  window.dispatchEvent(new CustomEvent('aester-modules-status', { detail: data }));
  updateQuickAccessStates();
  return data;
}

function updateQuickAccessStates() {
  const modules = state.status?.modules || {};
  const map = {
    Navigator: { ok: true, state: 'ready' },
    Files: modules.documents,
    Notes: modules.notes,
    Calendar: modules.calendar,
    Mail: modules.mail,
    Messages: { ok: true, state: 'ready' },
    Finance: modules.finance,
    More: modules.more,
  };
  document.querySelectorAll('[data-dashboard-action]').forEach((button) => {
    const item = map[button.dataset.dashboardAction];
    if (!item) return;
    button.dataset.moduleState = item.ok ? 'ready' : item.state || 'pending';
    button.title = `${button.dataset.dashboardAction}: ${moduleStateLabel(item)}`;
  });
}

function renderStatusCard(item = {}, fallback = 'Sin datos') {
  const stateText = moduleStateLabel(item);
  return `
    <div class="ad-module-status ${item.ok ? 'is-ready' : 'is-pending'}">
      <span></span>
      <strong>${escapeHtml(stateText)}</strong>
      <small>${escapeHtml(item.message || fallback)}</small>
    </div>
  `;
}

export async function sendDashboardChat(message) {
  const clean = String(message || '').trim();
  if (!clean) return false;
  return submitChatMessage(clean);
}

export function toggleIntegratedChat(show) {
  if (show) document.getElementById('adChatInput')?.focus();
}

function renderMessages() {
  toggleIntegratedChat(true);
  closeAesterModule();
}

async function renderNavigator() {
  openShell('Navigator');
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard({ ok: true, state: 'ready', message: 'Chrome se abrira si esta instalado; si no, navegador predeterminado.' })}
      <button class="ad-module-primary" id="openBrowser">Abrir navegador</button>
      <form class="ad-module-form" id="browserUrlForm">
        <input name="url" value="https://www.google.com" />
        <button type="submit">Abrir URL</button>
      </form>
      <div class="ad-module-result" id="browserResult"></div>
    </div>
  `);
  const open = async (url) => {
    const result = await api('/api/modules/browser/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    state.panel.querySelector('#browserResult').textContent = result.ok ? `Abierto con ${result.browser}.` : result.message;
  };
  state.panel.querySelector('#openBrowser')?.addEventListener('click', () => open('https://www.google.com'));
  state.panel.querySelector('#browserUrlForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    open(event.currentTarget.elements.url.value);
  });
}

async function renderFiles() {
  openShell('Files');
  const docs = await api('/api/modules/documents');
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard(docs, 'Documentos locales listos.')}
      <form class="ad-upload" id="docUploadForm">
        <input type="file" name="file" accept=".txt,.md,.pdf,.docx" />
        <button type="submit">Subir documento</button>
      </form>
      <div class="ad-list">
        ${(docs.documents || []).map((doc) => `
          <div class="ad-list-row">
            <div><strong>${escapeHtml(doc.name)}</strong><small>${escapeHtml(doc.indexState)} - ${doc.textChars || 0} chars - ${fmtDate(doc.createdAt)}</small></div>
            <button data-detail-doc="${doc.id}">Detalles</button>
            <button data-delete-doc="${doc.id}">Eliminar</button>
          </div>
        `).join('') || '<div class="ad-empty">Aun no hay documentos.</div>'}
      </div>
    </div>
  `);
  state.panel.querySelector('#docUploadForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = event.currentTarget.elements.file.files?.[0];
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    await api('/api/modules/documents', { method: 'POST', body });
    renderFiles();
  });
  state.panel.querySelectorAll('[data-delete-doc]').forEach((button) => {
    button.addEventListener('click', async () => {
      await api(`/api/modules/documents/${button.dataset.deleteDoc}`, { method: 'DELETE' });
      renderFiles();
    });
  });
  state.panel.querySelectorAll('[data-detail-doc]').forEach((button) => {
    button.addEventListener('click', async () => {
      const result = await api(`/api/modules/documents/${button.dataset.detailDoc}`);
      const doc = result.document || {};
      setBody(`
        <div class="ad-module-stack">
          <button class="ad-module-back" type="button" id="backToDocuments">Volver a documentos</button>
          ${renderStatusCard(result, 'Detalle local del documento')}
          <dl class="ad-document-details">
            <div><dt>Nombre</dt><dd>${escapeHtml(doc.name || '')}</dd></div>
            <div><dt>Formato</dt><dd>${escapeHtml(doc.ext || '')}</dd></div>
            <div><dt>Tamano</dt><dd>${Number(doc.size || 0).toLocaleString('es-CL')} bytes</dd></div>
            <div><dt>Indice</dt><dd>${escapeHtml(doc.indexState || 'pending')}</dd></div>
          </dl>
          <pre class="ad-document-preview">${escapeHtml(result.preview || 'No hay texto extraido para previsualizar.')}</pre>
        </div>
      `);
      state.panel.querySelector('#backToDocuments')?.addEventListener('click', renderFiles);
    });
  });
}

async function renderNotes() {
  openShell('Notes');
  const notes = await api('/api/modules/notes');
  setBody(`
    <div class="ad-module-split">
      <form class="ad-editor" id="noteForm">
        <input name="id" type="hidden" />
        <input name="title" placeholder="Titulo" />
        <textarea name="content" placeholder="Escribe una nota..."></textarea>
        <button type="submit">Guardar nota</button>
      </form>
      <div>
        <form class="ad-module-form" id="noteSearch"><input name="q" placeholder="Buscar notas" /><button>Buscar</button></form>
        <div class="ad-list" id="noteList">
          ${(notes.notes || []).map((note) => `
            <div class="ad-list-row">
              <div><strong>${escapeHtml(note.title)}</strong><small>${fmtDate(note.updatedAt)}</small></div>
              <button data-edit-note="${note.id}">Editar</button>
              <button data-delete-note="${note.id}">Eliminar</button>
            </div>
          `).join('') || '<div class="ad-empty">No hay notas todavia.</div>'}
        </div>
      </div>
    </div>
  `);
  const form = state.panel.querySelector('#noteForm');
  let visibleNotes = notes.notes || [];
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    await api('/api/modules/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    renderNotes();
  });
  state.panel.querySelector('#noteSearch')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const q = event.currentTarget.elements.q.value;
    const result = await api(`/api/modules/notes?q=${encodeURIComponent(q)}`);
    visibleNotes = result.notes || [];
    state.panel.querySelector('#noteList').innerHTML = (result.notes || []).map((note) => `<div class="ad-list-row"><div><strong>${escapeHtml(note.title)}</strong><small>${fmtDate(note.updatedAt)}</small></div><button data-edit-note="${note.id}">Editar</button><button data-delete-note="${note.id}">Eliminar</button></div>`).join('') || '<div class="ad-empty">Sin resultados.</div>';
  });
  state.panel.querySelector('#noteList')?.addEventListener('click', async (event) => {
    const editButton = event.target.closest('[data-edit-note]');
    const deleteButton = event.target.closest('[data-delete-note]');
    if (editButton) {
      const note = visibleNotes.find((item) => item.id === editButton.dataset.editNote);
      if (!note || !form) return;
      form.elements.id.value = note.id;
      form.elements.title.value = note.title;
      form.elements.content.value = note.content;
      form.elements.title.focus();
    }
    if (deleteButton) {
      await api(`/api/modules/notes/${deleteButton.dataset.deleteNote}`, { method: 'DELETE' });
      renderNotes();
    }
  });
}

async function renderCalendar() {
  openShell('Calendar');
  const events = await api('/api/modules/calendar');
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthDays = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const leading = (monthStart.getDay() + 6) % 7;
  const calendarCells = Array.from({ length: leading + monthDays }, (_, index) => {
    if (index < leading) return '<span class="is-empty"></span>';
    const day = index - leading + 1;
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const count = (events.events || []).filter((event) => event.date === date).length;
    const current = date === today.toISOString().slice(0, 10) ? 'is-today' : '';
    return `<button type="button" data-calendar-date="${date}" class="${current}"><strong>${day}</strong>${count ? `<small>${count}</small>` : ''}</button>`;
  }).join('');
  setBody(`
    <div class="ad-module-split">
      <form class="ad-editor" id="eventForm">
        <input name="id" type="hidden" />
        <input name="title" placeholder="Titulo del evento" />
        <input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}" />
        <input name="time" type="time" value="09:00" />
        <textarea name="description" placeholder="Descripcion"></textarea>
        <input name="reminderMinutes" type="number" value="15" min="0" />
        <button type="submit">Guardar evento</button>
      </form>
      <div class="ad-calendar-column">
        <div class="ad-calendar-month">
          <header><strong>${today.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}</strong></header>
          <div class="ad-calendar-weekdays">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((day) => `<span>${day}</span>`).join('')}</div>
          <div class="ad-calendar-grid">${calendarCells}</div>
        </div>
        <div class="ad-list">
          ${(events.events || []).map((event) => `
            <div class="ad-list-row">
              <div><strong>${escapeHtml(event.title)}</strong><small>${escapeHtml(event.date)} ${escapeHtml(event.time)} - aviso ${event.reminderMinutes} min</small></div>
              <button data-edit-event="${event.id}">Editar</button>
              <button data-delete-event="${event.id}">Eliminar</button>
            </div>
          `).join('') || '<div class="ad-empty">No hay eventos aun.</div>'}
        </div>
      </div>
    </div>
  `);
  const form = state.panel.querySelector('#eventForm');
  state.panel.querySelectorAll('[data-calendar-date]').forEach((button) => {
    button.addEventListener('click', () => {
      if (form) form.elements.date.value = button.dataset.calendarDate;
      state.panel.querySelectorAll('[data-calendar-date]').forEach((item) => item.classList.toggle('is-selected', item === button));
    });
  });
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    await api('/api/modules/calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    renderCalendar();
  });
  state.panel.querySelectorAll('[data-edit-event]').forEach((button) => {
    button.addEventListener('click', () => {
      const item = (events.events || []).find((event) => event.id === button.dataset.editEvent);
      if (!item || !form) return;
      form.elements.id.value = item.id;
      form.elements.title.value = item.title;
      form.elements.date.value = item.date;
      form.elements.time.value = item.time;
      form.elements.description.value = item.description || '';
      form.elements.reminderMinutes.value = item.reminderMinutes ?? 15;
    });
  });
  state.panel.querySelectorAll('[data-delete-event]').forEach((button) => {
    button.addEventListener('click', async () => {
      await api(`/api/modules/calendar/${button.dataset.deleteEvent}`, { method: 'DELETE' });
      renderCalendar();
    });
  });
}

async function renderMail() {
  openShell('Mail');
  const status = await api('/api/modules/mail/status');
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard(status, 'Mail via n8n')}
      <div class="ad-module-actions">
        <button id="mailLatest">Ultimos correos</button>
        <button id="mailUnread">No leidos</button>
        <button id="mailOpen">Abrir Gmail</button>
      </div>
      <form class="ad-module-form" id="mailSearch"><input name="q" placeholder="Buscar correo" /><button>Buscar</button></form>
      <pre class="ad-module-json" id="mailResult"></pre>
    </div>
  `);
  const show = async (action, query = '') => {
    const result = await api('/api/modules/mail/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, query }) });
    state.panel.querySelector('#mailResult').textContent = JSON.stringify(result.data || result, null, 2);
  };
  state.panel.querySelector('#mailLatest')?.addEventListener('click', () => show('latest'));
  state.panel.querySelector('#mailUnread')?.addEventListener('click', () => show('unread'));
  state.panel.querySelector('#mailOpen')?.addEventListener('click', () => api('/api/modules/mail/open', { method: 'POST' }));
  state.panel.querySelector('#mailSearch')?.addEventListener('submit', (event) => {
    event.preventDefault();
    show('search', event.currentTarget.elements.q.value);
  });
}

async function renderFinance() {
  openShell('Finance');
  const status = await api('/api/modules/finance/status');
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard(status, 'Aester Finance aun no esta configurado.')}
      <button class="ad-module-primary" id="openFinance">Abrir Aester Finance</button>
      <div class="ad-module-result">${escapeHtml(status.path || '')}</div>
    </div>
  `);
  state.panel.querySelector('#openFinance')?.addEventListener('click', async () => {
    const result = await api('/api/modules/finance/open', { method: 'POST' });
    state.panel.querySelector('.ad-module-result').textContent = result.ok ? 'Aester Finance abierto.' : result.message;
  });
}

async function renderMore() {
  openShell('More');
  const result = await api('/api/modules/more');
  setBody(`
    <div class="ad-list">
      ${(result.apps || []).map((app) => `<div class="ad-list-row"><div><strong>${escapeHtml(app.label)}</strong><small>${escapeHtml(app.state)}</small></div></div>`).join('')}
    </div>
  `);
}

async function renderMusicPanel() {
  openShell('Music');
  const status = await api('/api/modules/spotify/status');
  const image = status.image ? `<img src="${escapeHtml(status.image)}" alt="" />` : '<div class="ad-module-art"></div>';
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard(status, 'Spotify no disponible.')}
      <div class="ad-now-playing">${image}<div><strong>${escapeHtml(status.title || 'Spotify')}</strong><small>${escapeHtml(status.artist || status.message || 'Sin datos inventados')}</small></div></div>
      <input id="spotifyQuery" type="search" placeholder="Cancion, artista o playlist" />
      <div class="ad-module-actions">
        <button data-spotify="search">Buscar</button>
        <button data-spotify="play">Reproducir</button>
        <button data-spotify="open">Abrir Spotify</button>
      </div>
    </div>
  `);
  state.panel.querySelectorAll('[data-spotify]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.spotify;
      const query = state.panel.querySelector('#spotifyQuery')?.value || '';
      await api('/api/modules/spotify/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, query }) });
      renderMusicPanel();
    });
  });
}

async function renderWeatherPanel() {
  openShell('Weather');
  const status = await api('/api/modules/weather/status');
  setBody(`
    <div class="ad-module-stack">
      ${renderStatusCard(status, 'Clima no disponible.')}
      <div class="ad-weather-module"><strong>${status.temp ?? '--'}°C</strong><span>${escapeHtml(status.condition || 'Sin clima real')}</span><small>${escapeHtml([status.city, status.country].filter(Boolean).join(', '))}</small></div>
      <button class="ad-module-primary" id="refreshWeather">Refrescar clima</button>
    </div>
  `);
  state.panel.querySelector('#refreshWeather')?.addEventListener('click', renderWeatherPanel);
}

export async function openAesterModule(name, options = {}) {
  const normalized = name;
  if (!options.quiet) await refreshStatus().catch(() => {});
  
  if (normalized === 'Navigator') return renderNavigator();
  if (normalized === 'Mail') return renderMail();
  if (normalized === 'Finance') return renderFinance();

  if (normalized === 'Messages') return renderMessages();

  if (normalized === 'Files') return renderFiles();
  if (normalized === 'Notes') return renderNotes();
  if (normalized === 'Calendar') return renderCalendar();
  if (normalized === 'Music') return renderMusicPanel();
  if (normalized === 'Weather') return renderWeatherPanel();
  return renderMore();
}

export async function runAesterIntro() {
  if (state.introPromise) return state.introPromise;
  state.introPromise = (async () => {
    const existing = state.root?.querySelector('.ad-intro');
    if (existing) return;
    const currentStatus = state.status || await refreshStatus().catch(() => ({}));
    const intro = currentStatus?.intro || { enabled: true, skipAfterSeconds: 3 };
    if (!intro.enabled) return;
    logAesterEvent('intro.start', { mode: intro.mode || 'premium' });
    const overlay = document.createElement('div');
    overlay.className = 'ad-intro';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-label', 'Iniciando Aester');
    overlay.innerHTML = `
      <div class="ad-intro-core"><div></div><span>AESTER</span></div>
      <p id="adIntroPhrase">Aester está despertando...</p>
      <div class="ad-intro-modules">
        ${[
          ['Interfaz', { ok: true }],
          ['Spotify', currentStatus?.modules?.spotify],
          ['Clima', currentStatus?.modules?.weather],
          ['Documentos', currentStatus?.modules?.documents],
          ['Notas', currentStatus?.modules?.notes],
          ['Calendario', currentStatus?.modules?.calendar],
          ['Mail', currentStatus?.modules?.mail],
          ['Finance', currentStatus?.modules?.finance],
        ].map(([label, item]) => `<span class="${item?.ok ? 'is-ready' : 'is-pending'}">${label}: ${item?.ok ? 'listo' : 'pendiente'}</span>`).join('')}
      </div>
    `;
    state.root.appendChild(overlay);
    const phrases = ['Aester está despertando...', 'Sincronizando tu espacio...', 'Preparando tus módulos...', 'Tu entorno está listo.'];
    let index = 0;
    const phraseEl = overlay.querySelector('#adIntroPhrase');
    const timer = setInterval(() => {
      index += 1;
      if (phraseEl) phraseEl.textContent = phrases[index] || phrases[phrases.length - 1];
    }, 650);
    const duration = Math.max(1.2, Number(intro.skipAfterSeconds || 3)) * 1000;
    await new Promise((resolve) => setTimeout(resolve, duration));
    clearInterval(timer);
    overlay.classList.add('is-leaving');
    await new Promise((resolve) => setTimeout(resolve, 420));
    overlay.remove();
    logAesterEvent('intro.complete', { durationMs: duration });
  })();
  return state.introPromise;
}

export function initAesterModules(root) {
  state.root = root;
  ensurePanel();
  refreshStatus().catch(() => {});
  logAesterEvent('app.start', { ui: 'dashboard' });
  logAesterEvent('ui.new.loaded', { mounted: true });
  const dashboardGuard = new MutationObserver(() => {
    if (document.body.classList.contains('aester-dashboard-mode')) return;
    document.body.classList.add('aester-dashboard-mode');
    document.body.classList.remove('aester-chat-mode');
    logAesterEvent('ui.legacy.detected', { recovered: true });
  });
  dashboardGuard.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.setInterval(async () => {
    const result = await api('/api/modules/calendar/reminders').catch(() => null);
    const reminder = result?.reminders?.[0];
    if (reminder) {
      setDashboardStatus(`Recordatorio: ${reminder.title}`, 'Atencion');
      window.dispatchEvent(new CustomEvent('aester-calendar-reminder', { detail: reminder }));
    }
  }, 60000);
}
