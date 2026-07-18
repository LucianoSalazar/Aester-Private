/**
 * AESTER — HUD Bento Module
 * ─────────────────────────────────────────────────────────
 * Gestión visual del topbar y bento cards.
 * SOLO interfaz. No toca backend, chat, IA, voz ni memoria.
 * ─────────────────────────────────────────────────────────
 */

// ─── Constantes ───────────────────────────────────────────

const DÍAS   = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES  = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

// Intervalos moderados para no saturar la UI
const CLOCK_INTERVAL_MS       = 1000;
const SYSTEM_REFRESH_INTERVAL = 2500;

// Estado de agente → texto + clase
const AGENT_STATE_MAP = {
  idle:       { text: 'Aester Online',     cls: 'is-idle'      },
  thinking:   { text: 'Pensando...',       cls: 'is-thinking'  },
  responding: { text: 'Respondiendo',      cls: 'is-speaking'  },
  speaking:   { text: 'Hablando',          cls: 'is-speaking'  },
  listening:  { text: 'Escuchando...',     cls: 'is-listening' },
  error:      { text: 'En pausa',          cls: 'is-idle'      },
};

// ─── Referencias al DOM ───────────────────────────────────

let _topbar       = null;
let _dotEl        = null;
let _statusText   = null;
let _clockTime    = null;
let _clockDate    = null;
let _modeEl       = null;
let _cpuFill      = null;
let _cpuVal       = null;
let _ramFill      = null;
let _ramVal       = null;

let _clockTimer   = null;
let _sysTimer     = null;
let _initialized  = false;

// ─── Reloj ────────────────────────────────────────────────

function padTwo(n) {
  return String(n).padStart(2, '0');
}

function updateClock() {
  if (!_clockTime) return;
  try {
    const now = new Date();
    const h   = padTwo(now.getHours());
    const m   = padTwo(now.getMinutes());
    const s   = padTwo(now.getSeconds());
    _clockTime.textContent = `${h}:${m}:${s}`;
    if (_clockDate) {
      const dia  = DÍAS[now.getDay()];
      const dom  = padTwo(now.getDate());
      const mes  = MESES[now.getMonth()];
      _clockDate.textContent = `${dia} ${dom} ${mes}`;
    }
  } catch {
    // Silencioso
  }
}

// ─── Estado del agente ────────────────────────────────────

function updateAgentState(state) {
  if (!_statusText || !_dotEl || !_topbar) return;
  try {
    const current = document.querySelector('.aester-topbar-status');
    if (!current) return;

    // Remover clases previas de estado
    ['is-idle', 'is-thinking', 'is-speaking', 'is-listening'].forEach(
      (c) => current.classList.remove(c)
    );

    const mapped = AGENT_STATE_MAP[state] || AGENT_STATE_MAP.idle;
    current.classList.add(mapped.cls);
    _statusText.textContent = mapped.text;
  } catch {
    // Silencioso
  }
}

// ─── Datos del sistema (usa system-monitor existente) ─────

function syncSystemMetrics() {
  if (!_cpuFill && !_ramFill) return;
  try {
    // Leer del system-monitor existente: #cpu-value y #mem-value
    const cpuEl = document.getElementById('cpu-value');
    const memEl = document.getElementById('mem-value');

    let cpuPct  = 0;
    let ramPct  = 0;

    if (cpuEl) {
      // Formato: "45%" → 45
      cpuPct = parseFloat(cpuEl.textContent) || 0;
    }

    if (memEl) {
      // Formato: "4.2 / 16.0 GB" → calculamos porcentaje
      const memText = memEl.textContent || '';
      const parts = memText.match(/([\d.]+)\s*\/\s*([\d.]+)/);
      if (parts) {
        const used  = parseFloat(parts[1]) || 0;
        const total = parseFloat(parts[2]) || 1;
        ramPct = Math.min((used / total) * 100, 100);
      }
    }

    if (_cpuFill) {
      _cpuFill.style.width = `${Math.max(2, Math.min(cpuPct, 100)).toFixed(0)}%`;
    }
    if (_cpuVal) {
      _cpuVal.textContent = cpuEl ? (cpuEl.textContent || '—') : '—';
    }
    if (_ramFill) {
      _ramFill.style.width = `${Math.max(2, Math.min(ramPct, 100)).toFixed(0)}%`;
    }
    if (_ramVal) {
      _ramVal.textContent = memEl ? (memEl.textContent || '—') : '—';
    }
  } catch {
    // Silencioso
  }
}

// ─── Modo actual ──────────────────────────────────────────

function syncModeDisplay() {
  if (!_modeEl) return;
  try {
    // Leer del elemento que ya gestiona el modo en la UI existente
    const modeSource = document.getElementById('aester-current-mode');
    if (modeSource && modeSource.textContent.trim()) {
      _modeEl.textContent = modeSource.textContent.trim();
    }
  } catch {
    // Silencioso
  }
}

