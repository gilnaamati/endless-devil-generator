import {MaskViewer} from './viewer.js';
import {maskForSeed, newSequence, readSeed, seedToken} from './mask-seeds.js';

const stage = document.getElementById('stage');
const caption = document.getElementById('name');
const status = document.getElementById('status');
const previous = document.getElementById('previous');
const next = document.getElementById('next');
const intro = document.getElementById('intro');
const help = document.getElementById('help');
const copyStatus = document.getElementById('copyStatus');
const publicGallery = 'https://endlessdevils.top/';
let feedbackTimer;

const info = document.getElementById('info');
function toggleHelp(event) {
  if (help.open) {
    help.close();
    if (event.type === 'keydown' || event.detail === 0) {
      info.focus({preventScroll: true});
    } else if (document.activeElement === info) {
      // Some mobile browsers restore focus to the opener when the dialog closes.
      info.blur();
    }
  } else {
    positionNameHint();
    help.show();
    help.focus({preventScroll: true});
  }
  info.setAttribute('aria-expanded', String(help.open));
}
info.onclick = toggleHelp;
document.getElementById('closeHelp').onclick = toggleHelp;
function positionNameHint() {
  help.style.setProperty('--caption-top', caption.getBoundingClientRect().top + 'px');
}
new ResizeObserver(positionNameHint).observe(caption);
window.addEventListener('resize', positionNameHint);

async function copyDevilLink(seed) {
  const url = new URL(publicGallery);
  url.hash = seedToken(seed);
  try {
    await navigator.clipboard.writeText(url.href);
  } catch {
    const field = document.createElement('textarea');
    field.value = url.href;
    field.style.cssText = 'position:fixed;left:-10000px;top:0';
    document.body.append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    field.remove();
    caption.focus({preventScroll:true});
    if (!copied) {
      window.prompt('Copy this devil’s link', url.href);
      return;
    }
  }
  clearTimeout(feedbackTimer);
  copyStatus.textContent = 'Link copied';
  feedbackTimer = setTimeout(() => { copyStatus.textContent = ''; }, 1800);
}

function remember(seed) {
  const url = new URL(location.href);
  url.searchParams.delete('seed');
  url.hash = seedToken(seed);
  history.replaceState(null, '', url);
}
function bindMaskGestures(canvas, step, reset) {
  let touch = null;
  let pending = null;
  const moved = e => Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 7;
  function navigate() {
    clearTimeout(pending.timer);
    const direction = pending.direction;
    pending = null;
    step(direction);
  }
  canvas.addEventListener('pointerdown', e => {
    touch = e.isPrimary && e.button === 0 ? {id:e.pointerId, x:e.clientX, y:e.clientY} : null;
  });
  canvas.addEventListener('pointermove', e => {
    if (touch?.id === e.pointerId && moved(e)) touch = null;
  });
  canvas.addEventListener('pointercancel', () => { touch = null; });
  canvas.addEventListener('pointerup', e => {
    if (touch?.id !== e.pointerId) return;
    const isTap = !moved(e);
    touch = null;
    if (!isTap) return;
    const bounds = canvas.getBoundingClientRect();
    const direction = e.clientX < bounds.left + bounds.width / 2 ? -1 : 1;
    if (pending) {
      if (pending.direction === direction && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) <= 24) {
        clearTimeout(pending.timer);
        pending = null;
        reset();
        return;
      }
      navigate();
    }
    pending = {x:e.clientX, y:e.clientY, direction, timer:setTimeout(navigate, 260)};
  });
}

async function start() {
  const response = await fetch('mask-preset.json');
  if (!response.ok) throw Error('Could not load the mask settings. Reload to try again.');
  const preset = await response.json();
  const viewer = new MaskViewer(stage);
  viewer.controls.enablePan = false;
  viewer.controls.enableDamping = false;
  viewer.controls.rotateSpeed = .8;
  const canvas = viewer.renderer.domElement;
  const series = newSequence();
  const linked = readSeed(new URL(location.href));
  const origin = linked ?? {series, index: 0};
  let position = 0;
  let seed = origin;
  let home;
  function resetView() {
    viewer.setAngles(home);
    viewer.framePresentation();
  }
  function show(value) {
    const state = maskForSeed(preset, value);
    // A tall crown or a wide frame should fit even on a narrow phone.
    state.framing.min = 1;
    viewer.update(state);
    viewer.controls.autoRotate = false;
    const firstMask = !home;
    home = state.dither.active ? state.dither.view : {yaw:0,pitch:0};
    if (firstMask) viewer.setAngles(home);
    viewer.framePresentation();
    seed = value;
    copyStatus.textContent = '';
    caption.textContent = state.name;
    caption.setAttribute('aria-label', state.name + ' · Copy link');
    document.title = state.name + ' · Endless Devil Generator';
    // A bare gallery address gives each new visit a fresh series.
    if (linked || position !== 0) remember(seed);
    else history.replaceState(null, '', location.pathname + location.search);
  }
  show(seed);
  status.hidden = true;
  intro.hidden = false;
  previous.disabled = next.disabled = caption.disabled = false;
  caption.onclick = event => {
    event.stopPropagation();
    copyDevilLink(seed);
  };
  const step = direction => {
    position = (position + direction) >>> 0;
    show(position === 0 ? origin : {series, index: position});
    intro.hidden = true;
  };
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  document.getElementById('helpPrev').onclick = () => step(-1);
  document.getElementById('helpNext').onclick = () => step(1);
  bindMaskGestures(canvas, step, resetView);
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key.toLowerCase() === 'i' || (e.key === 'Escape' && help.open)) {
      if (!e.repeat) toggleHelp(e);
      return;
    }
    if (e.key === ' ' && e.target.closest('button')) return;
    if (!['ArrowLeft','ArrowRight',' '].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) step(e.key === 'ArrowLeft' ? -1 : 1);
  });
  // Refit the current orbit when the viewport changes shape.
  let lastAspect = stage.clientWidth / stage.clientHeight;
  new ResizeObserver(() => {
    const aspect = stage.clientWidth / stage.clientHeight;
    if (!Number.isFinite(aspect) || aspect === lastAspect) return;
    lastAspect = aspect;
    viewer.framePresentation();
  }).observe(stage);
  // Mobile browsers require a user gesture for native fullscreen.
  document.addEventListener('click', () => {
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, {once:true});
}
// Following another shared fragment in the same tab is a new visit.
window.addEventListener('hashchange', () => location.reload());
start().catch(error => {
  status.hidden = false;
  status.textContent = 'The gallery could not display this mask. Check that WebGL 2 is enabled and reload.';
  console.error(error);
});
