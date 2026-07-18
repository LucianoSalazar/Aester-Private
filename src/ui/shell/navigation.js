import { AESTER_THEME_MODE_STORAGE_KEY, AESTER_THEME_MODES } from '../theme/tokens.js';

const DRAWER_PANELS = {
  core: {
    title: 'Nucleo',
    subtitle: 'Audio, clima y ambiente local.',
    selectors: ['.spectrum-analyzer'],
  },
  status: {
    title: 'Estado de Aester',
    subtitle: 'Modelo, memoria y actividad de la sesion.',
    selectors: ['.system-status'],
  },
  memory: {
    title: 'Memoria',
    subtitle: 'Recuerdos locales y contexto persistente.',
    selectors: ['.info-center'],
    tab: 'memory',
  },
  system: {
    title: 'Sistema',
    subtitle: 'Tareas, herramientas y centro de datos.',
    selectors: ['.info-center'],
    tab: 'skills',
  },
  music: {
    title: 'Musica',
    subtitle: 'Audio, clima y ambiente local.',
    selectors: ['.spectrum-analyzer'],
  },
  settings: {
    title: 'Ajustes',
    subtitle: 'Personalizacion visual y preferencias locales.',
    selectors: ['.info-center'],
    tab: 'controls',
  },
};

const LIGHT_THEME_CLASS = 'aester-theme-light';

let drawerState = null;

function getPrimarySidebar() {
  return document.querySelector('.aester-sidebar-primary')
    || document.querySelector('.aester-sidebar-shell:not(.aester-sidebar-legacy)')
    || document.querySelector('.aester-sidebar-shell');
}

function getThemeButton() {
  return getPrimarySidebar()?.querySelector('.aester-sidebar-button[title="Tema"]')
    || document.querySelector('.aester-sidebar-button[title="Tema"]');
}

function normalizeThemeMode(mode) {
  return mode === AESTER_THEME_MODES.LIGHT ? AESTER_THEME_MODES.LIGHT : AESTER_THEME_MODES.DARK;
}

function getStoredThemeMode() {
  try {
    return normalizeThemeMode(localStorage.getItem(AESTER_THEME_MODE_STORAGE_KEY));
  } catch {
    return AESTER_THEME_MODES.DARK;
  }
}

function updateThemeButtonState(mode) {
  const themeButton = getThemeButton();
  if (!themeButton) return;
  const isLight = mode === AESTER_THEME_MODES.LIGHT;
  themeButton.classList.toggle('is-theme-light', isLight);
  themeButton.setAttribute('aria-pressed', isLight ? 'true' : 'false');
  themeButton.setAttribute('aria-label', isLight ? 'Tema claro activo' : 'Tema oscuro activo');
  const label = themeButton.querySelector('[data-theme-label]');
  if (label) label.textContent = isLight ? 'Claro' : 'Oscuro';
}

function applyAesterThemeMode(mode, { persist = true } = {}) {
  const normalizedMode = normalizeThemeMode(mode);
  const isLight = normalizedMode === AESTER_THEME_MODES.LIGHT;
  document.body.classList.toggle(LIGHT_THEME_CLASS, isLight);
  document.documentElement.dataset.aesterTheme = normalizedMode;

  if (persist) {
    try {
      localStorage.setItem(AESTER_THEME_MODE_STORAGE_KEY, normalizedMode);
    } catch {
      // localStorage can be unavailable in restricted contexts.
    }
  }

  updateThemeButtonState(normalizedMode);
  window.dispatchEvent(new CustomEvent('aester-color-mode-change', { detail: { mode: normalizedMode } }));
}

function initThemeToggle() {
  const themeButton = getThemeButton();
  applyAesterThemeMode(getStoredThemeMode(), { persist: false });
  if (!themeButton) return;

  themeButton.addEventListener('click', (event) => {
    event.preventDefault();
    const nextMode = document.body.classList.contains(LIGHT_THEME_CLASS)
      ? AESTER_THEME_MODES.DARK
      : AESTER_THEME_MODES.LIGHT;
    applyAesterThemeMode(nextMode);
  });
}

