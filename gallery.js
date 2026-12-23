import {GalleryPortraits, withOrbit} from './gallery-portraits.js';
import {MaskViewer} from './viewer.js';
import {maskForSeed, newSequence, readSeed, seedToken} from './mask-seeds.js';

const stage = document.getElementById('stage');
const caption = document.getElementById('name');
const status = document.getElementById('status');
const previous = document.getElementById('previous');
const next = document.getElementById('next');
const grid = document.getElementById('galleryGrid');
const galleryButton = document.getElementById('gallery');
const toggleNames = document.getElementById('toggleNames');
const previousLabel = document.getElementById('previousLabel');
const nextLabel = document.getElementById('nextLabel');
const sizes = document.getElementById('gallerySizes');
const hint = document.getElementById('rotationHint');
const generate = document.getElementById('generate');
const share = document.getElementById('share');
const help = document.getElementById('help');
const copyStatus = document.getElementById('copyStatus');
const publicGallery = 'https://endlessdevils.top/';
let feedbackTimer;

const info = document.getElementById('info');
function toggleHelp() {
  if (help.open) help.close();
  else help.showModal();
}
info.onclick = toggleHelp;
document.getElementById('closeHelp').onclick = toggleHelp;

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
const doubleTapMs = 330;

// Some mobile browsers synthesize zoom before delivering a second button click.
// Handle that touch locally while leaving pinch gestures elsewhere available.
let buttonStart, lastButtonTap;
document.addEventListener('touchstart', event => {
  const button = event.target.closest('button:enabled');
  const touch = event.touches[0];
  buttonStart = button && event.touches.length === 1
    ? {button, x: touch.clientX, y: touch.clientY} : null;
  if (!buttonStart) lastButtonTap = null;
}, {passive: true});
document.addEventListener('touchcancel', () => { buttonStart = lastButtonTap = null; });
document.addEventListener('touchend', event => {
  const start = buttonStart;
  buttonStart = null;
  const touch = event.changedTouches[0];
  if (!start || event.touches.length || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 7) {
    lastButtonTap = null;
    return;
  }
  if (event.cancelable && lastButtonTap?.button === start.button && event.timeStamp - lastButtonTap.time <= doubleTapMs) {
    event.preventDefault();
    start.button.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, detail: 1,
      clientX: touch.clientX, clientY: touch.clientY}));
  }
  lastButtonTap = {button: start.button, time: event.timeStamp};
}, {passive: false});
document.addEventListener('dblclick', event => {
  if (event.target.closest('button, #stage, #galleryGrid')) event.preventDefault();
});

