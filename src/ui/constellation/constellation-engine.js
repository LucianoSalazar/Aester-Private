const TAU = Math.PI * 2;

export const PALETTE = Object.freeze({
  violet: '#8A5CFF', electricBlue: '#3D7BFF', cyan: '#00E6FF', magenta: '#FF4DFF',
  warmGold: '#FFC966', mint: '#64F5C1', softRed: '#FF6B6B', paleWhite: '#E6E9FF',
  background: '#03040E', panel: '#080A19',
});

export const STATE_ORDER = Object.freeze([
  'reposo', 'atencion', 'activacion', 'escuchando', 'comprendiendo', 'pensando',
  'hablando', 'ejecutando', 'exito', 'error', 'confusion', 'silenciada', 'dormida',
  'retirada', 'emergencia',
]);

function spec(label, colorKey, motionSpeed, breathingPeriod, breathAmount, scale, connectionDensity, particleRatio, glow, transitionMs = 600, desaturation = 0, rings = false) {
  return Object.freeze({ label, colorKey, motionSpeed, breathingPeriod, breathAmount, scale, connectionDensity, particleRatio, glow, transitionMs, desaturation, rings });
}

export const STATE_SPECS = Object.freeze({
  reposo: spec('REPOSO', 'electricBlue', 0.74, 5.2, 0.05, 1.00, 0.22, 1.00, 0.82),
  atencion: spec('ATENCI\u00d3N', 'cyan', 0.86, 4.4, 0.06, 1.03, 0.28, 1.00, 0.92, 550),
  activacion: spec('ACTIVACI\u00d3N', 'cyan', 1.30, 3.2, 0.08, 1.08, 0.38, 1.00, 1.18, 400),
  escuchando: spec('ESCUCHANDO', 'cyan', 1.00, 3.8, 0.045, 1.07, 0.34, 1.00, 1.08, 500, 0, true),
  comprendiendo: spec('COMPRENDIENDO', 'magenta', 0.86, 4.0, 0.035, 1.02, 0.50, 1.00, 0.98, 650),
  pensando: spec('PENSANDO', 'violet', 1.34, 3.7, 0.055, 1.04, 0.80, 1.00, 1.12, 700),
  hablando: spec('HABLANDO', 'magenta', 1.08, 3.3, 0.055, 1.05, 0.46, 1.00, 1.16, 500),
  ejecutando: spec('EJECUTANDO', 'warmGold', 1.44, 3.1, 0.055, 1.04, 0.62, 1.00, 1.13, 650),
  exito: spec('\u00c9XITO', 'mint', 0.92, 4.0, 0.04, 1.06, 0.42, 1.00, 1.24, 500),
  error: spec('ERROR', 'softRed', 0.72, 3.0, 0.045, 0.98, 0.34, 0.88, 1.10, 400),
  confusion: spec('CONFUSI\u00d3N', 'magenta', 1.10, 3.6, 0.06, 1.00, 0.36, 1.00, 1.02, 700),
  silenciada: spec('SILENCIADA', 'violet', 0.42, 9.0, 0.035, 0.86, 0.14, 0.55, 0.46, 800, 0.60),
  dormida: spec('DORMIDA', 'paleWhite', 0.25, 10.0, 0.025, 0.42, 0.00, 0.00, 0.30, 800, 0.18),
  retirada: spec('RETIRADA', 'paleWhite', 0.38, 6.5, 0.03, 0.88, 0.10, 0.42, 0.52, 800, 0.22),
  emergencia: spec('ALERTA', 'softRed', 0.82, 2.4, 0.075, 1.20, 0.48, 1.00, 1.30, 400),
});

function profile(nodeCount, secondaryCount, fps, glowLayers, connectionsEnabled, motionMultiplier = 1) {
  return Object.freeze({ nodeCount, secondaryCount, fps, glowLayers, connectionsEnabled, motionMultiplier });
}

export const RENDER_PROFILES = Object.freeze({
  full: profile(9, 120, 60, 4, true),
  balanced: profile(7, 64, 30, 3, true),
  discreet: profile(5, 28, 24, 2, false, 0.72),
  lowPower: profile(5, 0, 10, 0, false, 0),
  reducedMotion: profile(7, 42, 10, 1, true, 0),
});

