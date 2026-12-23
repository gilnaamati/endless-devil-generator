import * as THREE from './vendor/three.module.js';
import {MaskViewer} from './viewer.js';

const portraitSize = 192;
const maxModels = 30;
const clampPitch = pitch => Math.max(-89, Math.min(89, pitch));

export function withOrbit(front, offset) {
  return {yaw: front.yaw + offset.yaw, pitch: clampPitch(front.pitch + offset.pitch)};
}

// Fit the posed silhouette in camera space. Crop the unused sides of the square
// texture so a tall mask can fill a tall cell without stretching it.
function framePortrait(entry) {
  const {view, target} = entry;
  const {camera, root} = view;
  camera.updateMatrixWorld();
  root.updateMatrixWorld(true);
  const local = new THREE.Matrix4();
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    local.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
    const m = local.elements;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const u = m[0]*x + m[4]*y + m[8]*z + m[12];
      const v = m[1]*x + m[5]*y + m[9]*z + m[13];
      left = Math.min(left, u);
      right = Math.max(right, u);
      bottom = Math.min(bottom, v);
      top = Math.max(top, v);
    }
  });
  const extent = Math.max(right - left, top - bottom);
  if (!(extent > 0)) return;
  // A transparent texel on either side keeps the outermost tips intact.
  const texel = extent / (portraitSize - 2);
  const span = extent + 2 * texel;
  camera.left = (left + right - span) / 2;
  camera.right = camera.left + span;
  camera.bottom = (bottom + top - span) / 2;
  camera.top = camera.bottom + span;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  const width = (right - left + 2 * texel) / span;
  const height = (top - bottom + 2 * texel) / span;
  target.texture.repeat.set(width, height);
  target.texture.offset.set((1 - width) / 2, (1 - height) / 2);
  entry.aspect = width / height;
}

// Keep the visible models on the GPU. Each portrait has its own lights and inks,
// but all portraits share one renderer and one canvas over the grid.
export class GalleryPortraits {
  constructor(grid) {
    this.grid = grid;
    this.cache = new Map();
    this.visible = new Map();
    this.frame = 0;
    this.offset = {yaw: 0, pitch: 0};
    this.renderer = new THREE.WebGLRenderer({alpha: true, antialias: false});
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.className = 'gallery-canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(0, 1, 1, 0, .1, 10);
    this.camera.position.z = 1;
    this.quad = new THREE.PlaneGeometry(1, 1);
    new ResizeObserver(() => this.layout()).observe(grid);
  }

