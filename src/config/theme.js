/**
 * Theme Manager - sistema global de color para Aester.
 */

import { getLocalUiSettings, persistUiSettings } from '../components/ui-settings.js';

let activeThemeHue = null;

function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return {
    r: Math.round(255 * f(0)),
    g: Math.round(255 * f(8)),
    b: Math.round(255 * f(4))
  };
}

export function setThemeHue(hue, options = {}) {
  const { persist = true, emit = true } = options;
  const normalizedHue = Number(hue);
  if (!Number.isFinite(normalizedHue)) return;
  const previousHue = activeThemeHue;
  if (
    previousHue === normalizedHue
    && document.documentElement.style.getPropertyValue('--accent-primary')
  ) {
    return;
  }

  const primary = hslToRgb(normalizedHue, 100, 63);
  const secondary = hslToRgb(normalizedHue, 62, 47);
  const tertiary = hslToRgb(normalizedHue, 100, 84);
  const primaryCss = `hsl(${normalizedHue}, 100%, 63%)`;
  const secondaryCss = `hsl(${normalizedHue}, 62%, 47%)`;
  const tertiaryCss = `hsl(${normalizedHue}, 100%, 84%)`;
  const targets = [document.documentElement];

  if (document.body) targets.push(document.body);

  targets.forEach(target => {
    target.style.setProperty('--hue', normalizedHue);
    target.style.setProperty('--accent-r', primary.r);
    target.style.setProperty('--accent-g', primary.g);
    target.style.setProperty('--accent-b', primary.b);
    target.style.setProperty('--accent-rgb', `${primary.r}, ${primary.g}, ${primary.b}`);
    target.style.setProperty('--accent-secondary-rgb', `${secondary.r}, ${secondary.g}, ${secondary.b}`);
    target.style.setProperty('--accent-tertiary-rgb', `${tertiary.r}, ${tertiary.g}, ${tertiary.b}`);
    target.style.setProperty('--accent-primary', primaryCss);
    target.style.setProperty('--accent-secondary', secondaryCss);
    target.style.setProperty('--accent-tertiary', tertiaryCss);
    target.style.setProperty('--text-highlight', tertiaryCss);
  });

  activeThemeHue = normalizedHue;
  localStorage.setItem('aester-theme-hue', normalizedHue);
  localStorage.setItem('jarvis-theme-hue', normalizedHue);
  if (persist) persistUiSettings({ themeHue: normalizedHue });

  const hueChanged = previousHue !== normalizedHue;
  if (!emit || !hueChanged) return;

  const detail = {
    hue: normalizedHue,
    primary: { r: primary.r, g: primary.g, b: primary.b },
    secondary: { r: secondary.r, g: secondary.g, b: secondary.b },
    tertiary: { r: tertiary.r, g: tertiary.g, b: tertiary.b }
  };

  window.dispatchEvent(new CustomEvent('theme-change', { detail }));
  window.dispatchEvent(new CustomEvent('aester-theme-change', { detail }));
  window.dispatchEvent(new CustomEvent('jarvis-theme-change', { detail }));
}

export function getThemeHue() {
  const uiHue = getLocalUiSettings().themeHue;
  const stored = uiHue ?? localStorage.getItem('aester-theme-hue') ?? localStorage.getItem('jarvis-theme-hue');
  const parsed = stored ? parseInt(stored, 10) : NaN;
  if (!Number.isFinite(parsed) || parsed < 40) return 195;
  return parsed;
}

export function getAccentColor() {
  const style = getComputedStyle(document.documentElement);
  return style.getPropertyValue('--accent-primary').trim();
}

export function getAccentRGB() {
  const style = getComputedStyle(document.documentElement);
  return style.getPropertyValue('--accent-rgb').trim();
}

export function getAccentRGBObject() {
  const rgb = getAccentRGB();
  const [r, g, b] = rgb.split(',').map(v => parseInt(v.trim(), 10));
  return { r, g, b };
}

export function getAccentHex() {
  const { r, g, b } = getAccentRGBObject();
  return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

export function initTheme() {
  setThemeHue(getThemeHue(), { persist: false });
}

export const THEME_PRESETS = [
  { name: 'Cian', hue: 195 },
  { name: 'Azul', hue: 215 },
  { name: 'Turquesa', hue: 175 },
  { name: 'Hielo', hue: 185 },
  { name: 'Violeta', hue: 265 },
  { name: 'Índigo', hue: 235 },
  { name: 'Magenta', hue: 315 },
  { name: 'Ámbar', hue: 42 }
];