export const AGENT_TO_CONSTELLATION_STATE = Object.freeze({
  idle: 'reposo', hotword: 'atencion', attention: 'atencion', wake: 'activacion',
  activation: 'activacion', listening: 'escuchando', transcribing: 'comprendiendo',
  transcribing_partial: 'comprendiendo', transcribing_final: 'comprendiendo',
  thinking: 'pensando', processing: 'pensando', responding: 'hablando', speaking: 'hablando',
  executing: 'ejecutando', executing_action: 'ejecutando', success: 'exito', done: 'exito',
  error: 'error', degraded: 'confusion', confusion: 'confusion', muted: 'silenciada',
  silence: 'silenciada', sleeping: 'dormida', dormant: 'dormida', withdrawn: 'retirada',
  emergency: 'emergencia', alert: 'emergencia',
});

function node(x, y, depth, phase, orbitX, orbitY, weight) {
  return Object.freeze({ x, y, depth, phase, orbitX, orbitY, weight });
}

const NODE_SEEDS = Object.freeze([
  node(-0.78, -0.12, 0.72, 0.3, 0.050, 0.036, 0.74),
  node(-0.56, -0.58, 0.48, 1.7, 0.040, 0.052, 0.54),
  node(-0.35, 0.45, 0.92, 3.1, 0.055, 0.035, 1.00),
  node(-0.10, -0.34, 0.65, 4.6, 0.046, 0.048, 0.68),
  node(0.18, 0.12, 1.00, 5.4, 0.036, 0.042, 1.08),
  node(0.42, -0.60, 0.58, 2.5, 0.045, 0.036, 0.61),
  node(0.58, 0.44, 0.88, 0.9, 0.052, 0.046, 0.90),
  node(0.82, -0.06, 0.74, 3.8, 0.042, 0.055, 0.76),
  node(0.12, 0.66, 0.52, 6.0, 0.056, 0.030, 0.57),
]);

function clamp(value, low = 0, high = 1) { return Math.max(low, Math.min(high, value)); }
function easeOutCubic(value) { const x = clamp(value); return 1 - ((1 - x) ** 3); }
function easeInOut(value) { const x = clamp(value); return x * x * (3 - 2 * x); }
function hexToRgb(value) { const hex = value.replace('#', ''); return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)); }
function mixRgb(left, right, amount) { const factor = clamp(amount); return left.map((value, index) => Math.round(value + (right[index] - value) * factor)); }
function desaturate(color, amount) { const grey = Math.round(color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722); return mixRgb(color, [grey, grey, grey], amount); }

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBetween(random, low, high) { return low + (high - low) * random(); }

function edgeOrder(nodeCount) {
  const pairs = [];
  for (let left = 0; left < nodeCount; left += 1) {
    for (let right = left + 1; right < nodeCount; right += 1) pairs.push([left, right]);
  }
  const distance = ([left, right]) => ((NODE_SEEDS[left].x - NODE_SEEDS[right].x) ** 2) + ((NODE_SEEDS[left].y - NODE_SEEDS[right].y) ** 2);
  return pairs.sort((a, b) => (distance(a) - distance(b)) || ((a[0] + a[1]) - (b[0] + b[1])));
}

export function normalizeConstellationState(value) {
  const key = String(value || 'idle').trim().toLowerCase();
  if (STATE_SPECS[key]) return key;
  return AGENT_TO_CONSTELLATION_STATE[key] || 'reposo';
}

export class ConstellationEngine {
  constructor(mode = 'balanced', seed = 108) {
    this.seed = seed;
    this.mode = RENDER_PROFILES[mode] ? mode : 'balanced';
    this.profile = RENDER_PROFILES[this.mode];
    this.elapsed = 0;
    this.stateElapsed = 0;
    this.state = 'reposo';
    this.audioLevel = 0;
    this.pointer = null;
    this.secondary = this.makeSecondary();
    this.edges = edgeOrder(this.profile.nodeCount);
    const initial = hexToRgb(PALETTE[STATE_SPECS[this.state].colorKey]);
    this.colorFrom = initial;
    this.colorTo = initial;
    this.transitionElapsed = 1;
    this.transitionDuration = 0.6;
    this.stateMotionOrigin = 0;
  }

  makeSecondary() {
    const random = mulberry32(this.seed + this.profile.secondaryCount * 31 + this.profile.nodeCount);
    return Array.from({ length: this.profile.secondaryCount }, (_, index) => {
      const depth = randomBetween(random, 0.20, 1);
      return {
        parent: index < this.profile.nodeCount * 2 ? index % this.profile.nodeCount : Math.floor(random() * this.profile.nodeCount),
        radius: randomBetween(random, 0.055, 0.34) * (0.72 + depth * 0.35),
        angle: randomBetween(random, 0, TAU),
        speed: randomBetween(random, 0.045, 0.19) * (index % 4 === 0 ? -1 : 1),
        depth, eccentricity: randomBetween(random, 0.48, 1), flickerPhase: randomBetween(random, 0, TAU),
      };
    });
  }

