import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createPrefabMesh, packCityBlocks } from "/map_packer.js";
import {
  TILE_SIZE,
  createBarrierTexture,
  createChargerStation,
  createDepotYard,
  createHazardTexture,
  createRoadblock,
  createStreetLamp,
  createTextBadge,
  createTrafficCones,
  createZebraCrosswalk,
} from "/models/props.js";

export { TILE_SIZE };

export class CityScene3D {
  constructor(container, { onTileClick, onTrashClick } = {}) {
    this.container = container;
    this.onTileClick = onTileClick || (() => {});
    this.onTrashClick = onTrashClick || (() => {});
    this.disposed = false;
    this.rows = 12;
    this.cols = 12;

    const w = Math.max(100, container.clientWidth);
    const h = Math.max(100, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09111e);
    this.scene.fog = new THREE.Fog(0x09111e, 38, 105);

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 240);
    this.defaultCamPos = new THREE.Vector3(0, 22, 24);
    this.defaultTarget = new THREE.Vector3(0, 0, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.45;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 85;

    this._setupLights();

    this.cityGroup = new THREE.Group();
    this.roadblockGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    this.entitiesGroup = new THREE.Group();
    this.scene.add(this.cityGroup, this.roadblockGroup, this.overlayGroup, this.entitiesGroup);

    this.hazardTex = createHazardTexture();
    this.barrierTex = createBarrierTexture();
    this.walkableTiles = [];
    this.trashPickMeshes = [];
    this.chargerBeacons = [];
    this._tickCallbacks = [];

    this.previewEnabled = false;
    this.previewRot = 0;
    this.previewBarrier = createRoadblock({ barrierTex: this.barrierTex, transparent: true });
    this.previewBarrier.visible = false;
    this.scene.add(this.previewBarrier);

    this.followEnabled = false;
    this.followTarget = null;
    this._followOffset = new THREE.Vector3(10, 14, 12);

    this._raycaster = new THREE.Raycaster();
    this._pointerDownPos = new THREE.Vector2();
    this._bindEvents();

    this._clock = new THREE.Clock();
    this._animate();
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.45);
    dir.position.set(22, 38, 20);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 110;
    const d = 34;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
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
    const grid = mapData.grid;

    const totalW = this.cols * TILE_SIZE + 2.5;
    const totalD = this.rows * TILE_SIZE + 2.5;
    const baseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(totalW, 0.5, totalD),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
    );
    baseMesh.position.y = -0.35;
    baseMesh.receiveShadow = true;
    this.cityGroup.add(baseMesh);

    const tileGeo = new THREE.BoxGeometry(TILE_SIZE * 0.97, 0.16, TILE_SIZE * 0.97);
    const matRoad = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.85 });
    const matAlley = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
    const matRestricted = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.75 });
    const matDepot = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.7 });
    const matCharger = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.5 });
    const matGrass = new THREE.MeshStandardMaterial({ color: 0x1e3a2f, roughness: 0.95 });

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = grid[r][c];
        const pos = this.gridToWorld(r, c, -0.02);

        if (cell === 3) {
          const lot = new THREE.Mesh(tileGeo, matGrass);
          lot.position.copy(pos);
          lot.receiveShadow = true;
          this.cityGroup.add(lot);
          continue;
        }

        let mat = matRoad;
        if (cell === 1) mat = matAlley;
        else if (cell === 2) mat = matRestricted;
        else if (cell === 4) mat = matDepot;
        else if (cell === 5) mat = matCharger;

        const tile = new THREE.Mesh(tileGeo, mat);
        tile.position.copy(pos);
        tile.receiveShadow = true;
        tile.userData = { kind: "tile", r, c };
        this.cityGroup.add(tile);
        this.walkableTiles.push(tile);

        if (cell === 0) {
          if (
            ((r === 10 || r === 13) && (c === 11 || c === 12)) ||
            ((c === 10 || c === 13) && (r === 11 || r === 12))
          ) {
            const zebra = createZebraCrosswalk(r === 10 || r === 13);
            zebra.position.set(pos.x, 0, pos.z);
            this.cityGroup.add(zebra);
          } else {
            this._addRoadMarking(r, c, grid);
          }
        } else if (cell === 2) {
          const cones = createTrafficCones();
          cones.position.set(pos.x, 0, pos.z);
          this.cityGroup.add(cones);
        } else if (cell === 4) {
          const yard = createDepotYard();
          yard.position.set(pos.x, 0, pos.z);
          const badge = createTextBadge("DEPOT", "rgba(22,101,52,0.92)", "#dcfce7", [1.85, 0.62]);
          badge.position.set(0, 1.85, 0);
          yard.add(badge);
          this.cityGroup.add(yard);
        } else if (cell === 5) {
          const { group, beacon } = createChargerStation();
          group.position.set(pos.x, 0, pos.z);
          const badge = createTextBadge("⚡ SẠC", "rgba(14,116,144,0.92)", "#cffafe", [1.7, 0.58]);
          badge.position.set(0, 2.0, 0);
          group.add(badge);
          this.cityGroup.add(group);
          this.chargerBeacons.push(beacon);
        }
      }
    }

    // Street lamps on avenue corners (outside walkable road surface)
    for (const [lr, lc, rot] of [
      [10, 10, 0],
      [10, 13, Math.PI],
      [13, 10, 0],
      [13, 13, Math.PI],
      [10, 5, 0],
      [13, 18, Math.PI],
    ]) {
      if (lr < this.rows && lc < this.cols && grid[lr][lc] === 3) {
        const lamp = createStreetLamp();
        const lp = this.gridToWorld(lr, lc, 0);
        lamp.position.set(lp.x + (lc < this.cols / 2 ? 0.72 : -0.72), 0, lp.z + (lr < this.rows / 2 ? 0.72 : -0.72));
        lamp.rotation.y = rot;
        this.cityGroup.add(lamp);
      }
    }

    // Pack and instantiate modular multi-tile buildings & nature prefabs on cell=3 blocks
    const placements = packCityBlocks(mapData);
    for (const pl of placements) {
      const model = createPrefabMesh(pl);
      if (!model) continue;
      const worldPos = this.footprintToWorld(pl.r, pl.c, pl.spanR, pl.spanC, 0);
      model.position.set(worldPos.x, 0, worldPos.z);
      this.cityGroup.add(model);
    }

    const span = Math.max(this.rows, this.cols) * TILE_SIZE;
    this.defaultCamPos.set(span * 0.56, span * 0.7, span * 0.7);
    this.defaultTarget.set(0, 0, 0);
    this.resetCamera();
  }

  _addRoadMarking(r, c, grid) {
    const pos = this.gridToWorld(r, c, 0.065);
    const hasHoriz =
      (c > 0 && grid[r][c - 1] === 0) || (c + 1 < this.cols && grid[r][c + 1] === 0);
    const dash = new THREE.Mesh(
      new THREE.PlaneGeometry(hasHoriz ? 0.65 : 0.12, hasHoriz ? 0.12 : 0.65),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
    );
    dash.rotation.x = -Math.PI / 2;
    dash.position.copy(pos);
    this.cityGroup.add(dash);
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
      const grp = createRoadblock({ barrierTex: this.barrierTex, transparent: false });
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = (rot * Math.PI) / 180;
      this.roadblockGroup.add(grp);
    }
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
    this.camera.position.set(0, span * 1.18, 0.01);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      child.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
      });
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
  }
}
