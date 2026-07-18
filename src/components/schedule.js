let heartbeat = null;
let jobs = [];

const TIME_ZONE = 'America/Santiago';

const ICON = {
  pulse: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  clock: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  play: `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`,
  pause: `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  check: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  x: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
};

async function fetchSchedule() {
  try {
    const res = await fetch('/api/schedule');
    if (!res.ok) throw new Error('fetch failed');
    const data = await res.json();
    heartbeat = data.heartbeat;
    jobs = Array.isArray(data.jobs) ? data.jobs : [];
    render();
  } catch (err) {
    console.error('[SCHEDULE] fetch error:', err);
  }
}

async function toggleJob(id, enabled) {
  try {
    const res = await fetch(`/api/schedule/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) throw new Error('toggle failed');
    const job = jobs.find((item) => item.id === id);
    if (job) job.enabled = enabled;
    render();
  } catch (err) {
    console.error('[SCHEDULE] toggle error:', err);
  }
}

function formatSchedule(schedule) {
  if (!schedule) return '-';

  if (schedule.kind === 'cron') {
    const expr = schedule.expr || '';
    const parts = expr.split(/\s+/);
    if (parts.length === 5) {
      const [min, hour, dom, mon, dow] = parts;
      const dowNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

      if (dom === '*' && mon === '*' && dow === '*' && !hour.includes('/') && !min.includes('/')) {
        return `cada dia ${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      }
      if (hour.startsWith('*/')) return `cada ${hour.slice(2)} horas`;
      if (min.startsWith('*/')) return `cada ${min.slice(2)} minutos`;
      if (dom === '*' && mon === '*' && /^\d$/.test(dow)) {
        return `cada ${dowNames[Number(dow)] || 'semana'} ${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      }
    }
    return expr || '-';
  }

  if (schedule.kind === 'every') {
    const ms = Number(schedule.everyMs) || 0;
    if (ms >= 3600000) return `cada ${ms / 3600000} horas`;
    if (ms >= 60000) return `cada ${ms / 60000} minutos`;
    if (ms > 0) return `cada ${ms / 1000} segundos`;
  }

  if (schedule.kind === 'at') {
    const date = new Date(schedule.at);
    return date.toLocaleString('es-CL', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return '-';
}

function formatHeartbeat(every) {
  if (!every) return 'cada 30 minutos';
  const match = String(every).match(/^(\d+)(ms|s|m|h)$/i);
  if (!match) return every;
  const val = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 'h') return `cada ${val} horas`;
  if (unit === 'm') return `cada ${val} minutos`;
  if (unit === 's') return `cada ${val} segundos`;
  return every;
}

function formatTime(ms) {
  if (!ms) return '-';
  const date = new Date(ms);
  const now = new Date();
  const todayStr = now.toLocaleDateString('es-CL', { timeZone: TIME_ZONE });
  const dateStr = date.toLocaleDateString('es-CL', { timeZone: TIME_ZONE });
  const timeStr = date.toLocaleTimeString('es-CL', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
  if (dateStr === todayStr) return timeStr;
  return `${dateStr} ${timeStr}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function render() {
  const container = document.getElementById('rtab-schedule');
  if (!container) return;

  container.innerHTML = `
    <div class="sched-section">
      <div class="sched-section-title">${ICON.pulse} Sistema</div>
      <div class="sched-items">
        ${heartbeat ? `
          <div class="sched-item">
            <div class="sched-row-main">
              <span class="sched-expr">${escapeHtml(formatHeartbeat(heartbeat.every))}</span>
              <span class="sched-name">Heartbeat</span>
              <span class="sched-status ${heartbeat.enabled ? 'on' : 'off'}">
                ${heartbeat.enabled ? ICON.check : ICON.x}
              </span>
            </div>
            <div class="sched-row-meta">
              <span class="sched-meta">Ultimo: ${formatTime(heartbeat.lastRun)}${heartbeat.lastStatus ? ` - ${heartbeat.lastStatus.toUpperCase().replace('OK-TOKEN', 'OK')}` : ''}</span>
            </div>
            ${heartbeat.content ? `
              <div class="sched-hb-toggle" data-action="expand-hb">Ver contenido</div>
              <div class="sched-hb-content hidden">
                <pre class="sched-hb-pre">${escapeHtml(heartbeat.content)}</pre>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>
    </div>

    <div class="sched-section">
      <div class="sched-section-title">${ICON.clock} Agenda</div>
      <div class="sched-items">
        ${jobs.length === 0
          ? '<div class="sched-empty">Sin tareas programadas</div>'
          : jobs.map(renderJob).join('')
        }
      </div>
    </div>
  `;

  bindEvents(container);
}

function renderJob(job) {
  return `
    <div class="sched-item" data-id="${escapeHtml(job.id)}">
      <div class="sched-row-main">
        <span class="sched-expr">${escapeHtml(formatSchedule(job.schedule))}</span>
        <span class="sched-name">${escapeHtml(job.name)}</span>
        <button class="sched-toggle ${job.enabled ? 'on' : 'off'}" data-action="toggle" title="${job.enabled ? 'Desactivar' : 'Activar'}">
          ${job.enabled ? ICON.pause : ICON.play}
        </button>
      </div>
      <div class="sched-row-meta">
        <span class="sched-meta">Ultimo: ${formatTime(job.lastRun)}${job.lastStatus ? ` - ${job.lastStatus.toUpperCase()}` : ''}</span>
        <span class="sched-meta">Proximo: ${formatTime(job.nextRun)}</span>
      </div>
    </div>
  `;
}

function bindEvents(container) {
  container.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      const item = btn.closest('.sched-item');
      const id = item?.dataset.id;
      const job = jobs.find((row) => row.id === id);
      if (job) toggleJob(id, !job.enabled);
    });
  });

  container.querySelectorAll('[data-action="expand-hb"]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const content = toggle.nextElementSibling;
      if (content.classList.contains('hidden')) {
        content.classList.remove('hidden');
        toggle.textContent = 'Ocultar contenido';
      } else {
        content.classList.add('hidden');
        toggle.textContent = 'Ver contenido';
      }
    });
  });
}

function listenSSE() {
  const tryBind = () => {
    const source = window.__jarvisSSE;
    if (!source) {
      setTimeout(tryBind, 1000);
      return;
    }
    source.addEventListener('message', (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'schedule-update') fetchSchedule();
      } catch {}
    });
  };
  tryBind();
}

export function initSchedule() {
  fetchSchedule();
  listenSSE();
}