// ─── Modo Lite (linked a powersave existente) ─────────────

function applyLiteMode(active) {
  document.body.classList.toggle('aester-lite-mode', active);
}

function bindPowerSave() {
  try {
    // El módulo powersave.js emite 'aester-powersave' o 'powersave-changed'
    window.addEventListener('aester-powersave', (e) => {
      applyLiteMode(!!e.detail?.active);
    });
    window.addEventListener('powersave-changed', (e) => {
      applyLiteMode(!!e.detail);
    });

    // También hook al botón Eco existente (como backup)
    const ecoBtn = document.getElementById('powersave-btn');
    if (ecoBtn) {
      const observer = new MutationObserver(() => {
        applyLiteMode(ecoBtn.classList.contains('active') || ecoBtn.getAttribute('aria-pressed') === 'true');
      });
      observer.observe(ecoBtn, { attributes: true, attributeFilter: ['class', 'aria-pressed'] });
    }
  } catch {
    // Silencioso
  }
}

// ─── Bindear estado del agente ────────────────────────────

function bindAgentState() {
  try {
    window.addEventListener('agent-state', (e) => {
      updateAgentState(e.detail || 'idle');
    });
  } catch {
    // Silencioso
  }
}

// ─── Clima: leer del DOM existente ────────────────────────

function syncWeatherDisplay() {
  try {
    const cityEl = document.getElementById('aester-weather-city');
    const tempEl = document.getElementById('aester-weather-temp');
    const descEl = document.getElementById('aester-weather-desc');

    const bentoCityEl = document.getElementById('hud-bento-weather-city');
    const bentoTempEl = document.getElementById('hud-bento-weather-temp');
    const bentoDescEl = document.getElementById('hud-bento-weather-desc');

    if (bentoCityEl && cityEl) {
      bentoCityEl.textContent = cityEl.textContent || 'Sin ubicación';
    }
    if (bentoTempEl && tempEl) {
      bentoTempEl.textContent = tempEl.textContent || '--°';
    }
    if (bentoDescEl && descEl) {
      bentoDescEl.textContent = descEl.textContent || 'Clima no conectado';
    }
  } catch {
    // Silencioso
  }
}

// ─── Tick periódico de sincronización ────────────────────

function startSyncLoop() {
  // Sync inmediata
  syncSystemMetrics();
  syncModeDisplay();
  syncWeatherDisplay();

  // Loop moderado (no agresivo)
  _sysTimer = setInterval(() => {
    syncSystemMetrics();
    syncModeDisplay();
    syncWeatherDisplay();
  }, SYSTEM_REFRESH_INTERVAL);
}

// ─── Inicialización ───────────────────────────────────────

export function initHudBento() {
  if (_initialized) return;

  try {
    _topbar     = document.getElementById('aester-topbar');
    _dotEl      = document.querySelector('.aester-topbar-dot');
    _statusText = document.getElementById('hud-status-text');
    _clockTime  = document.getElementById('hud-clock-time');
    _clockDate  = document.getElementById('hud-clock-date');
    _modeEl     = document.getElementById('hud-bento-mode-name');
    _cpuFill    = document.getElementById('hud-bento-cpu-fill');
    _cpuVal     = document.getElementById('hud-bento-cpu-val');
    _ramFill    = document.getElementById('hud-bento-ram-fill');
    _ramVal     = document.getElementById('hud-bento-ram-val');

    if (!_topbar) {
      // El HTML del topbar no fue insertado — salir silenciosamente
      return;
    }

    // Arrancar reloj
    updateClock();
    _clockTimer = setInterval(updateClock, CLOCK_INTERVAL_MS);

    // Sincronizar datos
    startSyncLoop();

    // Suscribirse a eventos
    bindAgentState();
    bindPowerSave();

    // Animación de entrada de las bento cards
    const cards = document.querySelectorAll('.aester-bento-card');
    cards.forEach((card, i) => {
      card.style.opacity = '0';
      card.style.transform = 'translateY(10px)';
      setTimeout(() => {
        card.style.transition = 'opacity 480ms ease, transform 480ms ease';
        card.style.opacity = '1';
        card.style.transform = 'translateY(0)';
      }, 120 + i * 80);
    });

    _initialized = true;
  } catch (err) {
    // Nunca bloquear el arranque
    console.warn('[HUD Bento] Error de inicialización (no crítico):', err);
  }
}

/**
 * Limpieza (si se necesita en el futuro)
 */
export function destroyHudBento() {
  if (_clockTimer) clearInterval(_clockTimer);
  if (_sysTimer)   clearInterval(_sysTimer);
  _initialized = false;
}
