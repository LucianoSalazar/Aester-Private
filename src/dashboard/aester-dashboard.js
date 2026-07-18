import { initAesterModules, logAesterEvent, openAesterModule, runAesterIntro } from './aester-modules.js';
import { getChatMessages, submitChatMessage, subscribeChatMessages, stopChatVoice, toggleChatVoice } from '../components/chat.js';
import { initDashboardSettings, openDashboardSettings } from './aester-settings.js';
import { initMiniAester, toggleMiniAester } from '../ui/mini-aester/mini-aester.js';
import { subscribeAgentState } from '../core/agent-state.js';

const DEG = String.fromCharCode(176);

const DEFAULT_WEATHER = {
  city: 'Clima conectando',
  temp: '--',
  unit: 'C',
  condition: 'Consultando n8n',
  feelsLike: '--',
  high: '--',
  low: '--',
  precip: '--',
  wind: '--',
  windUnit: 'km/h',
  forecast: [],
};

const DEFAULT_TRACK = {
  title: 'Spotify',
  artist: 'Disponible mediante Aester',
  elapsed: '00:00',
  total: '00:00',
  progress: 0,
};

const DEFAULT_STATUS = {
  label: 'Checking cognitive health',
  status: 'Checking',
  score: 0,
};

const QUICK_ITEMS = [
  { label: 'Navigator', icon: 'navigator', color: 'var(--accent-cyan)' },
  { label: 'Files', icon: 'folder', color: 'var(--accent-gold)' },
  { label: 'Notes', icon: 'notes', color: 'rgba(229, 235, 249, 0.82)' },
  { label: 'Calendar', icon: 'calendar', color: 'var(--accent-cyan)' },
  { label: 'Mail', icon: 'mail', color: 'var(--accent-purple)' },
  { label: 'Messages', icon: 'message', color: 'var(--accent-green)', opensChat: true },
  { label: 'Finance', icon: 'finance', color: 'var(--accent-cyan)' },
  { label: 'More', icon: 'more', color: 'rgba(229, 235, 249, 0.82)' },
];

const QUICK_PILLS = [
  { id: 'summarize', label: 'Summarize this page', icon: 'clipboard' },
  { id: 'plan', label: 'Plan my day', icon: 'calendarCheck' },
  { id: 'creative', label: 'Creative ideas', icon: 'sparkle' },
  { id: 'analyze', label: 'Analyze data', icon: 'bars' },
];

let dashboardRoot = null;
let dashboardApi = null;
let submitHandler = null;
let weatherState = { ...DEFAULT_WEATHER };
let unsubscribeChat = null;
let lastLoggedAssistantSignature = '';

function q(selector, root = dashboardRoot || document) {
  return root?.querySelector(selector) || null;
}

function qa(selector, root = dashboardRoot || document) {
  return Array.from(root?.querySelectorAll(selector) || []);
}

function setText(selector, value, root = dashboardRoot) {
  const el = q(selector, root);
  if (el) el.textContent = value;
}

function setTextAll(selector, value, root = dashboardRoot) {
  qa(selector, root).forEach((el) => { el.textContent = value; });
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
  }[char]));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function icon(name) {
  const common = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const paths = {
    sparkle: '<path d="M12 3l1.16 4.72L17 9l-3.84 1.28L12 15l-1.16-4.72L7 9l3.84-1.28Z"/><path d="M19 14l.7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7Z"/><path d="M5 4l.55 1.45L7 6l-1.45.55L5 8l-.55-1.45L3 6l1.45-.55Z"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><rect x="14" y="14" width="6" height="6" rx="1.2"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.04.04a2 2 0 0 1-2.82 2.82l-.04-.04A1.8 1.8 0 0 0 15 19.4a1.8 1.8 0 0 0-1 .6V20a2 2 0 0 1-4 0v-.04a1.8 1.8 0 0 0-1-.56 1.8 1.8 0 0 0-1.98.36l-.04.04a2 2 0 1 1-2.82-2.82l.04-.04A1.8 1.8 0 0 0 4.6 15a1.8 1.8 0 0 0-.6-1H4a2 2 0 0 1 0-4h.04a1.8 1.8 0 0 0 .56-1 1.8 1.8 0 0 0-.36-1.98l-.04-.04a2 2 0 1 1 2.82-2.82l.04.04A1.8 1.8 0 0 0 9 4.6a1.8 1.8 0 0 0 1-.6V4a2 2 0 0 1 4 0v.04a1.8 1.8 0 0 0 1 .56 1.8 1.8 0 0 0 1.98-.36l.04-.04a2 2 0 1 1 2.82 2.82l-.04.04A1.8 1.8 0 0 0 19.4 9c.2.34.4.67.6 1H20a2 2 0 0 1 0 4h-.04a1.8 1.8 0 0 0-.56 1Z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/>',
    pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    diamond: '<path d="M12 3 21 12 12 21 3 12Z"/>',
    droplet: '<path d="M12 3s6 6.1 6 11a6 6 0 0 1-12 0c0-4.9 6-11 6-11Z"/>',
    wind: '<path d="M4 8h12a3 3 0 1 0-3-3"/><path d="M4 13h15a3 3 0 1 1-3 3"/><path d="M4 18h7"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    cast: '<path d="M5 5h6"/><path d="M5 9h3"/><path d="M5 13a6 6 0 0 1 6 6"/><path d="M5 17a2 2 0 0 1 2 2"/><path d="M17 4l4 4-4 4"/><path d="M13 8h8"/>',
    skipBack: '<path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/>',
    skipForward: '<path d="m5 4 10 8-10 8V4Z"/><path d="M19 5v14"/>',
    pause: '<path d="M9 7v10"/><path d="M15 7v10"/>',
    navigator: '<circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-2.8 6.2-6.2 2.8 2.8-6.2Z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    notes: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="M9 15h6"/><path d="M15 15v4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
    message: '<path d="M21 15a3 3 0 0 1-3 3H8l-5 3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z"/><path d="M8 10h.01"/><path d="M12 10h.01"/><path d="M16 10h.01"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
    finance: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="m7 15 4-4 3 3 5-7"/><path d="M17 7h2v2"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/><circle cx="5" cy="5" r="1.2"/><circle cx="19" cy="19" r="1.2"/>',
    clipboard: '<path d="M9 4h6"/><path d="M10 2h4a2 2 0 0 1 2 2v1H8V4a2 2 0 0 1 2-2Z"/><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 12h6"/><path d="M9 16h4"/>',
    calendarCheck: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/><path d="M3 10h18"/><path d="m8 16 2 2 5-5"/>',
    bars: '<path d="M5 20V10"/><path d="M12 20V4"/><path d="M19 20v-7"/>',
    micWave: '<path d="M4 12v2"/><path d="M8 9v8"/><path d="M12 6v12"/><path d="M16 9v8"/><path d="M20 12v2"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    equalizer: '<path d="M4 14v5"/><path d="M8 10v9"/><path d="M12 5v14"/><path d="M16 11v8"/><path d="M20 8v11"/>',
  };
  return `<svg ${common}>${paths[name] || paths.sparkle}</svg>`;
}

