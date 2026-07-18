import './constellation.css';
import {
  ConstellationEngine,
  STATE_SPECS,
  normalizeConstellationState,
} from './constellation-engine.js';

let constellationPresence = null;

function rgba(color, alpha = 1) {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${Math.max(0, Math.min(1, alpha))})`;
}

function createSurface() {
  const panel = document.createElement('div');
  panel.className = 'ad-constellation-panel';
  panel.innerHTML = `
    <canvas class="ad-constellation-canvas" data-constellation-canvas role="img" aria-label="Constelacion viva de Aester"></canvas>
    <div class="ad-constellation-hud" aria-hidden="true">
      <span class="ad-constellation-name">AESTER PRESENCE</span>
      <span class="ad-constellation-state" data-constellation-label>REPOSO</span>
    </div>
    <div class="ad-constellation-baseline" aria-hidden="true"></div>
  `;
  return panel;
}

export class ConstellationPresence {
  constructor(stage) {
    this.stage = stage;
    this.engine = new ConstellationEngine('balanced');
    this.panel = createSurface();
    this.canvas = this.panel.querySelector('[data-constellation-canvas]');
    this.label = this.panel.querySelector('[data-constellation-label]');
    this.context = this.canvas?.getContext('2d', { alpha: true, desynchronized: true }) || null;
    this.animationFrame = 0;
    this.lastTick = 0;
    this.lastPaint = 0;
    this.frameCount = 0;
    this.startedAt = 0;
    this.powerSave = false;
    this.preferredMode = 'balanced';
    this.destroyed = false;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    this.onVisibility = () => this.syncVisibility();
    this.onPointerMove = (event) => this.updatePointer(event);
    this.onAgentState = (event) => this.setState(event.detail?.state || event.detail);
    this.onPowerSave = (event) => this.setPowerSave(event.detail?.enabled === true);
    this.onReducedMotion = () => this.applyMotionPreference();
    this.onWindowResize = () => this.resize();
    this.tick = this.tick.bind(this);

    this.mount();
  }

  mount() {
    const legacyFrame = document.getElementById('aester-neural-orb');
    if (legacyFrame) {
      legacyFrame.src = 'about:blank';
      legacyFrame.remove();
    }

    this.stage.classList.add('ad-constellation-stage');
    this.stage.setAttribute('aria-label', 'Constelacion viva de Aester');
    this.stage.replaceChildren(this.panel);

    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.resize())
      : null;
    this.resizeObserver?.observe(this.panel);
    if (!this.resizeObserver) window.addEventListener('resize', this.onWindowResize, { passive: true });

    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('agent-state', this.onAgentState);
    window.addEventListener('aester-state-change', this.onAgentState);
    window.addEventListener('powersave-change', this.onPowerSave);
    if (typeof this.reducedMotion.addEventListener === 'function') this.reducedMotion.addEventListener('change', this.onReducedMotion);
    else this.reducedMotion.addListener?.(this.onReducedMotion);

    this.applyMotionPreference();
    this.resize();
    this.setState('reposo');
    this.syncVisibility();
    document.body.classList.add('aester-ui-ready', 'aester-constellation-active');
  }

  setState(value) {
    const state = normalizeConstellationState(value);
    this.engine.setState(state);
    this.stage.dataset.constellationState = state;
    this.panel.dataset.constellationState = state;
    if (this.label) this.label.textContent = STATE_SPECS[state].label;
    this.paint();
  }

  setAudioLevel(value) {
    this.engine.setAudioLevel(value);
  }

  setPerformanceQuality(value) {
    const quality = Number(value);
    this.preferredMode = quality >= 95 ? 'full' : quality <= 55 ? 'discreet' : 'balanced';
    this.applyMotionPreference();
  }

  setPowerSave(enabled) {
    this.powerSave = enabled;
    this.applyMotionPreference();
  }

  applyMotionPreference() {
    const mode = this.reducedMotion.matches ? 'reducedMotion' : this.powerSave ? 'lowPower' : this.preferredMode;
    this.engine.setMode(mode);
    this.panel.dataset.performanceMode = mode;
    this.paint();
  }

  updatePointer(event) {
    const bounds = this.panel.getBoundingClientRect();
    if (!bounds.width || !bounds.height || event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
      this.engine.setPointer(null);
      return;
    }
    this.engine.setPointer([(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height]);
  }

  resize() {
    if (!this.canvas || !this.context) return;
    const bounds = this.panel.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const dpr = Math.min(1.75, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(bounds.width * dpr));
    const height = Math.max(1, Math.round(bounds.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.canvas.style.width = `${bounds.width}px`;
      this.canvas.style.height = `${bounds.height}px`;
    }
    this.width = bounds.width;
    this.height = bounds.height;
    this.dpr = dpr;
    this.paint();
  }

  syncVisibility() {
    if (document.hidden) {
      if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
      return;
    }
    this.lastTick = performance.now();
    this.lastPaint = 0;
    if (!this.animationFrame && !this.destroyed) this.animationFrame = requestAnimationFrame(this.tick);
  }

  tick(now) {
    this.animationFrame = 0;
    if (this.destroyed || document.hidden) return;
    const interval = 1000 / this.engine.profile.fps;
    if (!this.lastPaint || now - this.lastPaint >= interval) {
      this.engine.advance((now - this.lastTick) / 1000);
      this.lastTick = now;
      this.lastPaint = now;
      this.paint();
      this.frameCount += 1;
      if (!this.startedAt) this.startedAt = now;
    }
    this.animationFrame = requestAnimationFrame(this.tick);
  }

  paint() {
    const ctx = this.context;
    if (!ctx || !this.width || !this.height) return;
    ctx.setTransform(this.dpr || 1, 0, 0, this.dpr || 1, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    const inset = Math.max(18, Math.min(27, this.width * 0.045));
    const innerWidth = Math.max(1, this.width - inset * 2);
    const innerHeight = Math.max(1, this.height - inset * 2);
    const frame = this.engine.frame(innerWidth, innerHeight);
    ctx.save();
    ctx.translate(inset, inset);
    this.paintFrame(ctx, frame, innerWidth, innerHeight);
    ctx.restore();
  }

  paintFrame(ctx, frame, width, height) {
    const viewFactor = Math.max(0.38, Math.min(1, Math.min(width, height) / 180));
    if (frame.rings.length) {
      const centerX = frame.nodes.reduce((sum, node) => sum + node.x, 0) / frame.nodes.length;
      const centerY = frame.nodes.reduce((sum, node) => sum + node.y, 0) / frame.nodes.length;
      frame.rings.forEach((radius, index) => {
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radius, radius * 0.58, 0, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(frame.color, 0.25 - index * 0.055);
        ctx.lineWidth = 1.1 - index * 0.16;
        ctx.stroke();
      });
    }

    frame.connections.forEach((edge) => {
      const start = frame.nodes[edge.start];
      const end = frame.nodes[edge.end];
      const endX = start.x + (end.x - start.x) * edge.progress;
      const endY = start.y + (end.y - start.y) * edge.progress;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = rgba(edge.color, edge.alpha * 0.18);
      ctx.lineWidth = edge.width + 3.2 * viewFactor;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = rgba(edge.color, edge.alpha);
      ctx.lineWidth = edge.width;
      ctx.stroke();
    });

    [...frame.particles].sort((a, b) => a.depth - b.depth).forEach((particle) => {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius * (1.35 + viewFactor), 0, Math.PI * 2);
      ctx.fillStyle = rgba(particle.color, particle.alpha * 0.22);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fillStyle = rgba(particle.color, particle.alpha);
      ctx.fill();
    });

    [...frame.nodes].sort((a, b) => a.depth - b.depth).forEach((node) => this.paintNode(ctx, node, frame.glow));
  }

  paintNode(ctx, node, glow) {
    for (let layer = this.engine.profile.glowLayers; layer > 0; layer -= 1) {
      const radius = node.radius + layer * (3.2 + node.depth * 2);
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = rgba(node.color, node.energy * glow * 0.12 / layer);
      ctx.fill();
    }

    const gradient = ctx.createRadialGradient(
      node.x - node.radius * 0.22,
      node.y - node.radius * 0.22,
      0,
      node.x,
      node.y,
      node.radius * 1.45,
    );
    gradient.addColorStop(0, rgba([255, 255, 255], Math.min(1, 0.97 * node.energy)));
    gradient.addColorStop(0.28, rgba(node.color, Math.min(1, node.energy)));
    gradient.addColorStop(1, rgba(node.color, 0.08));
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();

    if (node.energy > 0.91) {
      ctx.strokeStyle = rgba(node.color, Math.min(1, (node.energy - 0.9) * 2.8));
      ctx.lineWidth = 0.72;
      ctx.beginPath();
      ctx.moveTo(node.x - node.radius * 2.2, node.y);
      ctx.lineTo(node.x + node.radius * 2.2, node.y);
      ctx.moveTo(node.x, node.y - node.radius * 2.2);
      ctx.lineTo(node.x, node.y + node.radius * 2.2);
      ctx.stroke();
    }
  }

  metrics() {
    const elapsed = this.startedAt ? Math.max(1, performance.now() - this.startedAt) : 1;
    return {
      state: this.engine.state,
      mode: this.engine.mode,
      targetFps: this.engine.profile.fps,
      renderedFrames: this.frameCount,
      averageFps: Number((this.frameCount * 1000 / elapsed).toFixed(1)),
      canvas: { width: Math.round(this.width || 0), height: Math.round(this.height || 0), dpr: this.dpr || 1 },
    };
  }

  destroy() {
    this.destroyed = true;
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
    this.resizeObserver?.disconnect();
    if (!this.resizeObserver) window.removeEventListener('resize', this.onWindowResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('agent-state', this.onAgentState);
    window.removeEventListener('aester-state-change', this.onAgentState);
    window.removeEventListener('powersave-change', this.onPowerSave);
    if (typeof this.reducedMotion.removeEventListener === 'function') this.reducedMotion.removeEventListener('change', this.onReducedMotion);
    else this.reducedMotion.removeListener?.(this.onReducedMotion);
    this.stage.classList.remove('ad-constellation-stage');
    document.body.classList.remove('aester-constellation-active');
  }
}

export function initConstellationPresence() {
  if (constellationPresence) return constellationPresence;
  const stage = document.querySelector('.ad-orb-stage');
  if (!stage) return null;
  constellationPresence = new ConstellationPresence(stage);
  window.__aesterConstellation = constellationPresence;
  return constellationPresence;
}

export function updateConstellationAudio(level) {
  constellationPresence?.setAudioLevel(level);
}

export function sendConstellationCommand(command, ...args) {
  if (!constellationPresence) return false;
  if (command === 'updateState') constellationPresence.setState(args[0]);
  else if (command === 'updateVolume') constellationPresence.setAudioLevel(args[0]);
  else if (command === 'updatePerformance') constellationPresence.setPerformanceQuality(args[0]);
  else if (command === 'destroy') constellationPresence.destroy();
  else if (command !== 'setThemeColors') return false;
  return true;
}

export function getConstellationPresence() {
  return constellationPresence;
}
