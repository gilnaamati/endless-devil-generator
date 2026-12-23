import * as THREE from './vendor/three.module.js';
import {MaskViewer} from './viewer.js';

const portraitSize = 192;
const maxModels = 15;
const clampPitch = pitch => Math.max(-89, Math.min(89, pitch));

export function withOrbit(front, offset) {
  return {yaw: front.yaw + offset.yaw, pitch: clampPitch(front.pitch + offset.pitch)};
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
    for (const {entry, box} of this.visible.values()) {
      const tile = box.getBoundingClientRect();
      const size = Math.min(tile.width, tile.height);
      entry.plane.scale.set(size, size, 1);
      entry.plane.position.set(tile.left - rect.left + tile.width / 2, rect.bottom - tile.bottom + tile.height / 2, 0);
    }
    this.schedule();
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
        entry.view.draw();
        entry.yaw = yaw;
        entry.pitch = pitch;
      }
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
    });
  }
}