function markSvg() {
  return `
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M6 24 16 6l10 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M16 12v6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="16" cy="22" r="1.4" fill="currentColor"/>
    </svg>
  `;
}

function weatherIcon(type, className = '') {
  if (type === 'cloud') {
    return `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M20 45h28a11 11 0 0 0 0-22 16 16 0 0 0-30-2 12 12 0 0 0 2 24Z" fill="rgba(224,232,245,.82)" stroke="rgba(255,255,255,.7)" stroke-width="1"/></svg>`;
  }
  if (type === 'rain') {
    return `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M18 38h30a10 10 0 0 0 0-20 16 16 0 0 0-29-1 11 11 0 0 0-1 21Z" fill="rgba(224,232,245,.78)" stroke="rgba(255,255,255,.62)" stroke-width="1"/><path d="M23 45l-3 7M34 45l-3 7M45 45l-3 7" stroke="#4fd8e8" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (type === 'partial') {
    return `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="38" cy="25" r="11" fill="#f5b942" filter="url(#adSunGlowSmall)"/><path d="M17 45h31a10 10 0 0 0 0-20 16 16 0 0 0-30-1 11 11 0 0 0-1 21Z" fill="rgba(224,232,245,.83)" stroke="rgba(255,255,255,.7)" stroke-width="1"/></svg>`;
  }
  return `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="12" fill="#f5b942" filter="url(#adSunGlowSmall)"/><g stroke="#f5b942" stroke-width="2" stroke-linecap="round"><path d="M32 8v8"/><path d="M32 48v8"/><path d="M8 32h8"/><path d="M48 32h8"/><path d="m15 15 6 6"/><path d="m43 43 6 6"/><path d="m49 15-6 6"/><path d="m21 43-6 6"/></g></svg>`;
}

function bigWeatherIcon() {
  return `
    <svg class="ad-weather-visual" viewBox="0 0 90 76" fill="none" aria-hidden="true">
      <defs>
        <filter id="adSunGlowSmall" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <circle cx="56" cy="25" r="14" fill="#f5b942" filter="url(#adSunGlowSmall)"/>
      <g stroke="#f5b942" stroke-width="2.2" stroke-linecap="round" opacity=".9">
        <path d="M56 3v9"/><path d="M56 38v9"/><path d="M34 25h9"/><path d="M69 25h9"/>
        <path d="m40 9 6 6"/><path d="m66 35 6 6"/><path d="m72 9-6 6"/>
      </g>
      <path d="M20 62h44a15 15 0 0 0 0-30 23 23 0 0 0-43-3 17 17 0 0 0-1 33Z" fill="url(#adCloudGrad)" stroke="rgba(255,255,255,.74)" stroke-width="1"/>
      <defs>
        <linearGradient id="adCloudGrad" x1="21" x2="63" y1="30" y2="65">
          <stop stop-color="#f4f7fb"/>
          <stop offset="1" stop-color="#91a0bc"/>
        </linearGradient>
      </defs>
    </svg>
  `;
}

function splitLetters(text) {
  return text.split('').map((letter) => `<span>${letter}</span>`).join('');
}

function renderForecast(forecast) {
  return forecast.map((day, index) => `
    <div class="ad-forecast-day" data-forecast-index="${index}">
      <div class="ad-forecast-name">${day.day}</div>
      ${weatherIcon(day.icon, 'ad-forecast-icon')}
      <div class="ad-forecast-temp">${day.hi}${DEG}/${day.lo}${DEG}</div>
    </div>
  `).join('');
}

function renderQuickAccess() {
  return QUICK_ITEMS.map((item) => `
    <div class="ad-quick-item">
      <button class="ad-quick-button" type="button" data-dashboard-action="${item.label}" style="--quick-color:${item.color}" aria-label="${item.label}">
        ${icon(item.icon)}
      </button>
      <span class="ad-quick-label">${item.label}</span>
    </div>
  `).join('');
}

function renderQuickPills() {
  return QUICK_PILLS.map((pill) => `
    <button class="ad-quick-pill" id="pill-${pill.id}" type="button" data-dashboard-pill="${pill.label}">
      ${icon(pill.icon)}
      <span>${pill.label}</span>
    </button>
  `).join('');
}

function renderWeatherContent({ compact = false } = {}) {
  const d = weatherState;
  if (compact) {
    return `
      <div class="ad-weather-compact-main">
        ${bigWeatherIcon()}
        <div class="ad-weather-compact-temp">${d.temp}${DEG}</div>
        <div class="ad-weather-compact-copy"><strong>${escapeHtml(d.condition)}</strong><span>Feels like ${d.feelsLike}${DEG}</span></div>
      </div>
      <div class="ad-weather-compact-stats">
        <span>${icon('diamond')}<strong>${d.high}${DEG}</strong><small>High</small></span>
        <span>${icon('sparkle')}<strong>${d.low}${DEG}</strong><small>Low</small></span>
        <span>${icon('droplet')}<strong>${d.precip}%</strong><small>Precip.</small></span>
        <span>${icon('wind')}<strong>${escapeHtml(d.wind)}</strong><small>Wind</small></span>
      </div>
    `;
  }
  return `
    <div class="ad-weather-main">
      ${bigWeatherIcon()}
      <div class="ad-temperature"><span data-weather-temp>${d.temp}</span><span class="ad-temp-unit">${DEG}<span data-weather-unit>${d.unit}</span></span></div>
      <div class="ad-weather-copy">
        <div class="ad-condition" data-weather-condition>${escapeHtml(d.condition)}</div>
        <div class="ad-feels" data-weather-feels>Feels like ${d.feelsLike}${DEG}</div>
      </div>
    </div>
    <div class="ad-weather-stats">
      <div class="ad-stat">${icon('diamond')}<strong data-weather-high>${d.high}${DEG}</strong><span>High</span></div>
      <div class="ad-stat">${icon('sparkle')}<strong data-weather-low>${d.low}${DEG}</strong><span>Low</span></div>
      <div class="ad-stat">${icon('droplet')}<strong data-weather-precip>${d.precip}%</strong><span>Precip.</span></div>
      <div class="ad-stat">${icon('wind')}<strong data-weather-wind>${escapeHtml(d.wind)}</strong><span data-weather-wind-unit>${escapeHtml(d.windUnit)}<br>Wind</span></div>
    </div>
    <div class="ad-weather-divider"></div>
    <div class="ad-forecast" data-weather-forecast>${renderForecast(d.forecast)}</div>
  `;
}

function formatChatTime(timestamp) {
  if (!timestamp) return '';
  if (/\b(?:AM|PM)\b/i.test(timestamp)) return timestamp;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function renderChatMessage(message) {
  const assistant = message.role === 'assistant';
  return `
    <div class="ad-chat-row ad-chat-row--${assistant ? 'assistant' : 'user'}">
      ${assistant ? `<span class="ad-chat-avatar">${markSvg()}</span>` : ''}
      <div class="ad-chat-bubble-wrap">
        <div class="ad-chat-bubble">${escapeHtml(message.text)}${message.richCard === 'weather' ? `<div class="ad-chat-weather">${renderWeatherContent({ compact: true })}</div>` : ''}</div>
        <time>${escapeHtml(formatChatTime(message.timestamp))}</time>
      </div>
    </div>
  `;
}

function renderChatFeed(messages = []) {
  const feed = q('#adDashboardChatFeed');
  if (!feed) return;
  const visible = messages.slice(-10);
  feed.innerHTML = visible.length
    ? visible.map(renderChatMessage).join('')
    : '<div class="ad-empty">La conversacion aparecera aqui.</div>';
  requestAnimationFrame(() => { feed.scrollTop = feed.scrollHeight; });
}

function dashboardChatCard() {
  return `
    <article class="ad-glass ad-dashboard-chat" aria-label="CHAT">
      <div class="ad-card-head ad-chat-head">
        <div class="ad-card-title">${icon('message')}<span>CHAT</span></div>
        <button class="ad-chat-refresh" id="adChatRefresh" type="button" aria-label="Actualizar conversación">${icon('refresh')}</button>
      </div>
      <div class="ad-dashboard-chat-feed" id="adDashboardChatFeed" aria-live="polite"></div>
      <form class="ad-chat-input-pill" id="adChatForm">
        <input id="adChatInput" type="text" placeholder="Escribe tu mensaje..." autocomplete="off" aria-label="Mensaje para Aester" />
        <button type="submit" aria-label="Enviar mensaje">${icon('send')}</button>
      </form>
    </article>
  `;
}

function dashboardTemplate() {
  return `
    <div class="ad-bg" aria-hidden="true">
      <div class="ad-aurora"></div>
      <div class="ad-stars" id="adStars"></div>
      <svg class="ad-mountains" viewBox="0 0 1600 320" preserveAspectRatio="none">
        <path d="M0 320V176l122-70 94 48 94-96 138 118 82-58 132 66 158-138 146 132 98-72 130 94 120-58 286 126v52Z" fill="#ffffff"/>
        <path d="M0 320V228l182-86 120 76 150-124 116 108 102-70 166 88 138-130 168 128 126-82 332 132v52Z" fill="#93b4d6" opacity=".5"/>
        <path d="M0 320V246l220-70 118 54 210-82 162 92 124-48 218 74 168-82 380 108v28Z" fill="#1c3351" opacity=".7"/>
      </svg>
    </div>

    <div class="ad-shell">
      <header class="ad-topbar" aria-label="AESTER dashboard header">
        <div class="ad-top-left">
          <div class="ad-logo-lockup">
            <div class="ad-logo-mark">${markSvg()}</div>
            <div class="ad-logo-word" aria-label="AESTER">${splitLetters('AESTER')}</div>
          </div>
        </div>

        <div class="ad-top-center" aria-label="Clock">
          <div class="ad-time" id="tbClock">10:24 AM</div>
          <div class="ad-date" id="tbDate">May 20, 2025</div>
          <div class="ad-time-glow"></div>
        </div>

        <div class="ad-top-right">
          <div class="ad-icon-row" aria-label="Toolbar">
            <button class="ad-icon-btn" type="button" data-toolbar-action="mini" aria-label="Mostrar Mini Aester" title="Mostrar u ocultar Mini Aester" aria-pressed="false">${icon('sparkle')}</button>
            <button class="ad-icon-btn" type="button" data-toolbar-action="history" aria-label="Ir al historial" title="Ir al historial del chat">${icon('history')}</button>
            <button class="ad-icon-btn" type="button" data-toolbar-action="settings" aria-label="Configuración" title="Abrir configuración">${icon('settings')}</button>
          </div>
          <div class="ad-top-divider"></div>
          <button class="ad-profile-btn" type="button" aria-label="Aester profile">
            <img class="ad-profile-avatar" src="./assets/aester/normal.webp" alt="" decoding="async" />
            <span class="ad-profile-name">Aester</span>
            <span class="ad-online-dot" aria-hidden="true"></span>
            <span class="ad-chevron">${icon('chevron')}</span>
          </button>
        </div>
      </header>

      <main class="ad-main">
        <section class="ad-left-column" aria-label="AESTER and chat">
          <div class="ad-hero-wordmark">
            <div class="ad-wordmark" aria-label="AESTER">${splitLetters('AESTER')}</div>
            <div class="ad-tagline" aria-label="your world, intelligently orchestrated">
              <span>your</span><span>world,</span><span>intelligently</span><span>orchestrated</span>
            </div>
          </div>

          ${dashboardChatCard()}
        </section>

        <section class="ad-orb-stage" aria-label="AESTER central orb">
          <div class="ad-orb-halo"></div>
          ${orbSvg()}
        </section>

        <section class="ad-right-column" aria-label="Weather, music and quick access">
          <article class="ad-glass ad-panel-right ad-weather-card" aria-label="WEATHER">
            <div class="ad-card-head">
              <div class="ad-card-title">${icon('plus')}<span>WEATHER</span></div>
              <div class="ad-weather-location"><span data-weather-city>${weatherState.city}</span><button type="button" class="ad-weather-refresh" aria-label="Actualizar clima">${icon('refresh')}</button></div>
            </div>
            ${renderWeatherContent()}
          </article>

          <article class="ad-glass ad-panel-right ad-music-card" aria-label="MUSIC">
            <div class="ad-card-head">
              <div class="ad-card-title">${icon('music')}<span>MUSIC</span></div>
              <div class="ad-card-right-note"><span>Now Playing</span>${icon('cast')}</div>
            </div>
            <div class="ad-music-main">
              <div class="ad-album-art" aria-hidden="true"></div>
              <div class="ad-track-info">
                <div class="ad-track-title" data-track-title>Spotify</div>
                <div class="ad-track-artist" data-track-artist>Requiere configuracion</div>
                <div class="ad-progress" aria-label="Track progress">
                  <div class="ad-progress-track"></div>
                  <div class="ad-progress-fill" data-track-progress></div>
                  <div class="ad-progress-handle" data-track-handle></div>
                </div>
                <div class="ad-progress-times"><span data-track-elapsed>01:42</span><span data-track-total>04:31</span></div>
              </div>
            </div>
            <div class="ad-player-controls" aria-label="Playback controls">
              <button class="ad-player-button" type="button" aria-label="Previous">${icon('skipBack')}</button>
              <button class="ad-player-button ad-player-button--primary" type="button" aria-label="Pause">${icon('pause')}</button>
              <button class="ad-player-button" type="button" aria-label="Next">${icon('skipForward')}</button>
            </div>
            <div class="ad-waveform" id="mcWave" aria-hidden="true"></div>
          </article>

          <article class="ad-glass ad-panel-right ad-quick-card" aria-label="QUICK ACCESS">
            <div class="ad-card-head">
              <div class="ad-card-title">${icon('grid')}<span>QUICK ACCESS</span></div>
            </div>
            <div class="ad-quick-grid">${renderQuickAccess()}</div>
          </article>
        </section>
      </main>

      <footer class="ad-bottom" aria-label="Assistant controls and status">
        <div class="ad-status-core">
          ${icon('equalizer')}
          <div>
            <div class="ad-status-title">AESTER Core v1.7.0</div>
            <div class="ad-status-sub" data-system-sub>Checking cognitive health</div>
          </div>
          <div class="ad-status-wave" aria-hidden="true"><i style="height:4px"></i><i style="height:9px"></i><i style="height:15px"></i><i style="height:8px"></i><i style="height:12px"></i></div>
        </div>

        <div class="ad-input-wrap">
          <form class="ad-input-pill" id="dashForm">
            <div class="ad-input-mark">${markSvg()}</div>
            <input class="ad-input" id="dashInput" type="text" placeholder="How can I help you today?" autocomplete="off" />
            <button class="ad-wave-icon" id="adVoiceButton" type="button" aria-label="Hablar con Aester" title="Hablar con Aester" data-voice-state="idle">${icon('micWave')}</button>
            <button class="ad-send" id="dashSend" type="submit" aria-label="Send">${icon('send')}</button>
          </form>
        </div>

        <div class="ad-quick-pills">${renderQuickPills()}</div>

        <div class="ad-process">
          <div>
            <div class="ad-process-label">Process Status</div>
            <div class="ad-process-value" data-system-status>Checking</div>
          </div>
          <div class="ad-ring-progress" aria-label="98%">
            <svg viewBox="0 0 50 50" aria-hidden="true">
              <circle class="ad-ring-bg" cx="25" cy="25" r="21"></circle>
              <circle class="ad-ring-fg" data-system-ring cx="25" cy="25" r="21" stroke-dasharray="131.95" stroke-dashoffset="2.64"></circle>
            </svg>
            <div class="ad-ring-label" data-system-score>0%</div>
          </div>
        </div>
      </footer>
    </div>
  `;
}

function orbSvg() {
  return `
    <svg class="ad-orb-svg" viewBox="0 0 520 520" role="img" aria-label="AESTER">
      <defs>
        <radialGradient id="adOrbCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#1b2441"/>
          <stop offset="52%" stop-color="#10172b"/>
          <stop offset="100%" stop-color="#05070d"/>
        </radialGradient>
        <linearGradient id="adOrbCoolWarm" x1="62" y1="86" x2="450" y2="442">
          <stop offset="0%" stop-color="#4fd8e8"/>
          <stop offset="34%" stop-color="#496dff"/>
          <stop offset="52%" stop-color="#b25cff"/>
          <stop offset="72%" stop-color="#37f0cf"/>
          <stop offset="100%" stop-color="#f5b942"/>
        </linearGradient>
        <linearGradient id="adOrbWarm" x1="110" y1="420" x2="420" y2="130">
          <stop offset="0%" stop-color="#f5b942"/>
          <stop offset="46%" stop-color="#ff9d6b"/>
          <stop offset="100%" stop-color="#4fd8e8"/>
        </linearGradient>
        <filter id="adOrbGlow" x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <path id="adTextUnderstand" d="M126 192 A154 154 0 0 1 214 108"/>
        <path id="adTextConnect" d="M330 108 A154 154 0 0 1 410 205"/>
        <path id="adTextElevate" d="M410 326 A154 154 0 0 1 322 412"/>
        <path id="adTextCreate" d="M198 412 A154 154 0 0 1 110 320"/>
      </defs>

      <line x1="260" y1="28" x2="260" y2="492" stroke="#4fd8e8" stroke-width="1" opacity=".45"/>
      <line x1="28" y1="260" x2="492" y2="260" stroke="#4fd8e8" stroke-width="1" opacity=".34"/>
      <circle cx="260" cy="260" r="126" fill="url(#adOrbCore)" opacity=".98"/>
      <circle cx="260" cy="260" r="92" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1"/>

      <g class="ad-ring-slow" filter="url(#adOrbGlow)">
        <circle cx="260" cy="260" r="190" fill="none" stroke="url(#adOrbCoolWarm)" stroke-width="8" stroke-dasharray="120 18 34 12 250 24" stroke-linecap="round"/>
        <circle cx="260" cy="260" r="176" fill="none" stroke="url(#adOrbWarm)" stroke-width="3" stroke-dasharray="52 10 170 16 80 18" stroke-linecap="round" opacity=".9"/>
      </g>
      <g class="ad-ring-medium">
        <circle cx="260" cy="260" r="158" fill="none" stroke="url(#adOrbCoolWarm)" stroke-width="5" stroke-dasharray="80 16 34 22 116 14" stroke-linecap="round" opacity=".95"/>
        <circle cx="260" cy="260" r="142" fill="none" stroke="#7feaff" stroke-width="1.2" stroke-dasharray="6 8" opacity=".65"/>
      </g>
      <g class="ad-ring-fast">
        <circle cx="260" cy="260" r="206" fill="none" stroke="rgba(79,216,232,.18)" stroke-width="1" stroke-dasharray="10 7"/>
        <circle cx="260" cy="260" r="218" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1" stroke-dasharray="2 12"/>
      </g>
      <g id="adOrbTicks"></g>

      <g fill="none" stroke="url(#adOrbCoolWarm)" stroke-width="1" opacity=".68">
        <path d="M87 260h58"/><path d="M375 260h58"/><path d="M260 87v58"/><path d="M260 375v58"/>
      </g>
      <g fill="rgba(222,233,255,.62)" font-size="11" font-family="Inter, sans-serif">
        <text><textPath href="#adTextUnderstand">UNDERSTAND</textPath></text>
        <text><textPath href="#adTextConnect">CONNECT</textPath></text>
        <text><textPath href="#adTextElevate">ELEVATE</textPath></text>
        <text><textPath href="#adTextCreate">CREATE</textPath></text>
      </g>
      <foreignObject class="ad-orb-center-foreign" x="150" y="226" width="220" height="94">
        <div xmlns="http://www.w3.org/1999/xhtml">
          <div class="ad-orb-brand" aria-label="AESTER">${splitLetters('AESTER')}</div>
          <div class="ad-orb-dots"><span></span><span></span><span></span><span></span></div>
        </div>
      </foreignObject>
      <circle cx="260" cy="260" r="234" fill="none" stroke="rgba(79,216,232,.16)" stroke-width="1"/>
    </svg>
  `;
}

function buildStars() {
  const stars = q('#adStars');
  if (!stars || stars.dataset.ready === 'true') return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 78; i += 1) {
    const star = document.createElement('i');
    const left = (7 + i * 37) % 97;
    const top = (3 + i * 29) % 74;
    const opacity = 0.15 + ((i * 11) % 48) / 100;
    const speed = 6 + ((i * 7) % 7);
    star.style.left = `${left}%`;
    star.style.top = `${top}%`;
    star.style.setProperty('--star-opacity', opacity.toFixed(2));
    star.style.setProperty('--star-speed', `${speed}s`);
    if (i % 9 === 0) {
      star.style.width = '3px';
      star.style.height = '3px';
    }
    frag.appendChild(star);
  }
  stars.appendChild(frag);
  stars.dataset.ready = 'true';
}

function buildOrbTicks() {
  const group = q('#adOrbTicks');
  if (!group || group.dataset.ready === 'true') return;
  const cx = 260;
  const cy = 260;
  const radius = 224;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 144; i += 1) {
    const angle = (i / 144) * Math.PI * 2 - Math.PI / 2;
    const major = i % 12 === 0;
    const mid = i % 6 === 0;
    const len = major ? 16 : mid ? 10 : 5;
    const inner = radius - len;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(cx + radius * Math.cos(angle)));
    line.setAttribute('y1', String(cy + radius * Math.sin(angle)));
    line.setAttribute('x2', String(cx + inner * Math.cos(angle)));
    line.setAttribute('y2', String(cy + inner * Math.sin(angle)));
    line.setAttribute('stroke', Math.cos(angle) > 0 && Math.sin(angle) > -0.35 ? '#f5b942' : '#4fd8e8');
    line.setAttribute('stroke-width', major ? '1.45' : mid ? '1' : '0.65');
    line.setAttribute('opacity', major ? '0.74' : mid ? '0.5' : '0.28');
    frag.appendChild(line);
  }
  group.appendChild(frag);
  group.dataset.ready = 'true';
}

function buildWaveform() {
  const wave = q('#mcWave');
  if (!wave || wave.dataset.ready === 'true') return;
  const heights = [10, 18, 29, 36, 28, 20, 14, 9, 16, 24, 34, 42, 31, 23, 16, 11, 18, 27, 38, 44, 33, 25, 15, 10, 14, 22, 30, 39, 28, 19, 12, 8, 13, 21, 31, 40, 32, 24, 16, 12, 18, 26, 35, 43, 34, 26, 19, 13, 25, 32, 41, 30, 22, 17, 29, 37, 45, 34, 26, 18];
  const frag = document.createDocumentFragment();
  heights.forEach((height, index) => {
    const bar = document.createElement('div');
    bar.className = 'ad-wavebar';
    bar.style.height = `${height}px`;
    bar.style.flex = '1 1 0';
    bar.style.animationDelay = `${index * 0.036}s`;
    bar.style.animationDuration = `${0.85 + (index % 6) * 0.12}s`;
    frag.appendChild(bar);
  });
  wave.appendChild(frag);
  wave.dataset.ready = 'true';
}

function updateForecast(forecast = DEFAULT_WEATHER.forecast) {
  qa('[data-weather-forecast]').forEach((container) => {
    container.innerHTML = renderForecast(forecast);
  });
}

export function setWeatherData(data = {}) {
  const d = { ...DEFAULT_WEATHER, ...data };
  weatherState = d;
  setTextAll('[data-weather-city]', d.city);
  setTextAll('[data-weather-temp]', d.temp);
  setTextAll('[data-weather-unit]', d.unit);
  setTextAll('[data-weather-condition]', d.condition);
  setTextAll('[data-weather-feels]', `Feels like ${d.feelsLike}${DEG}`);
  setTextAll('[data-weather-high]', `${d.high}${DEG}`);
  setTextAll('[data-weather-low]', `${d.low}${DEG}`);
  setTextAll('[data-weather-precip]', `${d.precip}%`);
  setTextAll('[data-weather-wind]', d.wind);
  qa('[data-weather-wind-unit]').forEach((el) => { el.innerHTML = `${d.windUnit}<br>Wind`; });
  updateForecast(d.forecast);
  renderChatFeed(getChatMessages());
}

export function setNowPlaying(data = {}) {
  const d = { ...DEFAULT_TRACK, ...data };
  const progress = clamp(Number(d.progress) || 0, 0, 100);
  setText('[data-track-title]', d.title);
  setText('[data-track-artist]', d.artist);
  setText('[data-track-elapsed]', d.elapsed);
  setText('[data-track-total]', d.total);
  const fill = q('[data-track-progress]');
  const handle = q('[data-track-handle]');
  if (fill) fill.style.width = `${progress}%`;
  if (handle) handle.style.left = `${progress}%`;
}

export function setSystemStatus(data = {}) {
  const d = { ...DEFAULT_STATUS, ...data };
  const score = clamp(Number(d.score) || 0, 0, 100);
  setText('[data-system-sub]', d.label);
  setText('[data-system-status]', d.status);
  setText('[data-system-score]', `${score}%`);
  const ring = q('[data-system-ring]');
  if (ring) {
    const circumference = 131.95;
    ring.setAttribute('stroke-dashoffset', String((circumference * (1 - score / 100)).toFixed(2)));
  }
}

async function refreshCognitiveHealth() {
  try {
    const response = await fetch('/api/cognitive-health', { headers: { Accept: 'application/json' } });
    const health = await response.json();
    const scores = { OPERATIONAL: 100, DEGRADED: 72, AUTH_REQUIRED: 55, PARTIAL_OUTAGE: 42, UNAVAILABLE: 15 };
    const labels = { OPERATIONAL: 'Operational', DEGRADED: 'Degraded', AUTH_REQUIRED: 'Auth required', PARTIAL_OUTAGE: 'Partial outage', UNAVAILABLE: 'Unavailable' };
    setSystemStatus({
      label: health.label || 'Cognitive health unavailable',
      status: labels[health.overall] || health.overall || 'Unavailable',
      score: scores[health.overall] ?? 15,
    });
  } catch {
    setSystemStatus({ label: 'No se pudo comprobar la salud cognitiva', status: 'Unavailable', score: 15 });
  }
}

export function setDashboardClock(data = {}) {
  const now = new Date();
  setText('#tbClock', data.time || now.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }));
  setText('#tbDate', data.date || now.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }));
}

function formatDuration(ms = 0) {
  const seconds = Math.max(0, Math.floor(Number(ms) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function applyModuleStatus(event) {
  const modules = event.detail?.modules || {};
  const weather = modules.weather || {};
  setWeatherData(weather.ok ? {
    city: [weather.city, weather.country].filter(Boolean).join(', '),
    temp: weather.temp,
    condition: weather.condition,
    feelsLike: weather.feelsLike,
    wind: weather.wind == null ? '--' : String(weather.wind),
    forecast: [],
  } : {
    city: weather.city || 'Clima no disponible',
    condition: weather.message || 'Error de n8n',
  });

  const spotify = modules.spotify || {};
  const duration = Number(spotify.durationMs || 0);
  const progress = Number(spotify.progressMs || 0);
  setNowPlaying(spotify.ok ? {
    title: spotify.title || 'Spotify',
    artist: spotify.artist || spotify.message || 'Sin reproduccion activa',
    elapsed: formatDuration(progress),
    total: formatDuration(duration),
    progress: duration ? (progress / duration) * 100 : 0,
  } : {
    title: 'Spotify',
    artist: spotify.message || 'Spotify no disponible',
    elapsed: '00:00',
    total: '00:00',
    progress: 0,
  });
}

export function onSubmitMessage(handler) {
  submitHandler = typeof handler === 'function' ? handler : null;
}

export function onQuickAction(id, handler) {
  const bind = () => {
    const button = document.getElementById(id);
    if (button && typeof handler === 'function') button.addEventListener('click', handler);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind, { once: true });
  } else {
    bind();
  }
}

function emitDashboardAction(detail) {
  window.dispatchEvent(new CustomEvent('aester-dashboard-action', { detail }));
}

function bindDashboardInteractions(options) {
  const form = q('#dashForm');
  const input = q('#dashInput');

  const openChat = (message = '') => {
    if (message) logAesterEvent('chat.message.sent', { length: message.length });
    if (typeof submitHandler === 'function' && message) {
      submitHandler(message);
      return;
    }
    if (message) submitChatMessage(message);
    q('#adChatInput')?.focus();
  };

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const message = input?.value.trim() || '';
    if (!message) return;
    if (input) input.value = '';
    openChat(message);
  });

  q('#adChatForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const chatInput = q('#adChatInput');
    const message = chatInput?.value.trim() || '';
    if (!message) return;
    if (chatInput) chatInput.value = '';
    await openChat(message);
  });

  q('#adChatRefresh')?.addEventListener('click', () => {
    renderChatFeed(getChatMessages());
    q('#adChatInput')?.focus();
  });

  qa('[data-dashboard-pill]').forEach((button) => {
    button.addEventListener('click', () => {
      const label = button.dataset.dashboardPill || '';
      emitDashboardAction({ type: 'quick-pill', label });
      openChat(label);
    });
  });

  qa('[data-dashboard-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const label = button.dataset.dashboardAction || '';
      emitDashboardAction({ type: 'quick-access', label });
      const item = QUICK_ITEMS.find((entry) => entry.label === label);
      if (item?.opensChat) q('#adChatInput')?.focus();
      else openAesterModule(label);
    });
  });

  qa('.ad-icon-btn, .ad-profile-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.toolbarAction || (button.classList.contains('ad-profile-btn') ? 'settings' : '');
      if (action === 'mini') {
        const visible = toggleMiniAester();
        button.setAttribute('aria-pressed', String(visible));
      } else if (action === 'history') {
        renderChatFeed(getChatMessages());
        const feed = q('#adDashboardChatFeed');
        feed?.scrollTo?.({ top: feed.scrollHeight, behavior: 'smooth' });
        requestAnimationFrame(() => q('#adChatInput')?.focus({ preventScroll: true }));
      } else if (action === 'settings') {
        openDashboardSettings();
      }
      emitDashboardAction({ type: 'toolbar', label: button.getAttribute('aria-label') || '', action });
    });
  });

  q('#adVoiceButton')?.addEventListener('click', () => {
    const state = q('#adVoiceButton')?.dataset.voiceState || 'idle';
    if (['listening', 'transcribing', 'speaking'].includes(state)) stopChatVoice();
    else toggleChatVoice();
  });

  subscribeAgentState(({ state }) => {
    const button = q('#adVoiceButton');
    if (!button) return;
    button.dataset.voiceState = state;
    button.setAttribute('aria-pressed', String(['listening', 'transcribing', 'speaking'].includes(state)));
    button.title = state === 'idle' ? 'Hablar con Aester' : `${state}. Pulsa para detener`;
  });

  q('.ad-music-card')?.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    openAesterModule('Music');
  });

  q('.ad-weather-card')?.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    openAesterModule('Weather');
  });

  q('.ad-weather-refresh')?.addEventListener('click', (event) => {
    event.stopPropagation();
    openAesterModule('Weather');
  });

  qa('.ad-player-button').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      openAesterModule('Music');
      emitDashboardAction({ type: 'music-control', label: button.getAttribute('aria-label') || '' });
    });
  });
}

function bindReturnHome() {
  const showHome = () => dashboardApi?.show();
  qa('.aester-brand, .aester-sidebar-logo, .aester-topbar-brand').forEach((node) => {
    if (node.dataset.dashboardHomeBound === 'true') return;
    node.dataset.dashboardHomeBound = 'true';
    node.style.cursor = 'pointer';
    node.addEventListener('click', showHome);
  });
}

export function initAesterDashboard(options = {}) {
  if (dashboardApi) {
    bindReturnHome();
    return dashboardApi;
  }

  dashboardRoot = document.getElementById('aester-dashboard-home');
  if (!dashboardRoot) {
    dashboardRoot = document.createElement('section');
    dashboardRoot.id = 'aester-dashboard-home';
    dashboardRoot.className = 'aester-dashboard-home';
    dashboardRoot.setAttribute('aria-label', 'AESTER Home Dashboard');
    document.body.prepend(dashboardRoot);
  }

  dashboardRoot.innerHTML = dashboardTemplate();
  dashboardRoot.setAttribute('aria-hidden', 'false');

  buildStars();
  buildOrbTicks();
  buildWaveform();
  setWeatherData();
  setNowPlaying();
  setSystemStatus();
  void refreshCognitiveHealth();
  window.setInterval(() => void refreshCognitiveHealth(), 30000);
  setDashboardClock();
  window.setInterval(() => setDashboardClock(), 30000);

  const show = () => {
    document.body.classList.add('aester-dashboard-mode');
    document.body.classList.remove('aester-chat-mode');
    dashboardRoot.setAttribute('aria-hidden', 'false');
  };

  const hide = ({ focusChat = true } = {}) => {
    show();
    if (focusChat) openAesterModule('Messages');
  };

  dashboardApi = {
    show,
    hide,
    setWeatherData,
    setNowPlaying,
    setSystemStatus,
    setDashboardClock,
  };

  window.addEventListener('aester-modules-status', applyModuleStatus);
  initAesterModules(dashboardRoot);
  initMiniAester(dashboardRoot);
  initDashboardSettings(dashboardRoot);
  bindDashboardInteractions(options);
  unsubscribeChat?.();
  const existingMessages = getChatMessages();
  const existingAssistant = [...existingMessages].reverse().find((message) => message.role === 'assistant');
  lastLoggedAssistantSignature = existingAssistant
    ? `${existingAssistant.timestamp || ''}:${existingAssistant.text || ''}`
    : '';
  unsubscribeChat = subscribeChatMessages((messages) => {
    renderChatFeed(messages);
    const latest = messages.at(-1);
    const signature = latest?.role === 'assistant' ? `${latest.timestamp || ''}:${latest.text || ''}` : '';
    if (signature && signature !== lastLoggedAssistantSignature) {
      lastLoggedAssistantSignature = signature;
      logAesterEvent('chat.response.received', { length: String(latest.text || '').length });
    }
  });
  bindReturnHome();
  show();
  runAesterIntro().catch(() => {});

  window.__aesterDashboard = dashboardApi;
  window.__aesterShowDashboard = show;
  window.__aesterHideDashboard = hide;

  return dashboardApi;
}
