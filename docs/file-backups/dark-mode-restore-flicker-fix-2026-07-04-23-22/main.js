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
import { setupPreloader } from './components/preloader.js';
import { initDraggablePanels } from './components/draggable.js';
import { initTimestamp } from './components/timestamp.js';
import { initThoughtStream } from './components/thought-stream.js';
import { initMobileToolbar } from './components/mobile-toolbar.js';
import { initPowerSave, isPowerSave } from './components/powersave.js';
import { initNucleusToggle } from './components/nucleus-toggle.js';
import { initDrawerManager } from './ui/shell/drawer-manager.js';
import { initAvatarPresence, updateAvatarPresenceAudio } from './ui/avatar/AvatarPresence.js';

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

  // 動態更新 HTML 中的個人化文字
  document.title = config.name || 'Aester';
  const agentName = config.agent?.name || 'Aester';
  const chatLabel = document.querySelector('.terminal-panel.chat-panel .terminal-header span');
  if (chatLabel) chatLabel.textContent = `Chat con ${agentName}`;

  // 設定 agent prefix CSS 變數
  const emoji = config.agent?.emoji || 'A';
  document.documentElement.style.setProperty('--agent-prefix', `"${agentName} ${emoji} "`);

  // 載入畫面
  setupPreloader();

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
  await initAvatarPresence();

  // 控制滑桿回呼（連結場景）
  setCallbacks({
    onDistortion: () => {},
    onResolution: () => {},
  });

  // 音訊 → 場景 zoom 回呼
  setZoomCallback(() => {});

  // Orb 狀態文字（agent-state → #orb-status）
  const orbStatus = document.getElementById('orb-status');
  const listeningBadge = document.getElementById('aester-listening-badge');
  if (orbStatus) {
    const labels = { idle: 'En calma', thinking: 'Pensando...', responding: 'Respondiendo...', listening: 'Escuchando...' };
    window.addEventListener('agent-state', (e) => {
      orbStatus.textContent = labels[e.detail] || e.detail.toUpperCase();
      orbStatus.className = 'scanner-id state-' + (e.detail || 'idle');
      
      if (listeningBadge) {
        if (e.detail === 'listening') {
          listeningBadge.classList.remove('aester-hidden');
        } else {
          listeningBadge.classList.add('aester-hidden');
        }
      }

      // 狀態視覺回饋：掃描線速度 + 粒子活躍度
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

  // 載入完成後啟動
  const loadingOverlay = document.getElementById('loading-overlay');
  setTimeout(() => {
    loadingOverlay.style.opacity = 0;
    setTimeout(() => {
      loadingOverlay.style.display = 'none';
      initAudio();
      initDraggablePanels();
      initThoughtStream();
      initMobileToolbar();
    }, 500);
  }, 3000);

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
    updateAvatarPresenceAudio(audioLevel, 'mic');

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

  // 2. Control de Modo Claro / Ultra Premium
  const themeToggleBtn = document.querySelector('.aester-theme-toggle');
  if (themeToggleBtn) {
    const savedTheme = localStorage.getItem('aester-theme-mode') || 'light';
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
