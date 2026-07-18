export function initEnergyLayer() {
  if (document.querySelector('.aester-energy-layer')) return;
  const layer = document.createElement('div');
  layer.className = 'aester-energy-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);
}
