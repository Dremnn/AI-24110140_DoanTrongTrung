import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AssetLoader } from "/realistic/asset_loader.js";
import { RealisticCityBuilder, TILE_SIZE } from "/realistic/city_builder_24.js";

export { TILE_SIZE };

export class CityScene3D {
  constructor(container, { onTileClick, onTrashClick } = {}) {
    this.container = container;
    this.onTileClick = onTileClick || (() => {});
    this.onTrashClick = onTrashClick || (() => {});
    this.disposed = false;
    this.rows = 0;
    this.cols = 0;
    this.eyeCamTarget = new THREE.Vector3(0, 0, 0);
    this.waterMeshes = [];

    const w = Math.max(100, container.clientWidth);
    const h = Math.max(100, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc9d4df);
    this.scene.fog = new THREE.FogExp2(0xc9d4df, 0.0032);

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.25, 700);
    this.defaultCamPos = new THREE.Vector3(40, 48, 52);
    this.defaultTarget = new THREE.Vector3(0, 0, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Static shadow baking: do NOT re-render millions of static building/tree tris into the shadow map every frame!
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 300;

    this._setupLights();

    this.assetLoader = new AssetLoader(this.renderer);
    this.cityBuilder = new RealisticCityBuilder(this.assetLoader);
    this._readyPromise = null;

    this.cityGroup = new THREE.Group();
    this.roadblockGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    this.entitiesGroup = new THREE.Group();
    this.scene.add(this.cityGroup, this.roadblockGroup, this.overlayGroup, this.entitiesGroup);

    this.walkableTiles = [];
    this.trashPickMeshes = [];
    this.chargerBeacons = [];
    this._tickCallbacks = [];

    this.previewEnabled = false;
    this.previewRot = 0;
    this.previewBarrier = this.cityBuilder.createRoadblockMesh({ transparent: true });
    this.previewBarrier.visible = false;
    this.scene.add(this.previewBarrier);

    this.followEnabled = false;
    this.followTarget = null;
    this._followOffset = new THREE.Vector3(12, 16, 16);

    this._raycaster = new THREE.Raycaster();
    this._pointerDownPos = new THREE.Vector2();
    this._bindEvents();

    this._frameCount = 0;
    this._lastFpsTime = performance.now();
    this._stats = { fps: 0, drawCalls: 0, triangles: 0 };

    this._clock = new THREE.Clock();
    this._animate();
  }

  async ready() {
    if (!this._readyPromise) {
      this._readyPromise = (async () => {
        await this.cityBuilder.preload();
        if (this.cityBuilder.hdri) {
          this.scene.environment = this.cityBuilder.hdri.envMap;
          this.scene.background = this.cityBuilder.hdri.background;
          this.scene.backgroundBlurriness = 0.02;
          this.scene.environmentIntensity = 0.78;
        }
        // Rebuild preview barrier using loaded Poly Haven concrete barrier GLTF
        this.scene.remove(this.previewBarrier);
        this.previewBarrier = this.cityBuilder.createRoadblockMesh({ transparent: true });
        this.previewBarrier.visible = false;
        this.scene.add(this.previewBarrier);
      })();
    }
    return this._readyPromise;
  }

  getStats() {
    return { ...this._stats };
  }

  requestShadowUpdate() {
    if (this.renderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xcbe0f5, 0x6f6c62, 0.55);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    sun.position.set(36, 62, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 8;
    sun.shadow.camera.far = 180;
    const d = 58;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    this.sunLight = sun;
    this.scene.add(sun);
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.disposed) return;
      const w = Math.max(100, this.container.clientWidth);
      const h = Math.max(100, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener("resize", this._onResize);

    const dom = this.renderer.domElement;
    this._onPointerDown = (e) => {
      this._pointerDownPos.set(e.clientX, e.clientY);
    };
    this._onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - this._pointerDownPos.x, e.clientY - this._pointerDownPos.y);
      if (dist > 6) return;

      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.camera);

      if (this.trashPickMeshes.length > 0) {
        const trashHits = this._raycaster.intersectObjects(this.trashPickMeshes, true);
        if (trashHits.length > 0) {
          let obj = trashHits[0].object;
          while (obj && !obj.userData?.trashId) obj = obj.parent;
          if (obj?.userData?.trashId) {
            this.onTrashClick(obj.userData.trashId);
            return;
          }
        }
      }

