import {normalizeState, randomizeMask, seeded} from './schema.js';
import {rollRange} from './range-control.js';
import {FRAME_TRANSITION_FIELDS} from './frame-transition.js';
import {rollAppearance} from './dither-roll.js';

export function parseSeed(value) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) return null;
  const seed = Number(value);
  return seed <= 0xffffffff ? seed : null;
}

function randomStream(seed) {
  const rng = seeded(seed);
  // The lab aliases seed zero to one. Offset zero's stream so adjacent masks differ.
  if (seed === 0) rng();
  return rng;
}

export function maskForSeed(preset, seed) {
  const state = normalizeState(preset);
  if (seed === preset.seed) return state;
  state.seed = seed;
  state.name = globalThis.HexileNames.generatePair(randomStream(seed)).name;
  const rng = randomStream(seed);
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