  setMode(mode) {
    const next = RENDER_PROFILES[mode] ? mode : 'balanced';
    if (next === this.mode) return;
    this.mode = next;
    this.profile = RENDER_PROFILES[next];
    this.secondary = this.makeSecondary();
    this.edges = edgeOrder(this.profile.nodeCount);
  }

  setState(value) {
    const next = normalizeConstellationState(value);
    if (next === this.state) return;
    this.colorFrom = this.currentColor();
    this.state = next;
    this.stateElapsed = 0;
    this.stateMotionOrigin = this.elapsed;
    this.colorTo = hexToRgb(PALETTE[STATE_SPECS[next].colorKey]);
    this.transitionElapsed = 0;
    this.transitionDuration = clamp(STATE_SPECS[next].transitionMs / 1000, 0.4, 0.8);
  }

  setAudioLevel(value) { this.audioLevel = clamp(Number(value) || 0); }
  setPointer(value) { this.pointer = Array.isArray(value) ? [clamp(value[0]), clamp(value[1])] : null; }

  advance(seconds) {
    const dt = clamp(Number(seconds) || 0, 0, 0.1);
    this.elapsed += dt * this.profile.motionMultiplier;
    this.stateElapsed += dt;
    this.transitionElapsed = Math.min(this.transitionDuration, this.transitionElapsed + dt);
  }

  currentColor() { return mixRgb(this.colorFrom, this.colorTo, easeInOut(this.transitionElapsed / this.transitionDuration)); }

  frame(width, height) {
    const specValue = STATE_SPECS[this.state];
    const shortest = Math.max(1, Math.min(width, height));
    const symbolScale = clamp(shortest / 120, 0.30, 1);
    const densityScale = clamp(shortest / 180, 0.28, 1);
    const color = desaturate(this.currentColor(), specValue.desaturation);
    const pale = hexToRgb(PALETTE.paleWhite);
    const t = this.motionTime(specValue.motionSpeed);
    const breathing = this.profile.motionMultiplier === 0 ? 1 : 1 + Math.sin(this.stateElapsed * TAU / specValue.breathingPeriod) * specValue.breathAmount;
    const scale = specValue.scale * breathing * this.transientScale();
    const radiusX = width * 0.33 * scale;
    const radiusY = height * 0.29 * scale;
    const [centerX, centerY] = this.center(width, height);
    const alignment = this.alignmentAmount();
    const split = this.confusionSplit(width);

    const nodes = NODE_SEEDS.slice(0, this.profile.nodeCount).map((seed, index) => {
      let x = centerX + (seed.x + Math.sin(t * 0.42 + seed.phase) * seed.orbitX) * radiusX;
      let y = centerY + (seed.y + Math.cos(t * 0.36 + seed.phase * 1.17) * seed.orbitY) * radiusY;
      if (split) x += split * (index % 2 ? -1 : 1);
      if (alignment) y += ((centerY + Math.sin(index * 1.7) * height * 0.025) - y) * alignment;
      [x, y] = this.repelPointer(x, y, width, height);
      if (this.state === 'escuchando') {
        const radial = (0.018 + this.audioLevel * 0.055) * shortest;
        x += Math.cos(seed.phase) * radial * (0.45 + seed.depth * 0.55);
        y += Math.sin(seed.phase) * radial * (0.45 + seed.depth * 0.55);
      }

      let energy = 0.82 + Math.sin(t * 1.4 + seed.phase) * 0.12;
      if (this.state === 'hablando') {
        const envelope = this.audioLevel > 0.02 ? this.audioLevel : (Math.sin(this.stateElapsed * 9) + 1) * 0.32;
        energy = 0.78 + envelope * 0.48;
      } else if (this.state === 'emergencia') energy += (Math.sin(this.stateElapsed * 3.1) + 1) * 0.16;
      else if (this.state === 'exito') energy += Math.sin(Math.PI * Math.min(1, this.stateElapsed / 1.2)) * 0.34;
      else if (this.state === 'error' && [2, 5].includes(index)) energy *= 0.45;
      return {
        x, y,
        radius: (2.5 + seed.weight * 2.5) * (0.72 + seed.depth * 0.36) * symbolScale,
        energy: Math.max(0.18, energy), depth: seed.depth,
        color: mixRgb(color, pale, 0.14 + seed.depth * 0.16),
      };
    });

    const particleCount = Math.round(this.secondary.length * specValue.particleRatio * densityScale);
    const particles = this.secondary.slice(0, particleCount).map((seed, index) => {
      const parent = nodes[seed.parent];
      const angle = seed.angle + t * seed.speed;
      const travel = shortest * seed.radius;
      let x = parent.x + Math.cos(angle) * travel;
      let y = parent.y + Math.sin(angle) * travel * seed.eccentricity;
      if (this.state === 'ejecutando' && index < Math.min(5, particleCount)) {
        let journey = Math.min(1, this.stateElapsed / 0.75);
        if (this.stateElapsed > 0.75) journey = Math.max(0, 1 - (this.stateElapsed - 0.75) / 0.75);
        journey = easeInOut(journey);
        x += (width * 0.96 - x) * journey;
        y += (height * (0.30 + index * 0.09) - y) * journey;
      }
      const flicker = 0.52 + Math.sin(t * 0.9 + seed.flickerPhase) * 0.22;
      return {
        x, y, radius: (0.55 + seed.depth * 1.15) * Math.max(0.48, symbolScale),
        alpha: Math.max(0.12, flicker) * (0.5 + seed.depth * 0.5), depth: seed.depth,
        color: mixRgb(color, pale, 0.52 + seed.depth * 0.35),
      };
    });

    const rings = specValue.rings
      ? Array.from({ length: 3 }, (_, index) => shortest * (0.24 + this.audioLevel * 0.035) * (0.72 + index * 0.19 + ((this.stateElapsed * 0.38) % 1) * 0.12))
      : [];
    const transientGlow = specValue.glow + (['exito', 'activacion'].includes(this.state) ? Math.max(0, 1 - this.stateElapsed / 1.2) * 0.28 : 0);
    return { nodes, particles, connections: this.connections(color, specValue.connectionDensity, symbolScale), color, glow: transientGlow, scale, rings };
  }

