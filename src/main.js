// ── OpenClaw JARVIS UI — 主入口 ──

// 設定載入（最先）
import { loadConfig } from './config/config-loader.js';
import { initTheme } from './config/theme.js';
import { applyAesterTokens } from './ui/theme/tokens.js';

// 核心
import { initAudio, initAudioControls, getAnalyser, getAudioData, getFrequencyData, getAudioLevel, calculateAudioMetrics, updateAudioWave, setZoomCallback } from './core/audio.js';

// 元件
import { initChat, updateUserActivity } from './components/chat.js';
import { showNotification } from './components/notifications.js';
import { initSystemMonitor } from './components/system-monitor.js';
import { initTabs } from './components/tabs.js';
import { initTasks } from './components/tasks.js';
import { initSkills } from './components/skills.js';
import { initMemory } from './components/memory.js';
import { initSchedule } from './components/schedule.js';
import { initControls, setCallbacks, applyVisualControlState, getAudioReactivity, getAudioSensitivity } from './components/controls.js';
import { bootstrapUiSettings } from './components/ui-settings.js';
import { initSpectrumCollapse, drawSpectrumAnalyzer, drawCircularVisualizer, drawWaveform, initVisualizers, resizeAllCanvases } from './components/spectrum.js';
import { initDraggablePanels } from './components/draggable.js';
import { initTimestamp } from './components/timestamp.js';
import { initThoughtStream } from './components/thought-stream.js';
import { initMobileToolbar } from './components/mobile-toolbar.js';
import { initPowerSave, isPowerSave } from './components/powersave.js';
import { initNucleusToggle } from './components/nucleus-toggle.js';
import { initDrawerManager } from './ui/shell/drawer-manager.js';
import { initConstellationPresence, sendConstellationCommand, updateConstellationAudio } from './ui/constellation/constellation-presence.js';
import { initHudBento } from './components/hud-bento.js';
import { initAesterDashboard } from './dashboard/aester-dashboard.js';