function bindSurfaceTaps(surface, tap) {
  let touch = null;
  const moved = e => Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 7;
  surface.addEventListener('pointerdown', e => {
    touch = e.isPrimary && e.button === 0 ? {id:e.pointerId, x:e.clientX, y:e.clientY} : null;
  });
  surface.addEventListener('pointermove', e => {
    if (touch?.id === e.pointerId && moved(e)) touch = null;
  });
  surface.addEventListener('pointercancel', () => { touch = null; });
  surface.addEventListener('pointerup', e => {
    if (touch?.id !== e.pointerId) return;
    const isTap = !moved(e);
    touch = null;
    if (!isTap) return;
    tap(e);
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
  canvas.addEventListener('click', () => {
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, {once: true});
  const series = newSequence();
  const linked = readSeed(new URL(location.href));
  const origin = linked ?? {series, index: 0};
  let position = 0;
  let oldest = 0;
  let newest = 0;
  let browsing = false;
  let pageVersion = 0;
  let displayed;
  let home;
  let portraits;
  let pageSize = 6;
  let pendingTap;
  function cancelTap() {
    clearTimeout(pendingTap?.timer);
    pendingTap = null;
  }
  function tapSurface(surface, event, singleTap) {
    const {clientX: x, clientY: y} = event;
    if (pendingTap) {
      const first = pendingTap;
      cancelTap();
      if (first.surface === surface && event.timeStamp - first.time <= doubleTapMs &&
          Math.hypot(x - first.x, y - first.y) <= 28) {
        resetView();
        return;
      }
      first.singleTap?.();
      if (!surface.isConnected || surface.closest('[hidden]')) return;
    }
    const timer = setTimeout(() => { pendingTap = null; singleTap?.(); }, doubleTapMs);
    pendingTap = {surface, x, y, time: event.timeStamp, timer, singleTap};
  }
  let draggedDegrees = 0;
  let singleDragAngle;
  const wrappedAngle = degrees => ((degrees + 540) % 360 + 360) % 360 - 180;
  function learnRotation(degrees) {
    if (!hint.disabled) return;
    draggedDegrees += degrees;
    if (draggedDegrees >= 20) {
      hint.textContent = 'double tap to reset view';
      hint.disabled = false;
    }
  }
  function cameraAngles() {
    return {yaw: viewer.controls.getAzimuthalAngle() * 180 / Math.PI,
      pitch: 90 - viewer.controls.getPolarAngle() * 180 / Math.PI};
  }
  viewer.controls.addEventListener('start', () => { singleDragAngle = cameraAngles(); });
  viewer.controls.addEventListener('end', () => { singleDragAngle = null; });
  viewer.controls.addEventListener('change', () => {
    if (!singleDragAngle || browsing) return;
    const angle = cameraAngles();
    learnRotation(Math.hypot(wrappedAngle(angle.yaw - singleDragAngle.yaw), angle.pitch - singleDragAngle.pitch));
    singleDragAngle = angle;
  });
  const seedAt = slot => slot === 0 ? origin : {series, index: slot >>> 0};

  function display(slot) {
    if (displayed?.slot !== slot) {
      const state = maskForSeed(preset, seedAt(slot));
      state.framing.min = 1;
      viewer.update(state, {cacheKey: slot});
      // The page supplies one continuous backdrop for both portraits and the live view.
      viewer.renderer.setClearColor(0, 0);
      viewer.controls.autoRotate = false;
      const front = state.dither.active ? state.dither.view : {yaw:0, pitch:0};
      if (!displayed) viewer.setAngles(front);
      displayed = {slot, name: state.name, front};
    }
    viewer.framePresentation();
    return displayed;
  }

  function fillTile(tile, slot) {
    const box = document.createElement('span');
    box.className = 'portrait';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = portraits.add(slot, box, () => {
      const state = maskForSeed(preset, seedAt(slot));
      state.framing.min = 1;
      return state;
    });
    tile.replaceChildren(label, box);
    tile.setAttribute('aria-label', label.textContent);
    tile.disabled = false;
    tile.dataset.slot = String(slot);
  }

  async function fillPage(version, tiles) {
    for (const [slot, tile] of tiles) {
      // Let the browser paint the placeholders and each finished portrait between builds.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 20)));
      if (version !== pageVersion) return;
      try {
        fillTile(tile, slot);
        portraits.layout();
      } catch (error) {
        console.error(error);
        tile.textContent = 'Open devil';
        tile.setAttribute('aria-label', 'Open devil without preview');
        tile.disabled = false;
        tile.dataset.slot = String(slot);
      }
    }
  }

  function showPage() {
    const columns = pageSize >= 20 ? 4 : pageSize === 6 ? 2 : 3;
    grid.style.setProperty('--columns', columns);
    grid.style.setProperty('--rows', pageSize / columns);
    const tiles = [];
    grid.replaceChildren();
    for (let slot = position; slot > position - pageSize; slot--) {
      const tile = document.createElement('button');
      tile.className = 'tile';
      grid.append(tile);
      if (portraits.cache.has(slot)) {
        fillTile(tile, slot);
      } else {
        tile.disabled = true;
        tile.setAttribute('aria-label', 'Generating devil');
        tile.innerHTML = '<span class="ghost" aria-hidden="true"><span class="progress"></span></span>';
        tiles.push([slot, tile]);
      }
    }
    portraits.attach();
    fillPage(pageVersion, tiles);
  }

  function navigate(slot, galleryMode) {
    cancelTap();
    pageVersion++;
    const leavingGallery = browsing && !galleryMode;
    if (!browsing && galleryMode) {
      portraits ??= new GalleryPortraits(grid);
      const angle = cameraAngles();
      portraits.offset = {yaw: wrappedAngle(angle.yaw - home.yaw), pitch: angle.pitch - home.pitch};
    }
    portraits?.clearPage();
    position = slot;
    browsing = galleryMode;
    viewer.paused = browsing;
    document.body.classList.toggle('browsing', browsing);
    grid.hidden = sizes.hidden = toggleNames.hidden = !browsing;
    share.hidden = caption.hidden = hint.hidden = browsing;
    galleryButton.textContent = browsing ? 'Devil view' : 'Gallery';
    galleryButton.setAttribute('aria-pressed', String(browsing));
    copyStatus.textContent = '';
    viewer.resize();
    if (browsing) {
      showPage();
      document.title = 'Gallery · Endless Devils';
    } else {
      const {name, front} = display(slot);
      home = front;
      if (leavingGallery) {
        viewer.setAngles(withOrbit(front, portraits.offset));
        viewer.framePresentation();
      }
      caption.textContent = name;
      caption.setAttribute('aria-label', name + ' · Copy link');
      document.title = name + ' · Endless Devils';
      viewer.draw();
    }
    const count = browsing ? pageSize : 1;
    const first = position - count + 1;
    oldest = Math.min(oldest, first);
    newest = Math.max(newest, position);
    const previousText = browsing ? 'Prev ' + count + ' devils' : 'Previous devil';
    const nextText = browsing ? 'Next ' + count + ' devils' : 'Next devil';
    previousLabel.textContent = previousText + (first - count < oldest ? ' (generate new)' : '');
    nextLabel.textContent = nextText + (position + count > newest ? ' (generate new)' : '');
    if (linked || position !== 0) remember(seedAt(position));
    else history.replaceState(null, '', location.pathname + location.search);
  }
  function step(direction) {
    const distance = browsing ? pageSize : 1;
    navigate(position + direction * distance, browsing);
  }
  function generateDevil() { navigate(newest + 1, browsing); }
  navigate(0, false);
  status.hidden = true;
  previous.disabled = next.disabled = false;
  share.disabled = caption.disabled = generate.disabled = galleryButton.disabled = false;
  caption.onclick = share.onclick = () => copyDevilLink(seedAt(position));
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  generate.onclick = generateDevil;
  galleryButton.onclick = () => navigate(position, !browsing);
  function resetView() {
    if (browsing) {
      portraits.offset = {yaw: 0, pitch: 0};
      portraits.schedule();
    } else {
      viewer.setAngles(home);
      viewer.framePresentation();
    }
  }
  hint.onclick = event => {
    if (event.detail === 0) resetView(); // Keyboard or assistive activation.
  };
  bindSurfaceTaps(hint, event => { if (!hint.disabled) tapSurface(hint, event); });
  toggleNames.onclick = () => {
    const hidden = grid.classList.toggle('names-hidden');
    toggleNames.textContent = hidden ? 'Show names' : 'Hide names';
    portraits.layout();
  };
  sizes.onclick = event => {
    const button = event.target.closest('button');
    if (!button || Number(button.textContent) === pageSize) return;
    pageSize = Number(button.textContent);
    for (const option of sizes.children) option.setAttribute('aria-pressed', String(option === button));
    navigate(position, true);
  };
  let drag;
  let suppressClick = false;
  grid.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    suppressClick = false;
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY};
  });
  grid.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId || !browsing) return;
    if (!e.buttons) { drag = null; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!suppressClick && Math.hypot(dx, dy) < 6) return;
    if (!suppressClick) grid.setPointerCapture(e.pointerId);
    suppressClick = true;
    const scale = 200 / Math.max(200, Math.min(grid.clientWidth, grid.clientHeight));
    const orbit = portraits.offset;
    const pitch = Math.max(-89, Math.min(89, orbit.pitch + dy * scale));
    learnRotation(Math.hypot(dx * scale, pitch - orbit.pitch));
    portraits.offset = {yaw: wrappedAngle(orbit.yaw - dx * scale), pitch};
    portraits.schedule();
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    grid.addEventListener(type, e => {
      if (drag?.id === e.pointerId && (type !== 'lostpointercapture' || e.target === grid)) drag = null;
    });
  }
  grid.addEventListener('click', e => {
    const tile = e.target.closest('.tile:enabled');
    if (e.detail === 0 && tile) navigate(Number(tile.dataset.slot), false);
  });
  bindSurfaceTaps(grid, event => {
    if (suppressClick || !browsing) return;
    const tile = event.target.closest('.tile:enabled');
    tapSurface(tile || grid, event, tile ? () => navigate(Number(tile.dataset.slot), false) : undefined);
  });
  bindSurfaceTaps(canvas, event => {
    if (browsing || help.open) return;
    const bounds = canvas.getBoundingClientRect();
    const direction = event.clientX < bounds.left + bounds.width / 2 ? -1 : 1;
    tapSurface(canvas, event, () => step(direction));
  });
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key.toLowerCase() === 'i') {
      if (!e.repeat) toggleHelp();
      return;
    }
    if (help.open || !['ArrowLeft','ArrowRight',' '].includes(e.key)) return;
    if (e.key === ' ' && e.target.closest('button')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === ' ') generateDevil();
    else step(e.key === 'ArrowLeft' ? -1 : 1);
  });
  new ResizeObserver(() => viewer.framePresentation()).observe(stage);
}
window.addEventListener('hashchange', () => location.reload());
start().catch(error => {
  status.hidden = false;
  status.textContent = 'The gallery could not display this devil. Check that WebGL 2 is enabled and reload.';
  console.error(error);
});
