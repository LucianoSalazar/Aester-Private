import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGENT_TO_CONSTELLATION_STATE,
  ConstellationEngine,
  PALETTE,
  STATE_ORDER,
  STATE_SPECS,
  normalizeConstellationState,
} from '../src/ui/constellation/constellation-engine.js';

test('preserva los 15 estados y la paleta del prototipo recuperado', () => {
  assert.equal(STATE_ORDER.length, 15);
  assert.equal(STATE_SPECS.escuchando.colorKey, 'cyan');
  assert.equal(PALETTE.cyan, '#00E6FF');
  assert.equal(PALETTE.violet, '#8A5CFF');
  assert.equal(PALETTE.softRed, '#FF6B6B');
});

test('mapea los estados reales sin crear otra maquina de estados', () => {
  assert.equal(normalizeConstellationState('idle'), 'reposo');
  assert.equal(normalizeConstellationState('LISTENING'), 'escuchando');
  assert.equal(normalizeConstellationState('processing'), 'pensando');
  assert.equal(normalizeConstellationState('speaking'), 'hablando');
  assert.equal(normalizeConstellationState('executing_action'), 'ejecutando');
  assert.equal(normalizeConstellationState('muted'), 'silenciada');
  assert.equal(normalizeConstellationState('degraded'), 'confusion');
  assert.equal(AGENT_TO_CONSTELLATION_STATE.error, 'error');
});

test('genera geometria determinista y anillos de escucha', () => {
  const first = new ConstellationEngine('balanced', 108);
  const second = new ConstellationEngine('balanced', 108);
  first.setState('escuchando');
  second.setState('escuchando');
  first.setAudioLevel(0.65);
  second.setAudioLevel(0.65);
  first.advance(0.5);
  second.advance(0.5);
  const left = first.frame(580, 360);
  const right = second.frame(580, 360);
  assert.deepEqual(left, right);
  assert.equal(left.nodes.length, 7);
  assert.equal(left.particles.length, 64);
  assert.equal(left.rings.length, 3);
});

test('distingue escucha, pensamiento, habla, silencio y error', () => {
  const engine = new ConstellationEngine();
  const frames = {};
  for (const state of ['reposo', 'escuchando', 'pensando', 'hablando', 'silenciada', 'error']) {
    engine.setState(state);
    engine.advance(0.1);
    frames[state] = engine.frame(580, 360);
  }
  assert.equal(frames.reposo.rings.length, 0);
  assert.equal(frames.escuchando.rings.length, 3);
  assert.ok(frames.pensando.connections.length > frames.reposo.connections.length);
  assert.ok(frames.silenciada.particles.length < frames.reposo.particles.length);
  assert.notDeepEqual(frames.hablando.color, frames.pensando.color);
  assert.notDeepEqual(frames.error.color, frames.reposo.color);
});

test('movimiento reducido conserva posiciones y todos los estados producen valores finitos', () => {
  const reduced = new ConstellationEngine('reducedMotion');
  reduced.setState('pensando');
  const before = reduced.frame(520, 340).nodes.map(({ x, y }) => [x, y]);
  reduced.advance(1);
  const after = reduced.frame(520, 340).nodes.map(({ x, y }) => [x, y]);
  assert.deepEqual(after, before);

  const engine = new ConstellationEngine();
  for (const state of STATE_ORDER) {
    engine.setState(state);
    engine.advance(0.1);
    const frame = engine.frame(640, 420);
    for (const node of frame.nodes) {
      assert.ok(Number.isFinite(node.x), `${state}: x finito`);
      assert.ok(Number.isFinite(node.y), `${state}: y finito`);
      assert.ok(Number.isFinite(node.radius), `${state}: radio finito`);
    }
  }
});