function createDrawerShell() {
  const parking = document.createElement('div');
  parking.id = 'aester-panel-parking';
  parking.setAttribute('aria-hidden', 'true');
  document.body.appendChild(parking);

  const backdrop = document.createElement('button');
  backdrop.className = 'aester-drawer-backdrop';
  backdrop.type = 'button';
  backdrop.hidden = true;
  backdrop.setAttribute('aria-label', 'Cerrar panel');
  document.body.appendChild(backdrop);

  const drawer = document.createElement('aside');
  drawer.className = 'aester-drawer glass-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'false');
  drawer.setAttribute('aria-hidden', 'true');
  drawer.innerHTML = `
    <div class="aester-drawer-header">
      <div class="aester-drawer-heading">
        <span class="aester-drawer-kicker">Aester</span>
        <h2 id="aester-drawer-title">Panel</h2>
        <p id="aester-drawer-subtitle"></p>
      </div>
      <button class="aester-drawer-close" type="button" aria-label="Cerrar panel">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <div class="aester-drawer-content" data-aester-drawer-content></div>
  `;
  document.body.appendChild(drawer);

  return {
    activePanel: 'chat',
    backdrop,
    closeButton: drawer.querySelector('.aester-drawer-close'),
    content: drawer.querySelector('[data-aester-drawer-content]'),
    drawer,
    parking,
    subtitle: drawer.querySelector('#aester-drawer-subtitle'),
    title: drawer.querySelector('#aester-drawer-title'),
  };
}

function setActiveButton(panelName) {
  document.querySelectorAll('[data-aester-panel]').forEach((button) => {
    const isActive = button.dataset.aesterPanel === panelName;
    button.classList.toggle('is-active', isActive);
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-expanded', isActive && panelName !== 'chat' ? 'true' : 'false');
  });

  const chatButton = document.querySelector('[data-aester-panel="chat"]');
  if (chatButton) {
    chatButton.setAttribute('aria-expanded', panelName === 'chat' ? 'true' : 'false');
  }
}

function activateInfoTab(tabName) {
  if (!tabName) return;
  const target = document.querySelector(`.tab-btn-r[data-rtab="${tabName}"]`);
  if (target) target.click();
}

function resizeVisualCanvases() {
  window.dispatchEvent(new Event('resize'));
}

function parkDrawerContent() {
  if (!drawerState) return;
  while (drawerState.content.firstChild) {
    const child = drawerState.content.firstChild;
    child.classList.remove('aester-drawer-mounted');
    drawerState.parking.appendChild(child);
  }
}

function closeDrawer({ focusChat = true } = {}) {
  if (!drawerState) return;
  drawerState.drawer.classList.remove('is-open');
  drawerState.backdrop.classList.remove('is-open');
  drawerState.drawer.setAttribute('aria-hidden', 'true');
  drawerState.backdrop.hidden = true;
  document.body.classList.remove('aester-drawer-open');
  drawerState.activePanel = 'chat';
  setActiveButton('chat');
  parkDrawerContent();

  if (focusChat) {
    document.getElementById('chat-input')?.focus({ preventScroll: true });
  }
}

function openDrawer(panelName) {
  if (!drawerState) return;
  const panel = DRAWER_PANELS[panelName];
  if (!panel) return;

  if (drawerState.activePanel === panelName && drawerState.drawer.classList.contains('is-open')) {
    closeDrawer();
    return;
  }

  parkDrawerContent();
  drawerState.title.textContent = panel.title;
  drawerState.subtitle.textContent = panel.subtitle;
  drawerState.drawer.dataset.aesterDrawerPanel = panelName;
  drawerState.activePanel = panelName;

  panel.selectors
    .map((selector) => document.querySelector(selector))
    .filter(Boolean)
    .forEach((node) => {
      node.classList.add('aester-drawer-mounted');
      node.removeAttribute('style');
      node.setAttribute('aria-hidden', 'false');
      drawerState.content.appendChild(node);
    });

  activateInfoTab(panel.tab);
  setActiveButton(panelName);
  document.body.classList.add('aester-drawer-open');
  drawerState.backdrop.hidden = false;
  drawerState.drawer.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => {
    drawerState.drawer.classList.add('is-open');
    drawerState.backdrop.classList.add('is-open');
    resizeVisualCanvases();
  });
}

function handleNavigationClick(event) {
  const button = event.target.closest('[data-aester-panel]');
  if (!button) return;
  const panelName = button.dataset.aesterPanel;
  if (panelName === 'chat') {
    closeDrawer();
    return;
  }
  openDrawer(panelName);
}

export function initAesterShellNavigation() {
  if (drawerState) return;
  drawerState = createDrawerShell();

  document.body.classList.add('aester-drawer-ready');
  initThemeToggle();
  setActiveButton('chat');
  document
    .querySelectorAll('.aester-sidebar-shell:not(.aester-sidebar-legacy), .aester-quick-card, .aester-chat-actions')
    .forEach((node) => node.addEventListener('click', handleNavigationClick));
  drawerState.closeButton.addEventListener('click', () => closeDrawer());
  drawerState.backdrop.addEventListener('click', () => closeDrawer());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawerState?.drawer.classList.contains('is-open')) {
      closeDrawer();
    }
  });
}