      const tileHits = this._raycaster.intersectObjects(this.walkableTiles, false);
      if (tileHits.length > 0) {
        const { r, c } = tileHits[0].object.userData;
        this.onTileClick(r, c);
      }
    };
    this._onPointerMove = (e) => {
      if (!this.previewEnabled || this.walkableTiles.length === 0) {
        this.previewBarrier.visible = false;
        return;
      }
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.camera);
      const tileHits = this._raycaster.intersectObjects(this.walkableTiles, false);
      if (tileHits.length > 0) {
        const { r, c } = tileHits[0].object.userData;
        const pos = this.gridToWorld(r, c, 0);
        this.previewBarrier.position.set(pos.x, 0, pos.z);
        this.previewBarrier.rotation.y = (this.previewRot * Math.PI) / 180;
        this.previewBarrier.visible = true;
      } else {
        this.previewBarrier.visible = false;
      }
    };
    this._onPointerLeave = () => {
      this.previewBarrier.visible = false;
    };

    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("pointerup", this._onPointerUp);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointerleave", this._onPointerLeave);
  }

  onTick(cb) {
    this._tickCallbacks.push(cb);
  }

  gridToWorld(r, c, y = 0) {
    const x = (c - this.cols / 2 + 0.5) * TILE_SIZE;
    const z = (r - this.rows / 2 + 0.5) * TILE_SIZE;
    return new THREE.Vector3(x, y, z);
  }

  footprintToWorld(r, c, spanR = 1, spanC = 1, y = 0) {
    const centerR = r + (spanR - 1) * 0.5;
    const centerC = c + (spanC - 1) * 0.5;
    return this.gridToWorld(centerR, centerC, y);
  }

  setTrashPickMeshes(meshes) {
    this.trashPickMeshes = meshes || [];
  }

  loadMap(mapData) {
    this._clearGroup(this.cityGroup);
    this._clearGroup(this.roadblockGroup);
    this.walkableTiles = [];
    this.chargerBeacons = [];
    this.previewBarrier.visible = false;

    this.rows = mapData.rows;
    this.cols = mapData.cols;

    const { group, walkableTiles, chargerBeacons, eyeCamTarget, waterMeshes } = this.cityBuilder.buildMap(mapData);
    this.cityGroup.add(group);
    this.walkableTiles = walkableTiles;
    this.chargerBeacons = chargerBeacons;
    this.eyeCamTarget = eyeCamTarget ? eyeCamTarget.clone() : new THREE.Vector3(0, 0, 0);
    this.waterMeshes = waterMeshes || [];

    const span = Math.max(this.rows, this.cols) * TILE_SIZE;
    if (this.sunLight) {
      const sd = span * 0.58;
      this.sunLight.shadow.camera.left = -sd;
      this.sunLight.shadow.camera.right = sd;
      this.sunLight.shadow.camera.top = sd;
      this.sunLight.shadow.camera.bottom = -sd;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this.defaultCamPos.set(span * 0.48, span * 0.62, span * 0.62);
    this.defaultTarget.set(0, 1.5, 0);
    this.resetCamera();
    this.requestShadowUpdate();
    clearTimeout(this._shadowBakeTimer);
    this._shadowBakeTimer = setTimeout(() => this.requestShadowUpdate(), 550);
  }

  setRoadblockPreviewState({ enabled, rot = 0 }) {
    this.previewEnabled = Boolean(enabled);
    this.previewRot = rot;
    this.previewBarrier.rotation.y = (this.previewRot * Math.PI) / 180;
    if (!this.previewEnabled) {
      this.previewBarrier.visible = false;
    }
  }

  setRoadblocks(items) {
    this._clearGroup(this.roadblockGroup);
    for (const item of items || []) {
      const r = Array.isArray(item) ? item[0] : item.r;
      const c = Array.isArray(item) ? item[1] : item.c;
      const rot = Array.isArray(item) ? 0 : item.rot || 0;
      const pos = this.gridToWorld(r, c, 0);
      const grp = this.cityBuilder.createRoadblockMesh({ transparent: false });
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = (rot * Math.PI) / 180;
      this.roadblockGroup.add(grp);
    }
    this.requestShadowUpdate();
  }

  setFollowEnabled(enabled) {
    this.followEnabled = Boolean(enabled);
  }

  setFollowTarget(worldPos) {
    this.followTarget = worldPos ? worldPos.clone() : null;
  }

  resetCamera() {
    this.followEnabled = false;
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  setTopView() {
    this.followEnabled = false;
    const span = Math.max(this.rows, this.cols) * TILE_SIZE;
    this.camera.position.set(0, span * 1.32, 0.01);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  setEyeView() {
    this.followEnabled = false;
    // Authentic 1.7m eye-level shot looking north through the detected main intersection
    const t = this.eyeCamTarget || new THREE.Vector3(0, 0, 0);
    this.camera.position.set(t.x + 1.4, 1.7, t.z + 15.5);
    this.controls.target.set(t.x - 0.6, 2.8, t.z - 14.0);
    this.controls.update();
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      // Do NOT dispose shared prototype geometries inside cityGroup — just remove from scene graph
      if (group === this.roadblockGroup) {
        child.traverse((node) => {
          if (node.isMesh && node.material && node.material.transparent) {
            node.material.dispose();
          }
        });
      }
    }
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this._clock.getDelta());
    const elapsed = this._clock.elapsedTime;

    for (const b of this.chargerBeacons) {
      b.scale.setScalar(0.9 + 0.16 * Math.sin(elapsed * 4.0));
    }
    for (const wm of this.waterMeshes) {
      if (wm.texture) {
        wm.texture.offset.x += dt * 0.015;
        wm.texture.offset.y += dt * 0.028;
      }
    }
    for (const cb of this._tickCallbacks) {
      cb(dt, elapsed);
    }

    if (this.followEnabled && this.followTarget) {
      this.controls.target.lerp(this.followTarget, 0.12);
      const desiredCam = this.followTarget.clone().add(this._followOffset);
      this.camera.position.lerp(desiredCam, 0.08);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this._frameCount += 1;
    const now = performance.now();
    if (now - this._lastFpsTime >= 500) {
      const fps = Math.round((this._frameCount * 1000) / (now - this._lastFpsTime));
      this._frameCount = 0;
      this._lastFpsTime = now;
      this._stats = {
        fps,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      };
      window.__MAIN_STATS__ = this._stats;
    }
  }
}
