import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const GOAL = [1, 2, 3, 4, 5, 6, 7, 8, 0];
const TILE_Y = 0.16;
const CELL_STEP = 1.04;

function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeInQuad(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x;
}

function gridToWorld(idx) {
  const r = Math.floor(idx / 3);
  const c = idx % 3;
  return new THREE.Vector3((c - 1) * CELL_STEP, TILE_Y, (r - 1) * CELL_STEP);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Puzzle8Scene3D {
  constructor(container, { onTileClick } = {}) {
    this.container = container;
    this.onTileClick = onTileClick || (() => {});
    this.disposed = false;

    const w = Math.max(100, container.clientWidth);
    const h = Math.max(100, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0f18);
    this.scene.fog = new THREE.Fog(0x0a0f18, 10, 25);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.defaultCamPos = new THREE.Vector3(0, 4.75, 4.75);
    this.defaultTarget = new THREE.Vector3(0, 0.15, 0.08);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.65;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3.4;
    this.controls.maxDistance = 11;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.update();

    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);

    this._setupLightsAndFloor();
    this._setupAmbientMotes();
    this._setupBoard();
    this._setupTiles();
    this._setupBlankBlock();
    this._setupImpactPool();

    this.currentState = [...GOAL];
    this.slideAnim = null;
    this.waveStart = -1;
    this.hoveredVal = 0;
    this.boardRecoil = 0;
    this.clock = new THREE.Clock();

    this.raycaster = new THREE.Raycaster();
    this.downPos = null;
    this._bindEvents();

    this.resizeObserver = new ResizeObserver(() => this._onResize());
    this.resizeObserver.observe(container);
    requestAnimationFrame(() => this._onResize());

    this.setState(GOAL, false);
    this._animate();
  }

  _setupLightsAndFloor() {
    this.scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.8));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(4.5, 8.5, 5.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const cyanRim = new THREE.PointLight(0x38bdf8, 6.5, 13);
    cyanRim.position.set(-4.4, 2.9, -3.6);
    this.scene.add(cyanRim);

    const purpleFill = new THREE.PointLight(0xa855f7, 5, 13);
    purpleFill.position.set(4.4, 2.3, -3.6);
    this.scene.add(purpleFill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.MeshStandardMaterial({ color: 0x090e16, roughness: 0.85, metalness: 0.15 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.26;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(20, 26, 0x1e293b, 0x131b26);
    grid.position.y = -0.255;
    this.scene.add(grid);
  }

  _setupAmbientMotes() {
    const count = 70;
    const pos = new Float32Array(count * 3);
    const rand = seededRand(77);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 8.5;
      pos[i * 3 + 1] = 0.25 + rand() * 3.0;
      pos[i * 3 + 2] = (rand() - 0.5) * 8.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.04,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.motes = new THREE.Points(geo, mat);
    this.scene.add(this.motes);
  }

  _setupBoard() {
    const baseDeck = new THREE.Mesh(
      new RoundedBoxGeometry(3.84, 0.14, 3.84, 4, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.5, metalness: 0.65 })
    );
    baseDeck.position.y = -0.19;
    baseDeck.castShadow = true;
    baseDeck.receiveShadow = true;
    this.boardGroup.add(baseDeck);

    const tray = new THREE.Mesh(
      new RoundedBoxGeometry(3.52, 0.24, 3.52, 4, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1a2332, roughness: 0.38, metalness: 0.6 })
    );
    tray.position.y = -0.06;
    tray.castShadow = true;
    tray.receiveShadow = true;
    this.boardGroup.add(tray);

    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.7,
    });
    const trim = new THREE.Mesh(new RoundedBoxGeometry(3.6, 0.045, 3.6, 3, 0.03), this.trimMat);
    trim.position.y = -0.13;
    this.boardGroup.add(trim);

    const padGeo = new RoundedBoxGeometry(0.94, 0.05, 0.94, 2, 0.05);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x0c111b,
      roughness: 0.72,
      metalness: 0.3,
    });
    for (let i = 0; i < 9; i++) {
      const p = gridToWorld(i);
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(p.x, 0.042, p.z);
      pad.receiveShadow = true;
      this.boardGroup.add(pad);
    }
  }

  _makeTileTexture(val, isCorrect, isMoving = false) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");

    const bgTop = isMoving ? "#0e7490" : isCorrect ? "#13523d" : "#273345";
    const bgBot = isMoving ? "#084c61" : isCorrect ? "#0c3527" : "#1a2230";
    const edge = isMoving ? "#38bdf8" : isCorrect ? "#34d399" : "#4f627e";

    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = edge;
    ctx.lineWidth = 18;
    ctx.strokeRect(14, 14, 484, 484);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, 440, 440);

    ctx.font = "bold 244px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillText(String(val), 258, 272);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(String(val), 256, 264);

    if (isCorrect && !isMoving) {
      ctx.beginPath();
      ctx.arc(430, 82, 22, 0, Math.PI * 2);
      ctx.fillStyle = "#34d399";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(430, 82, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      ctx.fillStyle = "#34d399";
      ctx.fillRect(176, 442, 160, 12);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _setupTiles() {
    this.tileMeshes = new Map();
    this.textureCache = new Map();
    const tileGeo = new RoundedBoxGeometry(0.92, 0.25, 0.92, 4, 0.08);

    for (let val = 1; val <= 8; val++) {
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.32,
        metalness: 0.55,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: this._getTileTex(val, false, false),
        roughness: 0.28,
        metalness: 0.25,
      });
      const mats = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
      const mesh = new THREE.Mesh(tileGeo, mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { val, slotIdx: val - 1, sideMat, topMat };
      this.boardGroup.add(mesh);
      this.tileMeshes.set(val, mesh);
    }
  }

  _setupBlankBlock() {
    const blankGeo = new RoundedBoxGeometry(0.84, 0.2, 0.84, 3, 0.07);
    const blankMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.26,
      roughness: 0.15,
      metalness: 0.2,
    });
    this.blankMesh = new THREE.Mesh(blankGeo, blankMat);

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.82, 0.19, 0.82));
    const wire = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
    );
    this.blankMesh.add(wire);

    this.blankCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85 })
    );
    this.blankMesh.add(this.blankCore);

    this.boardGroup.add(this.blankMesh);
  }

  _setupImpactPool() {
    this.fxGroup = new THREE.Group();
    this.boardGroup.add(this.fxGroup);
    this.impacts = [];
    this.sparks = [];
    this.sparkGeo = new THREE.OctahedronGeometry(0.048, 0);
  }

  _spawnSlamImpact(pos, accentHex) {
    this.boardRecoil = 1.0;

    const ringMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.32, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.085, pos.z);
    this.fxGroup.add(ring);
    this.impacts.push({ mesh: ring, mat: ringMat, life: 1.0 });

    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.4 + Math.random() * 1.4;
      mesh.position.set(pos.x, 0.14, pos.z);
      this.fxGroup.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 1.6 + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        life: 1.0,
      });
    }
  }

  _getTileTex(val, isCorrect, isMoving) {
    const key = `${val}-${isCorrect ? 1 : 0}-${isMoving ? 1 : 0}`;
    if (!this.textureCache.has(key)) {
      this.textureCache.set(key, this._makeTileTexture(val, isCorrect, isMoving));
    }
    return this.textureCache.get(key);
  }

  _applyTileAppearance(val, slotIdx, isMoving = false) {
    const mesh = this.tileMeshes.get(val);
    if (!mesh) return;
    const isCorrect = GOAL[slotIdx] === val;
    const { sideMat, topMat } = mesh.userData;
    topMat.map = this._getTileTex(val, isCorrect, isMoving);
    topMat.needsUpdate = true;

    if (isMoving) {
      sideMat.color.setHex(0x0e7490);
      sideMat.emissive.setHex(0x38bdf8);
      sideMat.emissiveIntensity = 0.45;
    } else if (isCorrect) {
      sideMat.color.setHex(0x104432);
      sideMat.emissive.setHex(0x34d399);
      sideMat.emissiveIntensity = 0.18;
    } else {
      sideMat.color.setHex(0x1e293b);
      sideMat.emissive.setHex(0x000000);
      sideMat.emissiveIntensity = 0;
    }
  }

  _updateBoardSolvedGlow(stateArr) {
    const isSolved = stateArr.every((v, i) => v === GOAL[i]);
    if (isSolved) {
      this.trimMat.color.setHex(0x34d399);
      this.trimMat.emissive.setHex(0x34d399);
      this.trimMat.emissiveIntensity = 0.9;
    } else {
      this.trimMat.color.setHex(0x38bdf8);
      this.trimMat.emissive.setHex(0x0ea5e9);
      this.trimMat.emissiveIntensity = 0.55;
    }
  }

  _resetAllTransforms() {
    for (const m of this.tileMeshes.values()) {
      m.rotation.set(0, 0, 0);
      m.scale.set(1, 1, 1);
    }
    this.blankMesh.rotation.set(0, 0, 0);
    this.blankMesh.scale.set(1, 1, 1);
  }

  setState(stateArr, animate = false, durationSec = 0.36) {
    const prev = this.currentState;
    this.currentState = [...stateArr];
    this._updateBoardSolvedGlow(stateArr);
    this._resetAllTransforms();

    if (animate && prev) {
      const zPrev = prev.indexOf(0);
      const zNext = stateArr.indexOf(0);
      const movedVal = prev[zNext];
      if (zPrev !== -1 && zNext !== -1 && movedVal > 0) {
        for (let i = 0; i < 9; i++) {
          const v = stateArr[i];
          if (v === 0 || v === movedVal) continue;
          const m = this.tileMeshes.get(v);
          m.position.copy(gridToWorld(i));
          m.userData.slotIdx = i;
          this._applyTileAppearance(v, i, false);
        }

        const mMoved = this.tileMeshes.get(movedVal);
        mMoved.userData.slotIdx = zPrev;
        this._applyTileAppearance(movedVal, zPrev, true);

        const tileFrom = gridToWorld(zNext);
        const tileTo = gridToWorld(zPrev);
        const blankFrom = gridToWorld(zPrev);
        const blankTo = gridToWorld(zNext);

        const dx = tileTo.x - tileFrom.x;
        const dz = tileTo.z - tileFrom.z;
        const len = Math.hypot(dx, dz) || 1;
        const perpX = -dz / len;
        const perpZ = dx / len;

        this.slideAnim = {
          val: movedVal,
          tileFrom,
          tileTo,
          blankFrom,
          blankTo,
          dx,
          dz,
          perpX,
          perpZ,
          toIdx: zPrev,
          impacted: false,
          t: 0,
          duration: Math.max(0.14, durationSec),
        };
        return;
      }
    }

    this.slideAnim = null;
    for (let i = 0; i < 9; i++) {
      const v = stateArr[i];
      const pos = gridToWorld(i);
      if (v === 0) {
        this.blankMesh.position.copy(pos);
      } else {
        const m = this.tileMeshes.get(v);
        m.position.copy(pos);
        m.userData.slotIdx = i;
        this._applyTileAppearance(v, i, false);
      }
    }
  }

  playVictoryWave() {
    this.waveStart = this.clock.getElapsedTime();
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  _isAdjacentToBlank(slotIdx) {
    const z = this.currentState.indexOf(0);
    if (z === -1) return false;
    const r = Math.floor(slotIdx / 3);
    const c = slotIdx % 3;
    const zr = Math.floor(z / 3);
    const zc = z % 3;
    return Math.abs(zr - r) + Math.abs(zc - c) === 1;
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    this._onPointerDown = (e) => {
      if (e.button === 0) this.downPos = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMove = (e) => {
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects([...this.tileMeshes.values()], false);
      let nextHover = 0;
      if (hits.length > 0) {
        const { val, slotIdx } = hits[0].object.userData;
        if (this._isAdjacentToBlank(slotIdx)) {
          nextHover = val;
        }
      }
      if (nextHover !== this.hoveredVal) {
        this.hoveredVal = nextHover;
        dom.style.cursor = nextHover > 0 ? "pointer" : "grab";
      }
    };
    this._onPointerUp = (e) => {
      if (e.button !== 0 || !this.downPos) return;
      const dx = e.clientX - this.downPos.x;
      const dy = e.clientY - this.downPos.y;
      this.downPos = null;
      if (Math.hypot(dx, dy) >= 6) return;

      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects([...this.tileMeshes.values()], false);
      if (hits.length > 0) {
        const slotIdx = hits[0].object.userData.slotIdx;
        this.onTileClick(Math.floor(slotIdx / 3), slotIdx % 3);
      }
    };
    dom.addEventListener("pointerdown", this._onPointerDown);
    dom.addEventListener("pointermove", this._onPointerMove);
    dom.addEventListener("pointerup", this._onPointerUp);
  }

  _onResize() {
    if (this.disposed) return;
    const w = Math.max(100, this.container.clientWidth);
    const h = Math.max(100, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.1, this.clock.getDelta());
    const elapsed = this.clock.getElapsedTime();

    if (this.motes) {
      this.motes.rotation.y = elapsed * 0.03;
    }
    if (this.blankCore) {
      this.blankCore.rotation.y = elapsed * 2.2;
      this.blankCore.rotation.x = elapsed * 1.4;
    }

    // Update impact shockwaves & sparks
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt * 3.0;
      if (imp.life <= 0) {
        this.fxGroup.remove(imp.mesh);
        imp.mesh.geometry.dispose();
        imp.mat.dispose();
        this.impacts.splice(i, 1);
      } else {
        const sc = 1 + (1 - imp.life) * 2.6;
        imp.mesh.scale.setScalar(sc);
        imp.mat.opacity = imp.life * 0.9;
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt * 2.5;
      if (sp.life <= 0) {
        this.fxGroup.remove(sp.mesh);
        sp.mat.dispose();
        this.sparks.splice(i, 1);
      } else {
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.vy -= 5.8 * dt;
        sp.mat.opacity = sp.life;
      }
    }

    // Spring board recoil dip
    if (this.boardRecoil > 0) {
      this.boardRecoil = Math.max(0, this.boardRecoil - dt * 5.5);
      this.boardGroup.position.y = -Math.sin(this.boardRecoil * Math.PI) * 0.065;
    } else {
      this.boardGroup.position.y = 0;
    }

    if (this.slideAnim) {
      const a = this.slideAnim;
      a.t += dt / a.duration;
      const t = Math.min(1, a.t);
      const m = this.tileMeshes.get(a.val);
      const b = this.blankMesh;

      if (t < 0.35) {
        // Phase 1: Both blocks launch sharply out of the 3x3 tray on opposite perpendicular arcs
        const u = easeOutCubic(t / 0.35);
        const spread = 0.44 * u;
        m.position.set(
          a.tileFrom.x + a.perpX * spread + a.dx * 0.14 * u,
          TILE_Y + 1.25 * u,
          a.tileFrom.z + a.perpZ * spread + a.dz * 0.14 * u
        );
        m.rotation.set(a.dz * 0.42 * u, 0.35 * u, -a.dx * 0.42 * u);

        b.position.set(
          a.blankFrom.x - a.perpX * spread - a.dx * 0.14 * u,
          TILE_Y + 0.92 * u,
          a.blankFrom.z - a.perpZ * spread - a.dz * 0.14 * u
        );
        b.rotation.set(-a.dz * 0.45 * u, -0.55 * u, a.dx * 0.45 * u);
      } else if (t < 0.78) {
        // Phase 2: Cross past each other in mid-air and slam down onto target slots
        const v = (t - 0.35) / 0.43;
        const cross = easeOutCubic(v);
        const dive = easeInQuad(v);
        const spread = 0.44 * Math.cos(v * Math.PI * 0.5);

        m.position.set(
          THREE.MathUtils.lerp(a.tileFrom.x + a.dx * 0.14, a.tileTo.x, cross) + a.perpX * spread,
          TILE_Y + 1.25 * (1 - dive),
          THREE.MathUtils.lerp(a.tileFrom.z + a.dz * 0.14, a.tileTo.z, cross) + a.perpZ * spread
        );
        m.rotation.set(
          a.dz * 0.42 * (1 - v),
          0.35 * (1 - v),
          -a.dx * 0.42 * (1 - v)
        );

        b.position.set(
          THREE.MathUtils.lerp(a.blankFrom.x - a.dx * 0.14, a.blankTo.x, cross) - a.perpX * spread,
          TILE_Y + 0.92 * (1 - dive),
          THREE.MathUtils.lerp(a.blankFrom.z - a.dz * 0.14, a.blankTo.z, cross) - a.perpZ * spread
        );
        b.rotation.set(
          -a.dz * 0.45 * (1 - v),
          -0.55 * (1 - v),
          a.dx * 0.45 * (1 - v)
        );
      } else {
        // Phase 3: Slam impact into target slot with shockwave + squash/stretch
        if (!a.impacted) {
          a.impacted = true;
          const isCorrect = GOAL[a.toIdx] === a.val;
          this._spawnSlamImpact(a.tileTo, isCorrect ? 0x34d399 : 0x38bdf8);
          this._applyTileAppearance(a.val, a.toIdx, false);
        }
        const w = (t - 0.78) / 0.22;
        const squash = Math.sin(w * Math.PI) * (1 - w * 0.3);
        m.position.copy(a.tileTo);
        m.rotation.set(0, 0, 0);
        m.scale.set(1 + 0.11 * squash, 1 - 0.22 * squash, 1 + 0.11 * squash);

        b.position.copy(a.blankTo);
        b.rotation.set(0, 0, 0);
        b.scale.set(1 + 0.08 * squash, 1 - 0.16 * squash, 1 + 0.08 * squash);
      }

      if (a.t >= 1) {
        m.position.copy(a.tileTo);
        b.position.copy(a.blankTo);
        this._resetAllTransforms();
        this._applyTileAppearance(a.val, a.toIdx, false);
        this.slideAnim = null;
      }
    } else if (this.waveStart >= 0) {
      const wt = elapsed - this.waveStart;
      if (wt > 1.35) {
        this.waveStart = -1;
        for (const m of this.tileMeshes.values()) m.position.y = TILE_Y;
      } else {
        for (const [val, m] of this.tileMeshes.entries()) {
          const local = Math.max(0, Math.min(1, (wt - val * 0.06) / 0.5));
          m.position.y = TILE_Y + Math.sin(local * Math.PI) * 0.28;
        }
      }
    } else {
      for (const [val, m] of this.tileMeshes.entries()) {
        const targetY = val === this.hoveredVal ? TILE_Y + 0.05 : TILE_Y;
        m.position.y += (targetY - m.position.y) * Math.min(1, dt * 14);
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener("pointerdown", this._onPointerDown);
    dom.removeEventListener("pointermove", this._onPointerMove);
    dom.removeEventListener("pointerup", this._onPointerUp);
    this.controls.dispose();
    if (this.envRT) this.envRT.dispose();
    if (this.motes) {
      this.motes.geometry.dispose();
      this.motes.material.dispose();
    }
    for (const tex of this.textureCache.values()) tex.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