document.addEventListener('DOMContentLoaded', async function () {
  if (window.__AESTER_DESKTOP_APP__ === true) {
    document.body.classList.add('aester-desktop-webview');
  }

  applyAesterTokens();

  // 載入設定
  const [config] = await Promise.all([
    loadConfig(),
    bootstrapUiSettings(),
  ]);
  
  // 初始化主題系統（最早執行，確保 CSS 變數正確）
  initTheme();
  initAesterDashboard();

  // 動態更新 HTML 中的個人化文字
  document.title = config.name || 'Aester';
  const agentName = config.agent?.name || 'Aester';
  const chatLabel = document.querySelector('.terminal-panel.chat-panel .terminal-header span');
  if (chatLabel) chatLabel.textContent = `Chat con ${agentName}`;

  // 設定 agent prefix CSS 變數
  const emoji = config.agent?.emoji || 'A';
  document.documentElement.style.setProperty('--agent-prefix', `"${agentName} ${emoji} "`);

  // 元件初始化
  initChat();
  initTabs();
  initTasks();
  initSkills();
  initMemory();
  initSchedule();
  initControls();
  initPowerSave();
  initNucleusToggle();
  initSpectrumCollapse();
  initSystemMonitor();
  initVisualizers();
  initTimestamp();
  initAudioControls();
  initDrawerManager();
  initConstellationPresence();

  // Aester HUD — interfaz visual (nunca bloquea el arranque)
  try { initHudBento(); } catch (e) { console.warn('[HUD] init warning (no crítico):', e); }

  // 控制滑桿回呼（連結場景）
  setCallbacks({
    onDistortion: () => {},
    onResolution: () => {},
  });

  // 音訊 → 場景 zoom 回呼
  setZoomCallback(() => {});

  // Mapeo de estados reales de Aester a la constelacion recuperada.
  const ORB_STATE_MAP = {
    idle: 'REPOSO',
    hotword: 'ATENCION',
    listening: 'ESCUCHANDO',
    transcribing: 'COMPRENDIENDO',
    thinking: 'PENSANDO',
    processing: 'PENSANDO',
    responding: 'HABLANDO',
    speaking: 'HABLANDO',
    executing: 'EJECUTANDO',
    muted: 'SILENCIADA',
    error: 'ERROR',
    degraded: 'CONFUSION',
  };

  function orbSend(command, ...args) {
    return sendConstellationCommand(command, ...args);
  }

  window.__aesterOrbSend = orbSend;

  orbSend('updateState', 'REPOSO');
  orbSend('updatePerformance', 80);

  // Orb 狀態文字（agent-state → #orb-status）
  const orbStatus = document.getElementById('orb-status');
  const listeningBadge = document.getElementById('aester-listening-badge');
  if (orbStatus) {
    const labels = { idle: 'En calma', listening: 'Escuchando...', transcribing: 'Comprendiendo...', thinking: 'Pensando...', processing: 'Pensando...', executing: 'Ejecutando...', responding: 'Hablando...', speaking: 'Hablando...', muted: 'Silenciado', error: 'Error', degraded: 'Degradado' };
    window.addEventListener('agent-state', (e) => {
      orbStatus.textContent = labels[e.detail] || e.detail.toUpperCase();
      orbStatus.className = 'scanner-id state-' + (e.detail || 'idle');

      orbSend('updateState', ORB_STATE_MAP[e.detail] || 'REPOSO');

      if (listeningBadge) {
        if (e.detail === 'listening') {
          listeningBadge.classList.remove('aester-hidden');
        } else {
          listeningBadge.classList.add('aester-hidden');
        }
      }

      // 狀態視覺回饋：揃描線速度 + 粒子活躍度
      const scannerLine = document.querySelector('.scanner-line');
      const scannerFrame = document.querySelector('.scanner-frame');
      if (scannerLine) {
        switch (e.detail) {
          case 'thinking':
            scannerLine.style.animationDuration = '1.5s';
            scannerFrame?.classList.add('state-active');
            break;
          case 'responding':
            scannerLine.style.animationDuration = '2.5s';
            scannerFrame?.classList.add('state-active');
            break;
          default:
            scannerLine.style.animationDuration = '4s';
            scannerFrame?.classList.remove('state-active');
        }
      }
    });
  }

  // Orb 右側 meta（channel + 訊息數）
  const orbMeta = document.getElementById('orb-meta');
  if (orbMeta) {
    let msgCount = 0;
    let channelName = '';

    const updateMeta = () => {
      orbMeta.textContent = channelName
        ? `${channelName}${msgCount ? ` - ${msgCount} MSGS` : ''}`
        : (msgCount ? `${msgCount} MSGS` : '');
    };

    // 初始化：從 server 拿 channel + 今日計數
    fetch('/api/status').then(r => r.json()).then(d => {
      channelName = (d.channel || '').toUpperCase();
      msgCount = d.msgCount || 0;
      updateMeta();
    }).catch(() => {});

    // 每次發訊息後更新計數
    window.addEventListener('agent-state', (e) => {
      if (e.detail === 'thinking') { msgCount++; updateMeta(); }
    });
  }

  // 使用者活動追蹤
  const currentModeLabel = document.getElementById('aester-current-mode');
  if (currentModeLabel) {
    const modeLabels = {
      normal: 'Balanceado',
      escucha: 'Escucha',
      pensando: 'Pensando',
      hablando: 'Hablando',
      alegre: 'Alegre',
      tarot: 'Tarot',
      gym: 'Gym',
      periodista: 'Periodista',
      psicologo: 'Psicólogo',
    };
    window.addEventListener('aester-avatar-state-change', (event) => {
      currentModeLabel.textContent = modeLabels[event.detail?.state] || 'Balanceado';
    });
  }

  document.addEventListener('mousemove', updateUserActivity);
  document.addEventListener('keydown', updateUserActivity);

  // Servicios legacy no visuales: se inicializan sin bloquear ni crear una segunda intro.
  initAudio();
  if (!document.body.classList.contains('aester-dashboard-mode')) {
    initDraggablePanels();
    initThoughtStream();
    initMobileToolbar();
  }

  // Three.js 場景
  applyVisualControlState();
  
  // 暴露 resetAnomaly 供 Controls 使用
  window.__jarvisResetAnomaly = () => {};
  
  // 視窗大小變更
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      resizeAllCanvases();
    });
  });

  // 主動畫循環
  let lastFrameTime = 0;
  function animate(now) {
    requestAnimationFrame(animate);

    // 頁面隱藏時完全暫停
    if (window.__jarvisHiddenPause?.()) return;
    // El dashboard nuevo no usa los canvas legacy; evitar repaints invisibles.
    if (document.body.classList.contains('aester-dashboard-mode')) return;

    // 省電模式：限制 15fps
    if (isPowerSave()) {
      if (now - lastFrameTime < 66) return; // ~15fps
      lastFrameTime = now;
    }

    const analyser = getAnalyser();
    const frequencyData = getFrequencyData();
    const audioData = getAudioData();
    const audioSensitivity = getAudioSensitivity();
    const audioReactivity = getAudioReactivity();

    // 音訊視覺化（僅在有分析器且非省電時）
    let audioLevel = 0;
    if (analyser && !isPowerSave()) {
      // 先填充數據（一幀只讀一次）
      analyser.getByteFrequencyData(frequencyData);
      analyser.getByteTimeDomainData(audioData);
      audioLevel = getAudioLevel(audioSensitivity);  // 使用已填充的 frequencyData
      drawCircularVisualizer(frequencyData, audioSensitivity, audioReactivity);
      drawSpectrumAnalyzer(frequencyData, audioSensitivity);
      updateAudioWave(audioReactivity, audioSensitivity);
      calculateAudioMetrics(audioSensitivity);
    }
    updateConstellationAudio(Math.min(1, audioLevel / 128));

    // 波形圖（省電時不畫）
    if (!isPowerSave()) {
      drawWaveform(analyser ? audioData : null);
    }

    // 3D 場景
  }
  animate(0);

  // 1. Ocultar en pausa (Background/Blur)
  let hiddenPause = false;
  document.addEventListener('visibilitychange', () => {
    hiddenPause = document.hidden;
  });
  window.__jarvisHiddenPause = () => hiddenPause;

  // ══ FASE 3: Activar skin gold de jarvis-ai-mod ══
  document.body.classList.add('aester-skin-gold');

  // 2. Control de Modo Claro / Ultra Premium
  const themeToggleBtn = document.querySelector('.aester-theme-toggle');
  if (themeToggleBtn) {
    const savedTheme = localStorage.getItem('aester-theme-mode') || 'dark';
    const isLight = savedTheme === 'light';
    document.body.classList.toggle('aester-theme-light', isLight);
    themeToggleBtn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
    const label = themeToggleBtn.querySelector('[data-theme-label]');
    if (label) label.textContent = isLight ? 'Claro' : 'Oscuro';

    themeToggleBtn.addEventListener('click', () => {
      const isNowLight = document.body.classList.toggle('aester-theme-light');
      localStorage.setItem('aester-theme-mode', isNowLight ? 'light' : 'dark');
      themeToggleBtn.setAttribute('aria-pressed', isNowLight ? 'true' : 'false');
      if (label) label.textContent = isNowLight ? 'Claro' : 'Oscuro';
    });
  }
});

