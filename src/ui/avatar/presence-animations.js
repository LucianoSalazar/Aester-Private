const DEFAULT_FADE_MS = 520;

function animateOrApply(element, frames, options) {
  if (!element) return null;
  if (typeof element.getAnimations === 'function') {
    element.getAnimations().forEach((animation) => animation.cancel());
  }
  if (typeof element.animate !== 'function') {
    Object.assign(element.style, frames[frames.length - 1]);
    return null;
  }
  return element.animate(frames, {
    duration: DEFAULT_FADE_MS,
    easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    fill: 'forwards',
    ...options,
  });
}

export class PresenceAnimations {
  static crossfade({ currentLayer, nextLayer, duration = DEFAULT_FADE_MS }) {
    if (!currentLayer || !nextLayer || currentLayer === nextLayer) return;

    currentLayer.style.opacity = '1';
    nextLayer.style.opacity = '0';
    nextLayer.style.transform = 'translate(-50%, -50%) scale(0.985)';

    animateOrApply(currentLayer, [
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.992)' },
    ], { duration });

    animateOrApply(nextLayer, [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.985)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
    ], { duration });
  }

  static pulse(element) {
    animateOrApply(element, [
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0.72 },
      { transform: 'translate(-50%, -50%) scale(1.035)', opacity: 0.96 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0.78 },
    ], { duration: 780 });
  }
}
