import { getLocalUiSettings, persistUiSettings } from './ui-settings.js';

const NUCLEUS_HIDDEN_KEY = 'aester-nucleus-hidden';

export function initNucleusToggle() {
  const rightPanel = document.querySelector('.aester-right-panel');
  const nucleusPanel = document.querySelector('.data-panel.info-center');
  const header = nucleusPanel?.querySelector('.panel-header');
  if (!rightPanel || !nucleusPanel || !header) return;

  let restoreButton = document.getElementById('nucleus-restore-btn');
  if (!restoreButton) {
    restoreButton = document.createElement('button');
    restoreButton.id = 'nucleus-restore-btn';
    restoreButton.type = 'button';
    restoreButton.className = 'nucleus-restore-btn';
    restoreButton.textContent = '💙 Ambiente';
    restoreButton.setAttribute('aria-label', 'Mostrar ambiente de Aester');
    rightPanel.insertBefore(restoreButton, nucleusPanel);
  }

  let toggleButton = document.getElementById('nucleus-toggle-btn');
  if (!toggleButton) {
    toggleButton = document.createElement('button');
    toggleButton.id = 'nucleus-toggle-btn';
    toggleButton.type = 'button';
    toggleButton.className = 'nucleus-toggle-btn';
    toggleButton.textContent = '−';
    toggleButton.title = 'Ocultar ambiente';
    toggleButton.setAttribute('aria-label', 'Ocultar ambiente de Aester');
    header.insertBefore(toggleButton, header.querySelector('#info-center-handle'));
  }

  const setHidden = (hidden, options = {}) => {
    const { persist = true } = options;
    rightPanel.classList.toggle('nucleus-hidden', hidden);
    nucleusPanel.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    toggleButton.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    restoreButton.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    localStorage.setItem(NUCLEUS_HIDDEN_KEY, hidden ? '1' : '0');
    if (persist) persistUiSettings({ nucleusHidden: hidden });
  };

  const savedUi = getLocalUiSettings();
  setHidden(savedUi.nucleusHidden ?? localStorage.getItem(NUCLEUS_HIDDEN_KEY) === '1', { persist: false });

  const hideNucleus = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setHidden(true);
  };

  const showNucleus = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setHidden(false);
  };

  toggleButton.addEventListener('click', hideNucleus, { capture: true });
  restoreButton.addEventListener('click', showNucleus, { capture: true });
}
