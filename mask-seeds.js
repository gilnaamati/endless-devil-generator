import {normalizeState, randomizeMask, seeded} from './schema.js';
import {rollRange} from './range-control.js';
import {FRAME_TRANSITION_FIELDS} from './frame-transition.js';
import {rollAppearance} from './dither-roll.js';

// A visit owns a 64-bit series. Its 32-bit position wraps independently.
export function newSequence() {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  return [high, low].map(word => word.toString(16).padStart(8, '0')).join('');
}

export function seedToken({series, index}) {
  if (series === null) return index.toString(16);
  // Interleave forward and backward positions so nearby links stay short.
  const offset = ((index << 1) ^ (index >> 31)) >>> 0;
  return series + (offset === 0 ? '' : offset.toString(16));
}

export function readSeed(url) {
  const token = url.hash.slice(1).toLowerCase();
  if (/^[0-9a-f]{16,24}$/.test(token)) {
    const offset = parseInt(token.slice(16) || '0', 16);
    return {series: token.slice(0, 16), index: ((offset >>> 1) ^ -(offset & 1)) >>> 0};
  }
  if (/^[0-9a-f]{1,8}$/.test(token)) return {series: null, index: parseInt(token, 16)};
  const decimal = url.searchParams.get('seed');
  if (decimal && /^\d{1,10}$/.test(decimal) && Number(decimal) <= 0xffffffff) {
    return {series: null, index: Number(decimal)};
  }
  return null;
}

// sfc32 takes three input words and a counter. Warm it up so every input
// word influences even the first draws used for geometry and the name.
function seriesStream(series, index) {
  let a = parseInt(series.slice(0, 8), 16);
  let b = parseInt(series.slice(8), 16);
  // Each series has its own odd stride, a permutation of all 32-bit positions.
  let c = Math.imul(index, (a ^ b) | 1) >>> 0;
  let d = 1;
  function next() {
    const t = (a + b + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (((c << 21) | (c >>> 11)) + t) >>> 0;
    return t / 0x100000000;
  }
  for (let i = 0; i < 16; i++) next();
  return next;
}

function randomStream(seed) {
  const rng = seeded(seed);
  // The lab aliases seed zero to one. Offset zero's stream so adjacent masks differ.
  if (seed === 0) rng();
  return rng;
}

export function maskForSeed(preset, {series, index}) {
  const state = normalizeState(preset);
  if (series === null && index === preset.seed) return state;
  const rng = series === null ? randomStream(index) : seriesStream(series, index);
  if (series === null) {
    state.seed = index;
    state.name = globalThis.HexileNames.generatePair(randomStream(index)).name;
  } else {
    state.seed = Math.floor(rng() * 0x100000000);
    state.name = globalThis.HexileNames.generatePair(rng).name;
  }
  randomizeMask(state, rng);
  for (const [part, enabled, settings] of [
    ['frame', state.mergeFrame, state.colorTransitions.shellToFrame],
    ['nose', state.mergeNoseBase, state.colorTransitions.shellToNose],
  ]) {
    if (enabled && state.shellFusion !== 'off' && state.parts.some(p => p.group === part && p.enabled && p.type !== 'none' && p.randomMode !== 'skip')) {
      for (const [key, field] of Object.entries(FRAME_TRANSITION_FIELDS)) rollRange(settings[key], field, rng);
    }
  }
  if (state.dither.active) {
    const visible = state.parts.filter(p => p.enabled && p.type !== 'none').map(p => p.group);
    // Keep the palette draw independent of GPU output, orbit and screen dimensions.
    state.dither = rollAppearance(state.dither, ['mask','lab','lights','view'], rng, visible);
  }
  return state;
}