// PWA Service Worker 註冊
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

/* ══════════════════════════════════════════════════════════════════
   PANEL DE PERSONALIZACIÓN VISUAL — AESTER Desktop
   localStorage persistence · defensivo · sin tocar backend
══════════════════════════════════════════════════════════════════ */
(function initAesterVisualPanel() {
  const LS_KEY = 'aester-visual-prefs';

  // Paletas de color para el orbe (mismos tokens que ui.py de jarvis-ai-mod)
  const ORB_COLOR_PALETTES = {
    gold:   { PRI: '#f59e0b', PRI_DIM: '#78350f', TEXT: '#fde68a', BG: '#0f0a02' },
    cyan:   { PRI: '#00d4ff', PRI_DIM: '#005f77', TEXT: '#7aeeff', BG: '#050c14' },
    violet: { PRI: '#a855f7', PRI_DIM: '#5b21b6', TEXT: '#c084fc', BG: '#07030f' },
    green:  { PRI: '#00ff88', PRI_DIM: '#006633', TEXT: '#7affcc', BG: '#040e08' },
    red:    { PRI: '#ff3b30', PRI_DIM: '#7a1a15', TEXT: '#ffaaaa', BG: '#0e0404' },
    white:  { PRI: '#e2e8f0', PRI_DIM: '#64748b', TEXT: '#cbd5e1', BG: '#050a14' },
  };

  // Defaults
  const DEFAULTS = {
    color: 'gold',
    size: 'normal',
    glow: 'normal',
    bg: 'dark',
    fxParticles: true,
    fxGlow: true,
    fxAnim: false,
  };

  // Cargar prefs de localStorage
  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      return { ...DEFAULTS, ...saved };
    } catch { return { ...DEFAULTS }; }
  }

  // Guardar prefs
  function savePrefs(prefs) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch {}
  }

  // Aplicar paleta de color al orbe iframe + CSS vars del body
  function applyOrbColor(color) {
    const palette = ORB_COLOR_PALETTES[color] || ORB_COLOR_PALETTES.gold;
    // Actualizar CSS vars del body para que hud-skin.css reaccione
    document.body.setAttribute('data-orb-color', color);
    // Enviar al iframe del orbe
    if (window.__aesterOrbSend) {
      window.__aesterOrbSend('setThemeColors', palette);
    }
  }

  // Aplicar tamaño del orbe
  function applyOrbSize(size) {
    document.body.classList.remove('orb-compact', 'orb-large');
    if (size === 'compact') document.body.classList.add('orb-compact');
    if (size === 'large')   document.body.classList.add('orb-large');
    document.body.setAttribute('data-orb-size', size);
  }

  // Aplicar intensidad del glow
  function applyOrbGlow(glow) {
    document.body.setAttribute('data-orb-glow', glow);
    if (window.__aesterOrbSend) {
      const qualityMap = { soft: 50, normal: 80, high: 100 };
      window.__aesterOrbSend('updatePerformance', qualityMap[glow] || 80);
    }
  }

  // Aplicar estilo de fondo
  function applyOrbBg(bg) {
    document.body.setAttribute('data-orb-bg', bg);
  }

  // Aplicar efectos visuales
  function applyFxParticles(active) {
    document.body.classList.toggle('fx-no-particles', !active);
  }
  function applyFxGlow(active) {
    document.body.classList.toggle('fx-no-glow', !active);
  }
  function applyFxAnim(active) {
    document.body.classList.toggle('fx-anim-intense', active);
  }

  // Aplicar todas las prefs de una vez
  function applyAllPrefs(prefs) {
    applyOrbColor(prefs.color);
    applyOrbSize(prefs.size);
    applyOrbGlow(prefs.glow);
    applyOrbBg(prefs.bg);
    applyFxParticles(prefs.fxParticles);
    applyFxGlow(prefs.fxGlow);
    applyFxAnim(prefs.fxAnim);
  }

  // Sincronizar UI del panel a los valores actuales
  function syncPanelUI(prefs) {
    // Colores
    document.querySelectorAll('[data-orb-color]').forEach(btn => {
      const isSel = btn.dataset.orbColor === prefs.color;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    // Tamaño
    document.querySelectorAll('[data-orb-size]').forEach(btn => {
      const isSel = btn.dataset.orbSize === prefs.size;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    // Glow
    document.querySelectorAll('[data-orb-glow]').forEach(btn => {
      const isSel = btn.dataset.orbGlow === prefs.glow;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    // Fondo
    document.querySelectorAll('[data-orb-bg]').forEach(btn => {
      const isSel = btn.dataset.orbBg === prefs.bg;
      btn.classList.toggle('is-selected', isSel);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    // Efectos
    const pCheck = document.getElementById('avp-fx-particles');
    const gCheck = document.getElementById('avp-fx-glow');
    const aCheck = document.getElementById('avp-fx-anim');
    if (pCheck) pCheck.checked = prefs.fxParticles;
    if (gCheck) gCheck.checked = prefs.fxGlow;
    if (aCheck) aCheck.checked = prefs.fxAnim;
  }

  // Abrir / cerrar panel
  function openPanel() {
    const panel = document.getElementById('aester-visual-panel');
    const btn   = document.getElementById('aester-customize-btn');
    if (!panel) return;
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
    btn?.classList.add('is-open');
    // Foco accesible
    setTimeout(() => {
      const closeBtn = document.getElementById('avp-close');
      closeBtn?.focus();
    }, 350);
  }

  function closePanel() {
    const panel = document.getElementById('aester-visual-panel');
    const btn   = document.getElementById('aester-customize-btn');
    if (!panel) return;
    panel.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    btn?.classList.remove('is-open');
    document.getElementById('aester-customize-btn')?.focus();
  }

  // Init: esperar DOM listo
  function init() {
    const prefs = loadPrefs();

    // Aplicar prefs persistidas al arrancar
    // El iframe puede no estar listo aún; orbSend es defensivo
    applyAllPrefs(prefs);
    syncPanelUI(prefs);

    // Cuando el iframe cargue, re-aplicar color (sobrescribe el default gold del load handler)
    const orbIframe = document.getElementById('aester-neural-orb');
    if (orbIframe) {
      orbIframe.addEventListener('load', () => {
        applyOrbColor(prefs.color);
        applyOrbGlow(prefs.glow);
      });
    }

    // ── Eventos del botón de abrir
    document.getElementById('aester-customize-btn')?.addEventListener('click', openPanel);

    // ── Cerrar con X
    document.getElementById('avp-close')?.addEventListener('click', closePanel);

    // ── Cerrar al click en el overlay
    document.getElementById('avp-overlay')?.addEventListener('click', closePanel);

    // ── Cerrar con Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.getElementById('aester-visual-panel')?.classList.contains('is-open')) {
        closePanel();
      }
    });

    // ── Selección de color
    document.querySelectorAll('[data-orb-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.orbColor;
        prefs.color = color;
        applyOrbColor(color);
        syncPanelUI(prefs);
        savePrefs(prefs);
      });
    });

    // ── Selección de tamaño
    document.querySelectorAll('[data-orb-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        const size = btn.dataset.orbSize;
        prefs.size = size;
        applyOrbSize(size);
        syncPanelUI(prefs);
        savePrefs(prefs);
      });
    });

    // ── Selección de glow
    document.querySelectorAll('[data-orb-glow]').forEach(btn => {
      btn.addEventListener('click', () => {
        const glow = btn.dataset.orbGlow;
        prefs.glow = glow;
        applyOrbGlow(glow);
        syncPanelUI(prefs);
        savePrefs(prefs);
      });
    });

    // ── Selección de fondo
    document.querySelectorAll('[data-orb-bg]').forEach(btn => {
      btn.addEventListener('click', () => {
        const bg = btn.dataset.orbBg;
        prefs.bg = bg;
        applyOrbBg(bg);
        syncPanelUI(prefs);
        savePrefs(prefs);
      });
    });

    // ── Efectos fx
    document.getElementById('avp-fx-particles')?.addEventListener('change', (e) => {
      prefs.fxParticles = e.target.checked;
      applyFxParticles(prefs.fxParticles);
      savePrefs(prefs);
    });
    document.getElementById('avp-fx-glow')?.addEventListener('change', (e) => {
      prefs.fxGlow = e.target.checked;
      applyFxGlow(prefs.fxGlow);
      savePrefs(prefs);
    });
    document.getElementById('avp-fx-anim')?.addEventListener('change', (e) => {
      prefs.fxAnim = e.target.checked;
      applyFxAnim(prefs.fxAnim);
      savePrefs(prefs);
    });

    // ── Reset
    document.getElementById('avp-reset')?.addEventListener('click', () => {
      Object.assign(prefs, DEFAULTS);
      applyAllPrefs(prefs);
      syncPanelUI(prefs);
      savePrefs(prefs);
      // Notificar al usuario sutilmente
      const resetBtn = document.getElementById('avp-reset');
      if (resetBtn) {
        const orig = resetBtn.textContent;
        resetBtn.textContent = '✓ Restablecido';
        setTimeout(() => { resetBtn.textContent = orig; }, 1800);
      }
    });
  }

  // Ejecutar cuando el DOM esté listo
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Si main.js es module, el DOM ya está listo
    setTimeout(init, 0);
  }
})();