  connections(color, density, symbolScale) {
    if (!this.profile.connectionsEnabled || density <= 0) return [];
    const count = Math.max(1, Math.round(this.edges.length * density));
    return this.edges.slice(0, count).flatMap(([start, end], index) => {
      if (this.state === 'error' && index === 2) return [];
      const wave = 0.5 + Math.sin(this.elapsed * 0.62 + index * 1.7) * 0.5;
      const progress = ['pensando', 'ejecutando'].includes(this.state) ? easeOutCubic((this.stateElapsed * 2 - index * 0.09) % 1.25) : 1;
      return [{ start, end, alpha: (0.28 + density * 0.45) * (0.72 + wave * 0.28), width: (0.62 + density * 0.5) * Math.max(0.55, symbolScale), color, progress }];
    });
  }

  motionTime(speed) {
    if (this.state === 'comprendiendo' && this.stateElapsed < 0.4) return this.stateMotionOrigin;
    if (this.state === 'comprendiendo') return this.stateMotionOrigin + (this.stateElapsed - 0.4) * speed;
    return this.elapsed * speed;
  }

  transientScale() {
    if (this.state === 'activacion') return 0.72 + easeOutCubic(this.stateElapsed / 0.6) * 0.28;
    if (this.state === 'retirada') return 1 - easeInOut(this.stateElapsed / 2.4) * 0.58;
    if (this.state === 'error') return 1 - Math.sin(Math.PI * Math.min(1, this.stateElapsed / 0.8)) * 0.06;
    return 1;
  }

  center(width, height) {
    let x = width * 0.5;
    let y = height * 0.52;
    if (this.state === 'atencion' && this.pointer) {
      x += (this.pointer[0] - 0.5) * width * 0.08;
      y += (this.pointer[1] - 0.5) * height * 0.08;
    }
    if (this.state === 'retirada') {
      const progress = easeInOut(this.stateElapsed / 2.4);
      x += width * 0.27 * progress;
      y += height * 0.20 * progress;
    }
    return [x, y];
  }

  alignmentAmount() { return this.state === 'exito' ? Math.sin(Math.PI * Math.min(1, this.stateElapsed / 1.2)) * 0.68 : 0; }
  confusionSplit(width) { return this.state === 'confusion' ? Math.sin(Math.PI * Math.min(1, this.stateElapsed / 1.8)) * width * 0.095 : 0; }

  repelPointer(x, y, width, height) {
    if (!this.pointer || this.profile.motionMultiplier === 0) return [x, y];
    const dx = x - this.pointer[0] * width;
    const dy = y - this.pointer[1] * height;
    const distance = Math.hypot(dx, dy);
    const influence = Math.min(width, height) * 0.12;
    if (distance <= 0.001 || distance >= influence) return [x, y];
    const push = (1 - distance / influence) * Math.min(width, height) * 0.035;
    return [x + (dx / distance) * push, y + (dy / distance) * push];
  }
}