  clearPage() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.grid.style.removeProperty('--packed-columns');
    this.grid.style.removeProperty('--packed-rows');
    this.scene.clear();
    this.visible.clear();
  }

  attach() {
    this.grid.append(this.renderer.domElement);
    this.layout();
  }

  makeRoom() {
    if (this.cache.size < maxModels) return;
    for (const [slot, entry] of this.cache) {
      if (this.visible.has(slot)) continue;
      entry.view.dispose();
      entry.target.dispose();
      entry.plane.material.dispose();
      this.cache.delete(slot);
      return;
    }
  }

  add(slot, box, makeState) {
    let entry = this.cache.get(slot);
    if (!entry) {
      this.makeRoom();
      const state = makeState();
      const view = new MaskViewer(null, {continuous: false, previewRenderer: this.renderer, previewSize: portraitSize});
      view.update(state);
      view.controls.autoRotate = false;
      const front = state.dither.active ? state.dither.view : {yaw: 0, pitch: 0};
      view.setAngles(front);
      view.framePresentation();
      // Thumbnail shadows need only enough detail for a single grid cell.
      for (const bank of view.ditherRenderer.banks) {
        for (const light of bank.spots) light.shadow.mapSize.set(192, 192);
      }
      const target = new THREE.WebGLRenderTarget(portraitSize, portraitSize, {
        colorSpace: THREE.SRGBColorSpace, magFilter: THREE.NearestFilter
      });
      const plane = new THREE.Mesh(this.quad, new THREE.MeshBasicMaterial({
        map: target.texture, transparent: true, toneMapped: false, depthTest: false, depthWrite: false
      }));
      entry = {view, front, target, plane, name: state.name};
    }
    this.cache.delete(slot);
    this.cache.set(slot, entry);
    this.visible.set(slot, {entry, box});
    this.scene.add(entry.plane);
    return entry.name;
  }

  layout() {
    if (this.grid.hidden) return;
    const rect = this.grid.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const width = Math.round(rect.width), height = Math.round(rect.height);
    const canvas = this.renderer.domElement;
    if (canvas.width !== width || canvas.height !== height) this.renderer.setSize(width, height, false);
    this.camera.right = rect.width;
    this.camera.top = rect.height;
    this.camera.updateProjectionMatrix();
    this.grid.style.removeProperty('--packed-columns');
    this.grid.style.removeProperty('--packed-rows');
    this.columns = Number(this.grid.style.getPropertyValue('--columns'));
    this.rows = Number(this.grid.style.getPropertyValue('--rows'));
    const tiles = Array.from(this.grid.querySelectorAll('.tile'));
    for (const portrait of this.visible.values()) {
      const tile = portrait.box.parentElement;
      portrait.index = tiles.indexOf(tile);
      portrait.label = tile.querySelector('.label');
      const label = portrait.label.getBoundingClientRect();
      portrait.labelWidth = label.width;
      portrait.labelHeight = label.height;
    }
    this.schedule();
  }

  pack() {
    const rect = this.grid.getBoundingClientRect();
    const cellWidth = rect.width / this.columns, cellHeight = rect.height / this.rows;
    const widths = Array(this.columns).fill(0), heights = Array(this.rows).fill(0);
    for (const portrait of this.visible.values()) {
      const {entry, index, labelWidth, labelHeight} = portrait;
      const aspect = entry.aspect || 1;
      const height = Math.max(0, Math.min(cellHeight - labelHeight, cellWidth / aspect));
      const width = height * aspect;
      const col = index % this.columns, row = Math.floor(index / this.columns);
      widths[col] = Math.max(widths[col], width, labelWidth);
      heights[row] = Math.max(heights[row], height + labelHeight);
    }
    // Keep unfilled cells steady while generating. Once ready, bring entire
    // columns and rows together around their widest and tallest contents.
    if (this.visible.size === this.columns * this.rows) {
      const packedWidth = widths.reduce((sum, w) => sum + w, 0);
      const packedHeight = heights.reduce((sum, h) => sum + h, 0);
      const scale = Math.min(rect.width / packedWidth, rect.height / packedHeight);
      this.grid.style.setProperty('--packed-columns', widths.map(w => w * scale + 'px').join(' '));
      this.grid.style.setProperty('--packed-rows', heights.map(h => h * scale + 'px').join(' '));
    }
    for (const {entry, box, label} of this.visible.values()) {
      const area = box.getBoundingClientRect();
      const aspect = entry.aspect || 1;
      const height = Math.min(area.height, area.width / aspect);
      entry.plane.scale.set(height * aspect, height, 1);
      const spare = (area.height - height) / 2;
      label.style.transform = 'translateY(' + spare + 'px)';
      entry.plane.position.set(area.left - rect.left + area.width / 2, rect.bottom - area.bottom + area.height / 2, 0);
    }
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const {renderer} = this;
      renderer.setClearColor(0, 0);
      for (const {entry} of this.visible.values()) {
        const {yaw, pitch} = withOrbit(entry.front, this.offset);
        if (entry.yaw === yaw && entry.pitch === pitch) continue;
        entry.view.setAngles({yaw, pitch});
        renderer.setRenderTarget(entry.target);
        entry.view.draw(() => framePortrait(entry));
        entry.yaw = yaw;
        entry.pitch = pitch;
      }
      this.pack();
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    });
  }
}
