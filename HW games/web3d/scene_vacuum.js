import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// Main Wing (Wing 1 - Room A): x in [-2.05, +2.05], z in [-2.65, +2.55]
// Gift Wing (Wing 2 - Room B): x in [+2.05, +4.45], z in [-2.55, +0.25]
const FLOOR_Y = 0.08;
const ROBOT_OFFSET_Y = 0.36;

const W1_HALF_X = 2.05;
const W1_Z_MIN = -2.65;
const W1_Z_MAX = 2.55;
const W1_Z_CENTER = (W1_Z_MIN + W1_Z_MAX) * 0.5; // -0.05
const W1_D = W1_Z_MAX - W1_Z_MIN; // 5.20
const EAVE1_Y = 2.05;
const PEAK1_Y = 6.15; // Taller, sharper A-frame roof apex (~53 deg)
const SLOPE1 = (PEAK1_Y - EAVE1_Y) / W1_HALF_X;
const ANGLE1 = Math.atan(SLOPE1);

const W2_X_MIN = 2.05;
const W2_X_MAX = 4.45;
const W2_Z_MIN = -2.55;
const W2_Z_MAX = 0.25;
const W2_Z_CENTER = (W2_Z_MIN + W2_Z_MAX) * 0.5; // -1.15
const W2_HALF_Z = (W2_Z_MAX - W2_Z_MIN) * 0.5; // 1.40
const EAVE2_Y = 2.05;
const PEAK2_Y = 3.55;
const SLOPE2 = (PEAK2_Y - EAVE2_Y) / W2_HALF_Z;
const ANGLE2 = Math.atan(SLOPE2);

const ROOF_T = 0.14;

const ROBOT_HOME = [
  new THREE.Vector3(0.15, FLOOR_Y + ROBOT_OFFSET_Y, 0.35),
  new THREE.Vector3(3.2, FLOOR_Y + ROBOT_OFFSET_Y, -0.95),
];

const MOVE_CURVE = new THREE.CatmullRomCurve3([
  ROBOT_HOME[0].clone(),
  new THREE.Vector3(1.15, FLOOR_Y + ROBOT_OFFSET_Y, -0.68),
  new THREE.Vector3(2.1, FLOOR_Y + ROBOT_OFFSET_Y, -1.05),
  ROBOT_HOME[1].clone(),
]);

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class VacuumScene3D {
  constructor(container, { onRoomClick } = {}) {
    this.container = container;
    this.onRoomClick = onRoomClick || (() => {});
    this.disposed = false;

    const w = Math.max(100, container.clientWidth);
    const h = Math.max(100, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1712);
    this.scene.fog = new THREE.Fog(0x0d1712, 18, 46);

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    // Hero 3/4 Gravity Falls angle showing taller roof apex & surrounding dirt paths
    this.defaultCamPos = new THREE.Vector3(9.6, 5.8, 11.2);
    this.defaultTarget = new THREE.Vector3(0.85, 2.35, 0.25);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    envScene.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 22;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.update();

    this.clock = new THREE.Clock();
    this.state = [0, 1, 1];
    this.stepAnim = null;
    this.sparkles = [];
    this.shockwaves = [];
    this.butterflies = [];
    this.textures = [];
    this.hoveredRoom = -1;
    this.billCipher = null;

    this._setupLightsAndGround();
    this._setupLShapedHouse();
    this._setupGiftWing();
    this._setupInteriorFurniture();
    this._setupFrontShell();
    this._setupForestAndProps();
    this._setupButterflies();
    this._setupDust();
    this._setupRobot();
    this._setupSparklePool();

    this.raycaster = new THREE.Raycaster();
    this.downPos = null;
    this._bindEvents();

    this.resizeObserver = new ResizeObserver(() => this._onResize());
    this.resizeObserver.observe(container);

    this.setState(this.state);
    this._animate();
  }

  _makeCanvasTex(w, h, drawFn, repeat = [1, 1]) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    this.textures.push(tex);
    return tex;
  }

  _drawLogPlanks(ctx) {
    ctx.fillStyle = "#d9c89e";
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 44) {
      ctx.fillStyle = (y / 44) % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(68,46,24,0.06)";
      ctx.fillRect(0, y, 512, 44);
      ctx.strokeStyle = "rgba(92, 68, 38, 0.42)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  }

  _makeStatusPlaqueTexture(roomLetter, roomName, isDirty) {
    // Clean 2-line layout so text NEVER overlaps
    return this._makeCanvasTex(512, 144, (ctx) => {
      const accent = isDirty ? "#fbbf24" : "#34d399";
      const bg = isDirty ? "#261b0b" : "#0a271c";
      const pillBg = isDirty ? "#452908" : "#064e3b";
      const statusText = isDirty ? "CẦN HÚT BỤI" : "ĐÃ SẠCH";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 144);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7;
      ctx.strokeRect(4, 4, 504, 136);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 31px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`PHÒNG ${roomLetter} • ${roomName}`, 256, 44);

      ctx.fillStyle = pillBg;
      ctx.fillRect(96, 76, 320, 48);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(96, 76, 320, 48);

      ctx.fillStyle = accent;
      ctx.font = "bold 28px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(statusText, 256, 101);
    });
  }

  _makeLatticeWindowTexture() {
    return this._makeCanvasTex(256, 256, (ctx) => {
      const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 175);
      grad.addColorStop(0, "#fef3c7");
      grad.addColorStop(0.55, "#f59e0b");
      grad.addColorStop(1, "#78350f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(132, 0);
      ctx.lineTo(0, 132);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#1c1917";
      ctx.lineWidth = 12;
      for (let off = -256; off <= 256; off += 85) {
        ctx.beginPath();
        ctx.moveTo(off, 0);
        ctx.lineTo(off + 256, 256);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(off + 256, 0);
        ctx.lineTo(off, 256);
        ctx.stroke();
      }
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, 242, 242);
      ctx.beginPath();
      ctx.moveTo(128, 0);
      ctx.lineTo(128, 256);
      ctx.stroke();
    });
  }

  _buildThroughWallWindow(w, h, wallThick = 0.16) {
    const wg = new THREE.Group();
    if (!this._windowTex) {
      this._windowTex = this._makeLatticeWindowTexture();
    }
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({
      map: this._windowTex,
      emissiveMap: this._windowTex,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.1,
    });

    const t = 0.065;
    const frameDepth = wallThick + 0.08;
    const topF = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2, t, frameDepth), frameMat);
    topF.position.y = h * 0.5 + t * 0.5;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + t * 2.5, t * 1.1, wallThick + 0.14), this.darkWoodMat);
    sill.position.y = -h * 0.5 - t * 0.5;
    const leftF = new THREE.Mesh(new THREE.BoxGeometry(t, h, frameDepth), frameMat);
    leftF.position.x = -w * 0.5 - t * 0.5;
    const rightF = new THREE.Mesh(new THREE.BoxGeometry(t, h, frameDepth), frameMat);
    rightF.position.x = w * 0.5 + t * 0.5;
    wg.add(topF, sill, leftF, rightF);

    // Core spans past both faces so lattice window is visible from exterior AND interior
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallThick + 0.03), glassMat);
    wg.add(pane);
    return wg;
  }

  _setupLightsAndGround() {
    this.scene.add(new THREE.HemisphereLight(0xfef3c7, 0x1b2e22, 0.9));

    const sun = new THREE.DirectionalLight(0xfff5db, 1.9);
    sun.position.set(10, 15, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 42;
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 9;
    sun.shadow.camera.bottom = -9;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fill.position.set(-8, 6, -7);
    this.scene.add(fill);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x0b130e, roughness: 0.94, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.22;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(38, 38, 0x1f3527, 0x111f16);
    grid.position.y = -0.215;
    this.scene.add(grid);
  }

  _setupLShapedHouse() {
    this.chambers = [];
    this.clickTargets = [];

    const plankTex = this._makeCanvasTex(512, 512, (ctx) => this._drawLogPlanks(ctx));
    const gableTex = this._makeCanvasTex(512, 512, (ctx) => this._drawLogPlanks(ctx), [0.3, 0.3]);
    const shingleTex = this._makeCanvasTex(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = "#6d3b25";
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 42) {
          ctx.fillStyle = (y / 42) % 2 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.1)";
          ctx.fillRect(0, y, 512, 42);
          ctx.strokeStyle = "rgba(35, 16, 10, 0.6)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
          const off = ((y / 42) % 2) * 32;
          for (let x = off; x < 512; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + 42);
            ctx.stroke();
          }
        }
      },
      [2, 2]
    );

    const floorATex = this._makeCanvasTex(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = "#b58555";
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 64) {
          ctx.fillStyle = (y / 64) % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
          ctx.fillRect(0, y, 512, 64);
          ctx.strokeStyle = "rgba(75, 45, 22, 0.35)";
          ctx.lineWidth = 2;
          ctx.strokeRect(0, y, 512, 64);
        }
      },
      [3, 3]
    );

    const floorBTex = this._makeCanvasTex(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = "#cbb084";
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = "rgba(92, 64, 34, 0.3)";
        ctx.lineWidth = 3;
        for (let x = 0; x <= 512; x += 85) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 512);
          ctx.stroke();
        }
      },
      [2, 2]
    );

    this.cabinWallMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.74, metalness: 0.04 });
    this.gableWallMat = new THREE.MeshStandardMaterial({ map: gableTex, roughness: 0.74, metalness: 0.04 });
    this.darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.68, metalness: 0.05 });
    this.shingleMat = new THREE.MeshStandardMaterial({ map: shingleTex, roughness: 0.74, metalness: 0.05 });

    // Rich procedural forest grass + winding dirt paths on the clearing pad (18.4 x 13.6)
    const lawnTex = this._makeCanvasTex(1024, 1024, (ctx) => {
      const rand = seededRand(19);
      ctx.fillStyle = "#3f6a2e";
      ctx.fillRect(0, 0, 1024, 1024);

      // Subtle mottled grass variation
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(77, 124, 15, 0.24)" : "rgba(22, 66, 26, 0.22)";
        ctx.beginPath();
        ctx.arc(rand() * 1024, rand() * 1024, 12 + rand() * 38, 0, Math.PI * 2);
        ctx.fill();
      }

      // Helper mapping world (x, z) onto pad canvas (center 0.9, 0.55; size 18.4 x 13.6)
      const px = (wx) => ((wx - 0.9 + 9.2) / 18.4) * 1024;
      const pz = (wz) => ((wz - 0.55 + 6.8) / 13.6) * 1024;

      // Soft moss-dirt shoulder + main packed dirt trails
      const drawPath = (pts, outerW, innerW) => {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#5c4d32";
        ctx.lineWidth = outerW;
        ctx.beginPath();
        ctx.moveTo(px(pts[0][0]), pz(pts[0][1]));
        for (let i = 1; i < pts.length; i++) ctx.lineTo(px(pts[i][0]), pz(pts[i][1]));
        ctx.stroke();

        ctx.strokeStyle = "#8a6d46";
        ctx.lineWidth = innerW;
        ctx.beginPath();
        ctx.moveTo(px(pts[0][0]), pz(pts[0][1]));
        for (let i = 1; i < pts.length; i++) ctx.lineTo(px(pts[i][0]), pz(pts[i][1]));
        ctx.stroke();
      };

      // Trail 1: Front clearing -> Wing 1 front porch steps & Look Signpost
      drawPath([[0.0, 7.0], [-0.4, 5.4], [0.0, 4.1]], 86, 58);
      // Trail 2: Branch right across courtyard -> GIFTS porch steps & Golf Cart
      drawPath([[-0.1, 4.9], [2.4, 4.5], [4.6, 2.7], [5.8, 0.4], [5.6, -1.15]], 78, 52);
      // Trail 3: Path to left Totem Pole
      drawPath([[-0.4, 5.4], [-2.5, 4.6], [-3.7, 3.7]], 52, 34);

      // Gravel & pebble speckles along dirt paths
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(214, 194, 152, 0.35)" : "rgba(69, 48, 28, 0.35)";
        ctx.beginPath();
        ctx.arc(140 + rand() * 720, 280 + rand() * 680, 2 + rand() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const lawn = new THREE.Mesh(
      new RoundedBoxGeometry(18.4, 0.16, 13.6, 3, 0.1),
      new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.92, metalness: 0.03 })
    );
    lawn.position.set(0.9, -0.14, 0.55);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    this.stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.88 });
    const base1 = new THREE.Mesh(new RoundedBoxGeometry(W1_HALF_X * 2 + 0.36, 0.22, W1_D + 0.36, 2, 0.03), this.stoneMat);
    base1.position.set(0, -0.02, W1_Z_CENTER);
    base1.receiveShadow = true;
    this.scene.add(base1);

    const base2 = new THREE.Mesh(
      new RoundedBoxGeometry(W2_X_MAX - W2_X_MIN + 0.3, 0.22, W2_HALF_Z * 2 + 0.36, 2, 0.03),
      this.stoneMat
    );
    base2.position.set((W2_X_MIN + W2_X_MAX) * 0.5, -0.02, W2_Z_CENTER);
    base2.receiveShadow = true;
    this.scene.add(base2);

    // === ROOM A (WING 1 FLOOR) & ROOM B (WING 2 FLOOR) ===
    const rooms = [
      {
        idx: 0,
        w: W1_HALF_X * 2 - 0.16,
        d: W1_D - 0.16,
        cx: 0,
        cz: W1_Z_CENTER,
        stripX: W1_HALF_X - 0.12,
        stripZ: 1.4,
        stripRotY: Math.PI / 2,
        stripLen: 2.1,
        tex: floorATex,
        letter: "A",
        name: "SẢNH CHÍNH",
        plaquePos: [1.35, 0.44, 3.45],
      },
      {
        idx: 1,
        w: W2_X_MAX - W2_X_MIN - 0.08,
        d: W2_HALF_Z * 2 - 0.16,
        cx: (W2_X_MIN + W2_X_MAX) * 0.5,
        cz: W2_Z_CENTER,
        stripX: (W2_X_MIN + W2_X_MAX) * 0.5,
        stripZ: W2_Z_MAX - 0.12,
        stripRotY: 0,
        stripLen: 2.1,
        tex: floorBTex,
        letter: "B",
        name: "CHÁI GIFTS",
        plaquePos: [3.45, 0.44, 1.55],
      },
    ];

    for (const rm of rooms) {
      const floorMat = new THREE.MeshStandardMaterial({ map: rm.tex, roughness: 0.5, metalness: 0.08 });
      const floor = new THREE.Mesh(new RoundedBoxGeometry(rm.w, 0.12, rm.d, 2, 0.02), floorMat);
      floor.position.set(rm.cx, FLOOR_Y - 0.02, rm.cz);
      floor.receiveShadow = true;
      this.scene.add(floor);

      const trimMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.6,
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(rm.stripLen, 0.036, 0.075), trimMat);
      strip.position.set(rm.stripX, FLOOR_Y + 0.05, rm.stripZ);
      strip.rotation.y = rm.stripRotY;
      this.scene.add(strip);

      const hit = new THREE.Mesh(new THREE.BoxGeometry(rm.w, 1.85, rm.d), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(rm.cx, FLOOR_Y + 0.92, rm.cz);
      hit.userData = { roomIdx: rm.idx };
      this.scene.add(hit);
      this.clickTargets.push(hit);

      // Grounded angled status plaque in the yard facing 3/4 camera
      const texDirty = this._makeStatusPlaqueTexture(rm.letter, rm.name, true);
      const texClean = this._makeStatusPlaqueTexture(rm.letter, rm.name, false);
      const signMat = new THREE.MeshStandardMaterial({ map: texDirty, roughness: 0.42 });

      const sg = new THREE.Group();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.44), signMat);
      face.position.z = 0.032;
      sg.add(face);
      const back = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.51, 0.055, 2, 0.015), this.darkWoodMat);
      sg.add(back);
      for (const sx of [-0.52, 0.52]) {
        const stake = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.56, 0.065), this.darkWoodMat);
        stake.position.set(sx, -0.32, -0.02);
        stake.castShadow = true;
        sg.add(stake);
      }
      sg.position.set(rm.plaquePos[0], rm.plaquePos[1], rm.plaquePos[2]);
      sg.rotation.set(-0.22, 0.68, 0, "YXZ");
      this.scene.add(sg);

      this.chambers.push({ floorMat, trimMat, signMat, texDirty, texClean });
    }

    // === WING 1 PERMANENT WALLS (LEFT, BACK, FRONT GABLE, ARCHWAY PARTITIONS) ===
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, EAVE1_Y, W1_D), this.cabinWallMat);
    leftWall.position.set(-W1_HALF_X, EAVE1_Y * 0.5, W1_Z_CENTER);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W1_HALF_X * 2, EAVE1_Y, 0.16), this.cabinWallMat);
    backWall.position.set(0, EAVE1_Y * 0.5, W1_Z_MIN);
    backWall.castShadow = true;
    this.scene.add(backWall);

    // Front Porch Gable Wall (+Z = 2.55 — left side of hero view matching Ref Image!)
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W1_HALF_X * 2, EAVE1_Y, 0.16), this.cabinWallMat);
    frontWall.position.set(0, EAVE1_Y * 0.5, W1_Z_MAX);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    this.scene.add(frontWall);

    // Interior partition stubs flanking the wide Room A <-> Room B archway at x = +2.05
    const stubBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, EAVE1_Y, 0.72), this.cabinWallMat);
    stubBack.position.set(W1_HALF_X, EAVE1_Y * 0.5, W1_Z_MIN + 0.36);
    this.scene.add(stubBack);
    const stubFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, EAVE1_Y, 0.6), this.cabinWallMat);
    stubFront.position.set(W1_HALF_X, EAVE1_Y * 0.5, W2_Z_MAX - 0.3);
    this.scene.add(stubFront);

    // Wing 1 Front & Back Gable Triangles (ExtrudeGeometry flush at z = W1_Z_MAX and z = W1_Z_MIN)
    const gable1Shape = new THREE.Shape();
    gable1Shape.moveTo(-W1_HALF_X, 0);
    gable1Shape.lineTo(W1_HALF_X, 0);
    gable1Shape.lineTo(0, PEAK1_Y - EAVE1_Y);
    gable1Shape.closePath();
    const gable1Geo = new THREE.ExtrudeGeometry(gable1Shape, { depth: 0.16, bevelEnabled: false });

    for (const gz of [W1_Z_MIN - 0.08, W1_Z_MAX - 0.08]) {
      const g1 = new THREE.Mesh(gable1Geo, this.gableWallMat);
      g1.position.set(0, EAVE1_Y, gz);
      g1.castShadow = true;
      g1.receiveShadow = true;
      this.scene.add(g1);
    }

    // === WING 1 FRONT GABLE PORCH FACADE (EXACT MATCH TO REF IMAGE!) ===
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xd6c79c, roughness: 0.85 });
    const porchDeck = new THREE.Mesh(new RoundedBoxGeometry(W1_HALF_X * 2 + 0.25, 0.24, 1.06, 2, 0.02), deckMat);
    porchDeck.position.set(0, 0.06, W1_Z_MAX + 0.53);
    porchDeck.castShadow = true;
    porchDeck.receiveShadow = true;
    this.scene.add(porchDeck);

    for (let s = 0; s < 3; s++) {
      const pStep = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.09, 0.24), deckMat);
      pStep.position.set(0, 0.14 - s * 0.07, W1_Z_MAX + 1.14 + s * 0.2);
      pStep.castShadow = true;
      pStep.receiveShadow = true;
      this.scene.add(pStep);
    }

    // Double red wooden entrance doors + dark frame
    const pDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.66, 0.12), this.darkWoodMat);
    pDoorFrame.position.set(0, 0.96, W1_Z_MAX + 0.06);
    this.scene.add(pDoorFrame);

    const redDoorMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.62 });
    const pDoors = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.54, 0.14), redDoorMat);
    pDoors.position.set(0, 0.92, W1_Z_MAX + 0.08);
    this.scene.add(pDoors);

    const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.54, 0.16), this.darkWoodMat);
    doorSeam.position.set(0, 0.92, W1_Z_MAX + 0.08);
    this.scene.add(doorSeam);

    for (const kx of [-0.14, 0.14]) {
      const knob = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 })
      );
      knob.position.set(kx, 0.88, W1_Z_MAX + 0.17);
      this.scene.add(knob);
    }

    // Porch lintel sign reading "MYSTERY SHACK" + chunky red downward arrow above it
    const porchSignTex = this._makeCanvasTex(512, 128, (ctx) => {
      ctx.fillStyle = "#efe2c8";
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 504, 120);
      ctx.fillStyle = "#29180d";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "900 44px Georgia, serif";
      ctx.fillText("MYSTERY", 256, 42);
      ctx.fillText("SHACK", 256, 88);
    });
    const porchSign = new THREE.Mesh(
      new RoundedBoxGeometry(1.52, 0.42, 0.14, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: porchSignTex, roughness: 0.65 })
    );
    porchSign.position.set(0, 1.96, W1_Z_MAX + 0.12);
    this.scene.add(porchSign);

    const arrowRedMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 });
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.1), arrowRedMat);
    arrowShaft.position.set(0, 2.54, W1_Z_MAX + 0.12);
    const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.26, 4), arrowRedMat);
    arrowTip.rotation.z = Math.PI;
    arrowTip.rotation.y = Math.PI / 4;
    arrowTip.position.set(0, 2.34, W1_Z_MAX + 0.12);
    this.scene.add(arrowShaft, arrowTip);

    // Triangular glowing yellow attic window on Front Gable
    const triWin = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.44, 3),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 0.85 })
    );
    triWin.rotation.y = Math.PI;
    triWin.scale.set(1, 1, 0.25);
    triWin.position.set(0, 4.18, W1_Z_MAX + 0.08);
    this.scene.add(triWin);

    // Porch ticket podium (left) + "$20" Admission Sign (right) + Megaphone at ridge peak
    const podium = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.72, 0.38, 2, 0.02), this.darkWoodMat);
    podium.position.set(-1.35, 0.54, W1_Z_MAX + 0.55);
    podium.castShadow = true;
    this.scene.add(podium);

    const feeTex = this._makeCanvasTex(160, 112, (ctx) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, 160, 112);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 152, 104);
      ctx.fillStyle = "#1e293b";
      ctx.font = "900 62px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$20", 80, 58);
    });
    const feePost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 0.06), this.darkWoodMat);
    feePost.position.set(1.25, 0.48, W1_Z_MAX + 0.62);
    const feeBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.28, 0.05),
      new THREE.MeshStandardMaterial({ map: feeTex, roughness: 0.7 })
    );
    feeBoard.position.set(1.25, 0.74, W1_Z_MAX + 0.64);
    this.scene.add(feePost, feeBoard);

    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
    );
    horn.rotation.x = Math.PI / 2 - 0.15;
    horn.position.set(-0.14, PEAK1_Y + 0.12, W1_Z_MAX + 0.12);
    this.scene.add(horn);

    // === WING 1 LEFT (-X) ROOF SLOPE + BARGEBOARDS + RIDGE BEAM ===
    const eaveOver1 = 0.34;
    const run1 = W1_HALF_X + eaveOver1;
    const dy1 = run1 * SLOPE1;
    const len1 = Math.hypot(run1, dy1);
    const roofZLen1 = W1_D + 0.56;

    this.run1 = run1;
    this.dy1 = dy1;
    this.len1 = len1;
    this.roofZLen1 = roofZLen1;

    const leftRoof = new THREE.Mesh(new THREE.BoxGeometry(len1, ROOF_T, roofZLen1), this.shingleMat);
    leftRoof.position.set(
      -run1 * 0.5 - (ROOF_T * 0.5) * Math.sin(ANGLE1),
      PEAK1_Y - dy1 * 0.5 + (ROOF_T * 0.5) * Math.cos(ANGLE1),
      W1_Z_CENTER
    );
    leftRoof.rotation.z = ANGLE1;
    leftRoof.castShadow = true;
    leftRoof.receiveShadow = true;
    this.scene.add(leftRoof);

    // Left roof bargeboards (flush at front & back roof edges)
    for (const bz of [W1_Z_CENTER - roofZLen1 * 0.5, W1_Z_CENTER + roofZLen1 * 0.5]) {
      const bBoard = new THREE.Mesh(new THREE.BoxGeometry(len1 + 0.04, ROOF_T + 0.04, 0.11), this.darkWoodMat);
      bBoard.position.set(
        -run1 * 0.5 - (ROOF_T * 0.5) * Math.sin(ANGLE1),
        PEAK1_Y - dy1 * 0.5 + (ROOF_T * 0.5) * Math.cos(ANGLE1),
        bz
      );
      bBoard.rotation.z = ANGLE1;
      bBoard.castShadow = true;
      this.scene.add(bBoard);
    }

    // Pink parasol peek on far-left upper edge (signature detail from Ref Image)
    const parasol = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.7 })
    );
    parasol.position.set(-1.35, 4.48, W1_Z_MAX - 0.12);
    parasol.rotation.z = 0.55;
    this.scene.add(parasol);

    // Wing 1 Solid Ridge Beam along Z
    const ridge1 = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.18, roofZLen1 + 0.14, 2, 0.03), this.darkWoodMat);
    ridge1.position.set(0, PEAK1_Y + 0.08, W1_Z_CENTER);
    ridge1.castShadow = true;
    this.scene.add(ridge1);

    // === GIANT ROOFTOP "MYSTERY / S HACK" SIGN FACING +X ===
    const signGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });

    for (const px of [-1.2, 0, 1.2]) {
      const sPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.68, 0.09), this.darkWoodMat);
      sPost.position.set(px, PEAK1_Y + 0.85, 0.02);
      sPost.castShadow = true;
      signGroup.add(sPost);
    }
    for (const bx of [-1.05, 1.05]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.32, 0.07), this.darkWoodMat);
      brace.position.set(bx, PEAK1_Y + 0.45, -0.36);
      brace.rotation.x = 0.66;
      signGroup.add(brace);
    }
    for (const barY of [PEAK1_Y + 0.34, PEAK1_Y + 1.22]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.08, 0.08), this.darkWoodMat);
      bar.position.set(0, barY, 0.06);
      signGroup.add(bar);
    }

    // Upper Board: MYSTERY (7 letters cleanly spaced inside 640x160)
    const mysteryTex = this._makeCanvasTex(640, 160, (ctx) => {
      ctx.fillStyle = "#dfd2b5";
      ctx.fillRect(0, 0, 640, 160);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 632, 152);
      ctx.fillStyle = "#1c1917";
      ctx.font = "900 108px Impact, 'Arial Black', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const letters = ["M", "Y", "S", "T", "E", "R", "Y"];
      for (let i = 0; i < letters.length; i++) {
        ctx.fillText(letters[i], 68 + i * 84, 84);
      }
    });
    const mysteryBoard = new THREE.Mesh(
      new RoundedBoxGeometry(3.38, 0.88, 0.1, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: mysteryTex, roughness: 0.7 })
    );
    mysteryBoard.position.set(0, PEAK1_Y + 1.24, 0.13);
    mysteryBoard.castShadow = true;
    signGroup.add(mysteryBoard);

    // Lower Board: faded "S" + bold red "H A C K" (ALL 5 letters S-H-A-C-K drawn individually!)
    const shackTex = this._makeCanvasTex(600, 160, (ctx) => {
      ctx.fillStyle = "#dfd2b5";
      ctx.fillRect(0, 0, 600, 160);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 592, 152);
      ctx.font = "900 110px Impact, 'Arial Black', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#78716c";
      ctx.fillText("S", 76, 84);
      ctx.fillStyle = "#dc2626";
      const hack = ["H", "A", "C", "K"];
      for (let i = 0; i < hack.length; i++) {
        ctx.fillText(hack[i], 196 + i * 106, 84);
      }
    });
    const shackBoard = new THREE.Mesh(
      new RoundedBoxGeometry(3.04, 0.88, 0.1, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: shackTex, roughness: 0.7 })
    );
    shackBoard.position.set(0.18, PEAK1_Y + 0.34, 0.17);
    shackBoard.castShadow = true;
    signGroup.add(shackBoard);

    // 2 Black Gooseneck Spotlights bolted to top of MYSTERY board
    for (const lx of [-0.95, 0.95]) {
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.11), steelMat);
      mount.position.set(lx, PEAK1_Y + 1.72, 0.13);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.3, 8), steelMat);
      arm.rotation.x = Math.PI / 2 - 0.15;
      arm.position.set(lx, PEAK1_Y + 1.82, 0.28);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.18, 12, 1, true), steelMat);
      hood.rotation.x = 0.55;
      hood.position.set(lx, PEAK1_Y + 1.75, 0.42);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 1.8 })
      );
      bulb.position.set(lx, PEAK1_Y + 1.7, 0.44);
      const spot = new THREE.PointLight(0xfef08a, 2.4, 5.2);
      spot.position.set(lx, PEAK1_Y + 1.62, 0.55);
      signGroup.add(mount, arm, hood, bulb, spot);
    }
    signGroup.rotation.y = Math.PI / 2;
    signGroup.position.set(0, 0, -0.05);
    this.scene.add(signGroup);
  }

  _setupGiftWing() {
    // Wing 2 (Gift Shop L-wing): x in [2.05, 4.45], z in [-2.55, +0.25] + Right GIFTS Porch + Chimney
    const backWall2 = new THREE.Mesh(new THREE.BoxGeometry(W2_X_MAX - W2_X_MIN, EAVE2_Y, 0.16), this.cabinWallMat);
    backWall2.position.set((W2_X_MIN + W2_X_MAX) * 0.5, EAVE2_Y * 0.5, W2_Z_MIN);
    backWall2.castShadow = true;
    this.scene.add(backWall2);

    const rightWall2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, EAVE2_Y, W2_HALF_Z * 2), this.cabinWallMat);
    rightWall2.position.set(W2_X_MAX, EAVE2_Y * 0.5, W2_Z_CENTER);
    rightWall2.castShadow = true;
    this.scene.add(rightWall2);

    // Wing 2 Right Gable Triangle (ExtrudeGeometry flush at x = W2_X_MAX)
    const gable2Shape = new THREE.Shape();
    gable2Shape.moveTo(-W2_HALF_Z, 0);
    gable2Shape.lineTo(W2_HALF_Z, 0);
    gable2Shape.lineTo(0, PEAK2_Y - EAVE2_Y);
    gable2Shape.closePath();
    const gable2Geo = new THREE.ExtrudeGeometry(gable2Shape, { depth: 0.16, bevelEnabled: false });
    const gable2 = new THREE.Mesh(gable2Geo, this.gableWallMat);
    gable2.rotation.y = Math.PI / 2;
    gable2.position.set(W2_X_MAX - 0.08, EAVE2_Y, W2_Z_CENTER);
    gable2.castShadow = true;
    this.scene.add(gable2);

    // Exact Mitered Back Roof Slope of Wing 2 (-Z side)
    const eaveOver2 = 0.24;
    const run2 = W2_HALF_Z + eaveOver2;
    const dy2 = run2 * SLOPE2;
    const len2 = Math.hypot(run2, dy2);
    const xOuterRoof2 = W2_X_MAX + 0.22;
    const xValley0 = (PEAK1_Y - PEAK2_Y) / SLOPE1;
    const xValley1 = (PEAK1_Y - (PEAK2_Y - dy2)) / SLOPE1;

    this.wing2RoofParams = { len2, xOuterRoof2, xValley0, xValley1 };

    const backRoof2Shape = new THREE.Shape();
    backRoof2Shape.moveTo(xValley0, 0);
    backRoof2Shape.lineTo(xOuterRoof2, 0);
    backRoof2Shape.lineTo(xOuterRoof2, len2);
    backRoof2Shape.lineTo(xValley1, len2);
    backRoof2Shape.closePath();

    const backRoof2Geo = new THREE.ExtrudeGeometry(backRoof2Shape, { depth: ROOF_T, bevelEnabled: false });
    const backRoof2 = new THREE.Mesh(backRoof2Geo, this.shingleMat);
    backRoof2.rotation.x = -(Math.PI / 2 + ANGLE2);
    backRoof2.position.set(0, PEAK2_Y, W2_Z_CENTER);
    backRoof2.castShadow = true;
    backRoof2.receiveShadow = true;
    this.scene.add(backRoof2);

    // Wing 2 Ridge Beam along X
    const ridge2Len = xOuterRoof2 - xValley0 + 0.1;
    const ridge2 = new THREE.Mesh(new RoundedBoxGeometry(ridge2Len, 0.16, 0.22, 2, 0.03), this.darkWoodMat);
    ridge2.position.set((xValley0 + xOuterRoof2) * 0.5, PEAK2_Y + 0.08, W2_Z_CENTER);
    this.scene.add(ridge2);

    // Exterior Tall Silver Stovepipe Chimney strictly behind outer roof (ZERO interior clipping!)
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.72 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
    const chX = 1.65;
    const chZ = -2.28;
    const chBaseY = 2.38;
    const chH = 3.45;

    const chCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.18, 12), steelMat);
    chCollar.position.set(chX, chBaseY, chZ);
    const chPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, chH, 14), metalMat);
    chPipe.position.set(chX, chBaseY + chH * 0.5, chZ);
    chPipe.castShadow = true;
    const chCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14), metalMat);
    chCap.position.set(chX, chBaseY + chH + 0.04, chZ);
    this.scene.add(chCollar, chPipe, chCap);

    // Iconic "?" Weathervane mounted cleanly onto Wing 2 right gable peak!
    const vane = new THREE.Group();
    const vRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.72, 8), steelMat);
    vRod.position.y = 0.36;
    const vBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.04), steelMat);
    vBar1.position.y = 0.46;
    const vBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.46), steelMat);
    vBar2.position.y = 0.46;
    const qMarkTex = this._makeCanvasTex(160, 192, (ctx) => {
      ctx.fillStyle = "#3b2316";
      ctx.fillRect(0, 0, 160, 192);
      ctx.fillStyle = "#e7d3a8";
      ctx.font = "900 156px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 80, 102);
    });
    const qCutout = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.62, 0.46),
      new THREE.MeshStandardMaterial({ map: qMarkTex, roughness: 0.55 })
    );
    qCutout.position.y = 0.92;
    vane.add(vRod, vBar1, vBar2, qCutout);
    vane.position.set(W2_X_MAX + 0.02, PEAK2_Y + 0.08, W2_Z_CENTER);
    this.scene.add(vane);

    // === WING 2 RIGHT "GIFTS" PORCH (x = 4.45 .. 5.48, z = -2.45 .. +0.25) ===
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xd6c79c, roughness: 0.85 });
    const gDeck = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.22, 2.75, 2, 0.02), deckMat);
    gDeck.position.set(W2_X_MAX + 0.53, 0.05, W2_Z_CENTER);
    gDeck.castShadow = true;
    gDeck.receiveShadow = true;
    this.scene.add(gDeck);

    const gStep = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 1.3), this.stoneMat);
    gStep.position.set(W2_X_MAX + 1.15, 0.02, W2_Z_CENTER);
    this.scene.add(gStep);

    // Wing 2 Gift Doorway
    const gDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.38, 0.86),
      new THREE.MeshStandardMaterial({ color: 0x5c341d, roughness: 0.65 })
    );
    gDoor.position.set(W2_X_MAX + 0.02, 0.84, W2_Z_CENTER);
    this.scene.add(gDoor);

    // Striped Red-and-White Barber-Pole Corner Pillar (exact Ref Image detail!) + Back Wooden Pillar
    const barberTex = this._makeCanvasTex(128, 256, (ctx) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, 128, 256);
      ctx.fillStyle = "#dc2626";
      for (let y = -128; y < 384; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(128, y + 48);
        ctx.lineTo(128, y + 80);
        ctx.lineTo(0, y + 32);
        ctx.closePath();
        ctx.fill();
      }
    });
    const barberPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.62, 0.18),
      new THREE.MeshStandardMaterial({ map: barberTex, roughness: 0.45 })
    );
    barberPillar.position.set(W2_X_MAX + 0.96, 0.96, W2_Z_MAX - 0.1);
    barberPillar.castShadow = true;
    this.scene.add(barberPillar);

    const backPillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.68, 0.14), this.darkWoodMat);
    backPillar.position.set(W2_X_MAX + 0.96, 0.96, W2_Z_MIN + 0.14);
    backPillar.castShadow = true;
    this.scene.add(backPillar);

    // White & Grey Corrugated Slanted Porch Awning
    const awningTex = this._makeCanvasTex(256, 256, (ctx) => {
      for (let x = 0; x < 256; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? "#f1f5f9" : "#94a3b8";
        ctx.fillRect(x, 0, 32, 256);
      }
    });
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.08, 2.86),
      new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.45, metalness: 0.25 })
    );
    awning.position.set(W2_X_MAX + 0.56, 1.84, W2_Z_CENTER);
    awning.rotation.z = -0.18;
    awning.castShadow = true;
    this.scene.add(awning);

    // Carved Framed "GIFTS" Signboard above Porch Awning (ALL 5 letters crisp & unclipped!)
    const giftsTex = this._makeCanvasTex(512, 144, (ctx) => {
      ctx.fillStyle = "#5c341d";
      ctx.fillRect(0, 0, 512, 144);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, 500, 132);
      ctx.fillStyle = "#fef3c7";
      ctx.font = "900 84px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const letters = ["G", "I", "F", "T", "S"];
      for (let i = 0; i < letters.length; i++) {
        ctx.fillText(letters[i], 76 + i * 90, 76);
      }
    });
    const giftsBoard = new THREE.Mesh(
      new RoundedBoxGeometry(0.12, 0.52, 1.56, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: giftsTex, roughness: 0.62 })
    );
    giftsBoard.position.set(W2_X_MAX + 0.14, 2.26, W2_Z_CENTER);
    giftsBoard.castShadow = true;
    this.scene.add(giftsBoard);

    // White "COOL" Ice Cooler sitting on the GIFTS porch
    const coolTex = this._makeCanvasTex(256, 128, (ctx) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 250, 122);
      ctx.fillStyle = "#dc2626";
      ctx.font = "900 66px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("COOL", 128, 66);
    });
    const cooler = new THREE.Mesh(
      new RoundedBoxGeometry(0.42, 0.36, 0.62, 2, 0.03),
      new THREE.MeshStandardMaterial({ map: coolTex, roughness: 0.5 })
    );
    cooler.position.set(W2_X_MAX + 0.56, 0.34, W2_Z_MAX - 0.52);
    cooler.castShadow = true;
    this.scene.add(cooler);

    // Inner Courtyard Trash Can + Red Hydrant outside Wing 2 wall
    const trash = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.18, 0.44, 12),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.5 })
    );
    trash.position.set(3.45, 0.22, 0.68);
    trash.castShadow = true;
    const hydrant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
    );
    hydrant.position.set(2.45, 0.21, 0.62);
    this.scene.add(trash, hydrant);
  }

  _setupInteriorFurniture() {
    // === ROOM A (GRAVITY FALLS GIFT SHOP INTERIOR — back & left walls so center stays clear) ===
    const fY = FLOOR_Y;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.7 });

    // 1. Main Wooden Checkout Counter with front cubbies & "NO REFUND" register
    const counter = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.72, 0.56, 2, 0.03), this.darkWoodMat);
    counter.position.set(0.08, fY + 0.36, -2.24);
    counter.castShadow = true;
    this.scene.add(counter);

    const cubbyBg = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.5, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x1c120b, roughness: 0.9 })
    );
    cubbyBg.position.set(0.08, fY + 0.34, -1.97);
    this.scene.add(cubbyBg);

    // Golden stone idol head inside center cubby + mystery book stacks in left cubby
    const idol = new THREE.Mesh(
      new RoundedBoxGeometry(0.32, 0.36, 0.18, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 })
    );
    idol.position.set(0.08, fY + 0.28, -1.94);
    const books = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.32, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 })
    );
    books.position.set(-0.46, fY + 0.26, -1.94);
    this.scene.add(idol, books);

    // Vintage cream cash register + slanted "NO REFUND" placard + specimen jar on counter top
    const regMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
    const regBase = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.24, 0.32, 2, 0.02), regMat);
    regBase.position.set(0.05, fY + 0.84, -2.24);
    const regTop = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.2, 0.2, 2, 0.02), regMat);
    regTop.position.set(0.05, fY + 1.0, -2.28);
    this.scene.add(regBase, regTop);

    const noRefundTex = this._makeCanvasTex(160, 128, (ctx) => {
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(0, 0, 160, 128);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 154, 122);
      ctx.fillStyle = "#991b1b";
      ctx.font = "900 32px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("NO", 80, 48);
      ctx.fillText("REFUND", 80, 92);
    });
    const noRefund = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.22, 0.04),
      new THREE.MeshStandardMaterial({ map: noRefundTex, roughness: 0.65 })
    );
    noRefund.position.set(-0.22, fY + 0.84, -2.02);
    noRefund.rotation.x = -0.18;
    this.scene.add(noRefund);

    const jarGlow = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.9 })
    );
    jarGlow.position.set(0.65, fY + 0.86, -2.2);
    const cloche = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.28, 14),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.28, roughness: 0.1 })
    );
    cloche.position.set(0.65, fY + 0.86, -2.2);
    this.scene.add(jarGlow, cloche);

    // 2. Hanging "PAY HERE" Sign + Bear-Unicorn Trophy Head + "IT'S IMPOSSIBLE ?" + Stan Portrait on Back Wall
    const payTex = this._makeCanvasTex(256, 72, (ctx) => {
      ctx.fillStyle = "#dfd2b5";
      ctx.fillRect(0, 0, 256, 72);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 250, 66);
      ctx.fillStyle = "#1c1917";
      ctx.font = "900 42px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("PAY HERE", 128, 38);
    });
    const paySign = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.32, 0.06),
      new THREE.MeshStandardMaterial({ map: payTex, roughness: 0.7 })
    );
    paySign.position.set(0.08, 1.85, -2.18);
    for (const rx of [-0.4, 0.4]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6), steelMat);
      rod.position.set(0.08 + rx, 2.25, -2.18);
      this.scene.add(rod);
    }
    this.scene.add(paySign);

    // Bear-Unicorn trophy plaque on back wall
    const trophyPlaque = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.56, 0.08, 2, 0.04), this.darkWoodMat);
    trophyPlaque.position.set(-0.98, 1.85, -2.53);
    const bearHead = new THREE.Mesh(
      new RoundedBoxGeometry(0.34, 0.34, 0.32, 3, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 })
    );
    bearHead.position.set(-0.98, 1.84, -2.38);
    const bearHorn = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    bearHorn.position.set(-0.98, 2.15, -2.35);
    bearHorn.rotation.x = 0.28;
    this.scene.add(trophyPlaque, bearHead, bearHorn);

    const impTex = this._makeCanvasTex(256, 128, (ctx) => {
      ctx.fillStyle = "#c2a878";
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = "#4b2e1e";
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 250, 122);
      ctx.fillStyle = "#1c1917";
      ctx.font = "900 32px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("IT'S", 128, 36);
      ctx.fillText("IMPOSSIBLE", 128, 72);
      ctx.fillStyle = "#991b1b";
      ctx.font = "900 40px Georgia, serif";
      ctx.fillText("?", 128, 110);
    });
    const impSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.38, 0.05),
      new THREE.MeshStandardMaterial({ map: impTex, roughness: 0.7 })
    );
    impSign.position.set(-0.98, 1.24, -2.54);
    this.scene.add(impSign);

    // 3. Mint-Green Ice-Cream Freezer (back-left corner)
    const freezerMat = new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.45 });
    const freezer = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.72, 0.62, 2, 0.03), freezerMat);
    freezer.position.set(-1.45, fY + 0.36, -2.22);
    freezer.castShadow = true;
    const fLid = new THREE.Mesh(
      new RoundedBoxGeometry(0.82, 0.08, 0.56, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.2 })
    );
    fLid.position.set(-1.45, fY + 0.75, -2.22);
    fLid.rotation.x = 0.14;
    this.scene.add(freezer, fLid);

    // 4. Left Wall Mystery Crate Table with "?" Cubes + Barrel + Woven Cabin Rugs
    const lTable = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.56, 1.35, 2, 0.02), this.darkWoodMat);
    lTable.position.set(-1.68, fY + 0.28, 0.85);
    lTable.castShadow = true;
    this.scene.add(lTable);

    const cubeTex = this._makeCanvasTex(128, 128, (ctx) => {
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = "#450a0a";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 120, 120);
      ctx.fillStyle = "#fef3c7";
      ctx.font = "900 76px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 64, 68);
    });
    const cubeMat = new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.6 });
    for (const [cx, cy, cz, ry] of [
      [-1.65, fY + 0.68, 0.48, 0.2],
      [-1.72, fY + 0.68, 0.92, -0.35],
      [-1.66, fY + 0.92, 0.68, 0.1],
      [-1.64, fY + 0.68, 1.32, 0.4],
    ]) {
      const mCube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), cubeMat);
      mCube.position.set(cx, cy, cz);
      mCube.rotation.y = ry;
      mCube.castShadow = true;
      this.scene.add(mCube);
    }

    // Skull candle shelf & hanging "?" T-shirt on left wall
    const lShelf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.82), this.darkWoodMat);
    lShelf.position.set(-1.82, 1.48, 0.85);
    const skull = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 })
    );
    skull.position.set(-1.8, 1.64, 0.68);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.2, 0.52, 12),
      new THREE.MeshStandardMaterial({ color: 0x7c533c, roughness: 0.72 })
    );
    barrel.position.set(-1.68, fY + 0.26, -0.78);
    barrel.castShadow = true;

    const rugA = new THREE.Mesh(
      new RoundedBoxGeometry(1.55, 0.016, 0.78, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.95 })
    );
    rugA.position.set(0.08, fY + 0.035, -1.42);
    this.scene.add(lShelf, skull, barrel, rugA);

    // Warm Hanging Cabin Lantern in Room A (high ceiling above center)
    const lampChain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.1, 6), steelMat);
    lampChain.position.set(-0.15, 4.15, -0.35);
    const lampGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.1, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.5 })
    );
    lampGlass.position.set(-0.15, 3.05, -0.35);
    const lampLight = new THREE.PointLight(0xfde68a, 3.8, 7.5);
    lampLight.position.set(-0.15, 2.85, -0.35);
    this.scene.add(lampChain, lampGlass, lampLight);

    // === ROOM B (WING 2 GIFT SHOP INTERIOR — back wall & deep-sea diving helmet) ===
    const rack = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.96, 0.36, 2, 0.02), this.darkWoodMat);
    rack.position.set(3.05, fY + 0.48, W2_Z_MIN + 0.28);
    rack.castShadow = true;
    this.scene.add(rack);

    // Colorful boxes on the shelf
    for (const [bx, by, col] of [
      [2.75, fY + 1.05, 0xdc2626],
      [3.08, fY + 1.05, 0xfacc15],
      [3.38, fY + 1.05, 0x2563eb],
    ]) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.18, 0.22),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })
      );
      box.position.set(bx, by, W2_Z_MIN + 0.28);
      this.scene.add(box);
    }

    // Side cabinet + iconic Brass Deep-Sea Diving Helmet (from Ref Interior!)
    const cabB = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.68, 0.44, 2, 0.02), this.darkWoodMat);
    cabB.position.set(4.02, fY + 0.34, W2_Z_MIN + 0.32);
    cabB.castShadow = true;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), brassMat);
    helmet.position.set(4.02, fY + 0.88, W2_Z_MIN + 0.32);
    const visorGrill = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 14), steelMat);
    visorGrill.position.set(4.02, fY + 0.88, W2_Z_MIN + 0.5);
    const rugB = new THREE.Mesh(
      new RoundedBoxGeometry(1.2, 0.016, 0.65, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.95 })
    );
    rugB.position.set(3.25, fY + 0.035, -1.78);
    const shopLamp = new THREE.PointLight(0xfde68a, 2.8, 5.2);
    shopLamp.position.set(3.25, 2.65, W2_Z_CENTER);
    this.scene.add(cabB, helmet, visorGrill, rugB, shopLamp);
  }

  _setupFrontShell() {
    // Toggleable camera-facing roof & cutaway walls (+X of Wing 1 & +Z of Wing 2)
    this.frontShellGroup = new THREE.Group();
    this.frontShellGroup.visible = false;

    // 1. Wing 1 Right (+X) Cutaway Wall along Courtyard + Lattice Window
    const cutWall1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, EAVE1_Y, 2.3), this.cabinWallMat);
    cutWall1.position.set(W1_HALF_X, EAVE1_Y * 0.5, 1.4);
    cutWall1.castShadow = true;
    this.frontShellGroup.add(cutWall1);

    const win1 = this._buildThroughWallWindow(0.88, 0.72, 0.16);
    win1.rotation.y = Math.PI / 2;
    win1.position.set(W1_HALF_X, 1.08, 1.42);
    this.frontShellGroup.add(win1);

    // 2. Wing 2 Front (+Z) Cutaway Wall + Lattice Window
    const cutWall2 = new THREE.Mesh(new THREE.BoxGeometry(W2_X_MAX - W2_X_MIN, EAVE2_Y, 0.16), this.cabinWallMat);
    cutWall2.position.set((W2_X_MIN + W2_X_MAX) * 0.5, EAVE2_Y * 0.5, W2_Z_MAX);
    cutWall2.castShadow = true;
    this.frontShellGroup.add(cutWall2);

    const win2 = this._buildThroughWallWindow(0.88, 0.72, 0.16);
    win2.position.set(3.25, 1.08, W2_Z_MAX);
    this.frontShellGroup.add(win2);

    // 3. Wing 1 Right (+X) Roof Slope Group (rotation.z = -ANGLE1!)
    const rightRoofGroup = new THREE.Group();
    rightRoofGroup.position.set(
      this.run1 * 0.5 + (ROOF_T * 0.5) * Math.sin(ANGLE1),
      PEAK1_Y - this.dy1 * 0.5 + (ROOF_T * 0.5) * Math.cos(ANGLE1),
      W1_Z_CENTER
    );
    rightRoofGroup.rotation.z = -ANGLE1;

    const rightRoof = new THREE.Mesh(new THREE.BoxGeometry(this.len1, ROOF_T, this.roofZLen1), this.shingleMat);
    rightRoof.castShadow = true;
    rightRoof.receiveShadow = true;
    rightRoofGroup.add(rightRoof);

    // Right roof bargeboards
    for (const bz of [W1_Z_CENTER - this.roofZLen1 * 0.5, W1_Z_CENTER + this.roofZLen1 * 0.5]) {
      const rBarge = new THREE.Mesh(new THREE.BoxGeometry(this.len1 + 0.04, ROOF_T + 0.04, 0.11), this.darkWoodMat);
      rBarge.position.z = bz;
      rBarge.castShadow = true;
      rightRoofGroup.add(rBarge);
    }

    // Lush mossy foliage draping along the front-left (+Z) upper edge of taller Wing 1 shingles
    const mossMat1 = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.86 });
    const mossMat2 = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.88 });
    for (const [lx, lz, w, d, dark] of [
      [-1.75, 2.38, 0.92, 0.65, false],
      [-1.28, 1.88, 0.78, 0.54, true],
      [-0.85, 2.25, 0.62, 0.46, false],
      [-1.88, 1.45, 0.56, 0.48, true],
      [-0.25, 2.42, 0.54, 0.38, true],
      [0.45, -0.35, 0.72, 0.58, false],
    ]) {
      const mPatch = new THREE.Mesh(new RoundedBoxGeometry(w, 0.08, d, 2, 0.025), dark ? mossMat2 : mossMat1);
      mPatch.position.set(lx, ROOF_T * 0.5 + 0.04, lz);
      rightRoofGroup.add(mPatch);
    }

    // 3 crooked tan wooden repair planks nailed on the lower-left front shingles
    const plankMat = new THREE.MeshStandardMaterial({ color: 0xd6b57c, roughness: 0.8 });
    for (const [px, pz, ry, plen] of [
      [1.22, 1.98, 0.55, 0.92],
      [0.98, 1.18, -0.35, 0.78],
      [1.56, 1.45, 0.25, 0.82],
    ]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, plen), plankMat);
      plank.position.set(px, ROOF_T * 0.5 + 0.03, pz);
      plank.rotation.y = ry;
      plank.castShadow = true;
      rightRoofGroup.add(plank);
    }

    // Iconic fallen chunky red 3D "S" flush on front shingles (up-slope = -X, left = +Z, right = -Z)
    const fallenS = new THREE.Group();
    const sMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const bars = [
      [-0.3, 0, 0.14, 0.48],
      [-0.15, 0.17, 0.32, 0.14],
      [0, 0, 0.14, 0.48],
      [0.15, -0.17, 0.32, 0.14],
      [0.3, 0, 0.14, 0.48],
    ];
    for (const [bx, bz, bw, bd] of bars) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.11, bd), sMat);
      seg.position.set(bx, 0, bz);
      seg.castShadow = true;
      fallenS.add(seg);
    }
    fallenS.position.set(0.12, ROOF_T * 0.5 + 0.075, 1.38);
    fallenS.rotation.y = -0.25;
    rightRoofGroup.add(fallenS);

    this.frontShellGroup.add(rightRoofGroup);

    // 4. Wing 2 Front (+Z) Mitered Roof Slope Group + "WORLD FAMOUS" & "ENTER ->" Plaques
    const { len2, xOuterRoof2, xValley0, xValley1 } = this.wing2RoofParams;
    const frontRoof2Shape = new THREE.Shape();
    frontRoof2Shape.moveTo(xValley0, 0);
    frontRoof2Shape.lineTo(xOuterRoof2, 0);
    frontRoof2Shape.lineTo(xOuterRoof2, -len2);
    frontRoof2Shape.lineTo(xValley1, -len2);
    frontRoof2Shape.closePath();

    const wing2FrontGroup = new THREE.Group();
    wing2FrontGroup.position.set(0, PEAK2_Y, W2_Z_CENTER);
    wing2FrontGroup.rotation.x = ANGLE2 - Math.PI / 2;

    const frontRoof2Geo = new THREE.ExtrudeGeometry(frontRoof2Shape, { depth: ROOF_T, bevelEnabled: false });
    const frontRoof2 = new THREE.Mesh(frontRoof2Geo, this.shingleMat);
    frontRoof2.castShadow = true;
    frontRoof2.receiveShadow = true;
    wing2FrontGroup.add(frontRoof2);

    // Rounded cream "WORLD FAMOUS" plaque flush on Wing 2 front shingles
    const wfTex = this._makeCanvasTex(256, 128, (ctx) => {
      ctx.fillStyle = "#efe2c8";
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 120);
      ctx.fillStyle = "#1e293b";
      ctx.font = "900 40px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("WORLD", 128, 52);
      ctx.fillText("FAMOUS", 128, 98);
    });
    const wfSign = new THREE.Mesh(
      new RoundedBoxGeometry(0.95, 0.48, 0.05, 3, 0.14),
      new THREE.MeshStandardMaterial({ map: wfTex, roughness: 0.65 })
    );
    wfSign.position.set(3.2, -0.68, ROOF_T + 0.03);
    wing2FrontGroup.add(wfSign);

    const enterTex = this._makeCanvasTex(256, 96, (ctx) => {
      ctx.fillStyle = "#efe2c8";
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = "#3b2316";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 88);
      ctx.fillStyle = "#1e293b";
      ctx.font = "900 44px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ENTER →", 128, 50);
    });
    const enterSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.3, 0.05),
      new THREE.MeshStandardMaterial({ map: enterTex, roughness: 0.65 })
    );
    enterSign.position.set(3.3, -1.48, ROOF_T + 0.03);
    wing2FrontGroup.add(enterSign);

    // Wing 2 ridge moss patch
    const w2Moss = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.42, 0.08, 2, 0.02), mossMat1);
    w2Moss.position.set(3.75, -0.22, ROOF_T + 0.03);
    wing2FrontGroup.add(w2Moss);

    this.frontShellGroup.add(wing2FrontGroup);
    this.scene.add(this.frontShellGroup);
  }

  setFrontShellVisible(visible) {
    if (this.frontShellGroup) {
      this.frontShellGroup.visible = Boolean(visible);
    }
  }

  _setupForestAndProps() {
    // Pine trees left & right framing the Gravity Falls clearing
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2e1b, roughness: 0.88 });
    const pineMat1 = new THREE.MeshStandardMaterial({ color: 0x1e4d2b, roughness: 0.8 });
    const pineMat2 = new THREE.MeshStandardMaterial({ color: 0x2d6a3e, roughness: 0.78 });
    for (const [tx, tz, sc] of [
      [-5.1, 2.1, 1.35],
      [6.5, -2.2, 1.35],
    ]) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.3, 10), trunkMat);
      trunk.position.y = 0.6;
      trunk.castShadow = true;
      tree.add(trunk);

      for (let tier = 0; tier < 4; tier++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.05 - tier * 0.2, 1.35 - tier * 0.18, 9),
          tier % 2 === 0 ? pineMat1 : pineMat2
        );
        cone.position.y = 1.45 + tier * 0.78;
        cone.castShadow = true;
        tree.add(cone);
      }
      tree.position.set(tx, -0.06, tz);
      tree.scale.setScalar(sc);
      this.scene.add(tree);
    }

    // === LEFT YARD: GRAVITY FALLS OWL TOTEM POLE & "LOOK / HERE" SIGNPOST ===
    const totem = new THREE.Group();
    const tWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b1d14, roughness: 0.72 });
    const tWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
    const tDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });

    const tPost = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 3.0, 12), tWoodMat);
    tPost.position.y = 1.5;
    tPost.castShadow = true;
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.24, 12), tWoodMat);
    tBase.position.y = 0.12;
    const tBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.32, 12),
      new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.6 })
    );
    tBand.position.y = 0.92;
    const tHead = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.48, 0.38, 2, 0.04), tWoodMat);
    tHead.position.y = 2.75;
    tHead.castShadow = true;
    totem.add(tPost, tBase, tBand, tHead);

    for (const earX of [-0.15, 0.15]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 6), tWoodMat);
      ear.position.set(earX, 3.1, 0);
      totem.add(ear);
    }
    const facePatch = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.05), tWhiteMat);
    facePatch.position.set(0, 2.74, 0.18);
    totem.add(facePatch);

    for (const ex of [-0.08, 0.08]) {
      const goggle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 8, 16), tDarkMat);
      goggle.position.set(ex, 2.8, 0.21);
      totem.add(goggle);
    }
    const tBeak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 4), tDarkMat);
    tBeak.rotation.x = Math.PI / 2;
    tBeak.position.set(0, 2.68, 0.24);
    totem.add(tBeak);

    const wingTex = this._makeCanvasTex(128, 256, (ctx) => {
      ctx.fillStyle = "#6b1d14";
      ctx.fillRect(0, 0, 128, 256);
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(18, 20, 92, 110);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(28, 150, 72, 70);
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.moveTo(64, 34);
      ctx.lineTo(92, 110);
      ctx.lineTo(36, 110);
      ctx.closePath();
      ctx.fill();
    });
    const wingMat = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.7 });
    for (const wx of [-0.48, 0.48]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.94, 0.1), wingMat);
      wing.position.set(wx, 2.04, 0.02);
      wing.castShadow = true;
      totem.add(wing);
    }
    totem.position.set(-3.7, -0.06, 3.6);
    totem.rotation.y = 0.55;
    this.scene.add(totem);

    // "LOOK / HERE" Signpost (matches Ref Image!)
    const lookPost = new THREE.Group();
    const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 1.78, 10), tDarkMat);
    lPole.position.y = 0.89;
    const lLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.4 })
    );
    lLamp.position.y = 1.88;
    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 12), tDarkMat);
    lCap.position.y = 2.05;
    const lLight = new THREE.PointLight(0xfbbf24, 2.6, 5.2);
    lLight.position.y = 1.88;

    const lookTex = this._makeCanvasTex(96, 224, (ctx) => {
      ctx.fillStyle = "#e7d3a8";
      ctx.fillRect(0, 0, 96, 224);
      ctx.strokeStyle = "#4b2e1e";
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 88, 216);
      ctx.fillStyle = "#1e293b";
      ctx.font = "900 42px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const chars = ["L", "O", "O", "K"];
      for (let i = 0; i < 4; i++) {
        ctx.fillText(chars[i], 48, 38 + i * 48);
      }
    });
    const lookBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.06),
      new THREE.MeshStandardMaterial({ map: lookTex, roughness: 0.75 })
    );
    lookBoard.position.set(0, 1.24, 0.06);

    const hereTex = this._makeCanvasTex(192, 64, (ctx) => {
      ctx.fillStyle = "#e7d3a8";
      ctx.fillRect(0, 0, 192, 64);
      ctx.fillStyle = "#1e293b";
      ctx.font = "900 36px Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("HERE →", 96, 34);
    });
    const hereBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.22, 0.05),
      new THREE.MeshStandardMaterial({ map: hereTex, roughness: 0.75 })
    );
    hereBoard.position.set(0.3, 0.62, 0.05);
    lookPost.add(lPole, lLamp, lCap, lLight, lookBoard, hereBoard);
    lookPost.position.set(-2.55, -0.06, 4.05);
    lookPost.rotation.y = 0.55;
    this.scene.add(lookPost);

    // === FLOATING BILL CIPHER (UPPER LEFT SKY!) ===
    const bill = new THREE.Group();
    const billYellowTex = this._makeCanvasTex(256, 256, (ctx) => {
      ctx.fillStyle = "#facc15";
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "rgba(161, 98, 7, 0.55)";
      ctx.lineWidth = 4;
      for (let y = 140; y < 256; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    });
    const billBody = new THREE.Mesh(
      new THREE.ConeGeometry(0.58, 1.05, 4),
      new THREE.MeshStandardMaterial({ map: billYellowTex, roughness: 0.45 })
    );
    billBody.rotation.y = Math.PI / 4;
    billBody.scale.set(1, 1, 0.35);

    const billEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })
    );
    billEye.scale.set(1.3, 0.85, 0.45);
    billEye.position.set(0, 0.02, 0.18);

    const billPupil = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b })
    );
    billPupil.position.set(0, 0.02, 0.23);

    const hatMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.4 });
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), hatMat);
    hatBrim.position.y = 0.54;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.36, 12), hatMat);
    hatTop.position.y = 0.72;
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), hatMat);
    bow.position.set(0, -0.24, 0.2);

    const flameMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
    });
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 8), hatMat);
      arm.position.set(sx * 0.48, 0.1, 0.05);
      arm.rotation.z = sx * -0.75;
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), flameMat);
      flame.position.set(sx * 0.64, 0.28, 0.08);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8), hatMat);
      leg.position.set(sx * 0.18, -0.66, 0);
      bill.add(arm, flame, leg);
    }
    const billGlow = new THREE.PointLight(0x38bdf8, 2.2, 4.5);
    billGlow.position.set(0, 0.25, 0.3);
    bill.add(billBody, billEye, billPupil, hatBrim, hatTop, bow, billGlow);
    bill.position.set(-3.8, 5.1, 3.0);
    bill.rotation.y = 0.55;
    this.scene.add(bill);
    this.billCipher = bill;

    // === RIGHT YARD: MYSTERY SHACK GOLF CART & NOTICE BOARD ===
    const board = new THREE.Group();
    for (const bx of [-0.45, 0.45]) {
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.07), this.darkWoodMat);
      bp.position.set(bx, 0.42, 0);
      board.add(bp);
    }
    const noticePanel = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.62, 0.08, 2, 0.02), this.darkWoodMat);
    noticePanel.position.y = 0.68;
    const flyer = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.38, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
    );
    flyer.position.set(-0.22, 0.68, 0.05);
    const flyer2 = flyer.clone();
    flyer2.position.set(0.24, 0.68, 0.05);
    board.add(noticePanel, flyer, flyer2);
    board.position.set(5.4, -0.06, -2.55);
    board.rotation.y = 0.5;
    this.scene.add(board);

    // Iconic White & Striped-Canopy Mystery Shack Golf Cart
    const cart = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
    const cartChassis = new THREE.Mesh(new RoundedBoxGeometry(1.22, 0.28, 0.74, 2, 0.03), whiteMat);
    cartChassis.position.y = 0.24;
    cartChassis.castShadow = true;
    const cartHood = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.22, 0.7, 2, 0.03), whiteMat);
    cartHood.position.set(-0.38, 0.42, 0);
    const qHoodTex = this._makeCanvasTex(128, 128, (ctx) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = "#dc2626";
      ctx.font = "900 92px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 64, 68);
    });
    const qDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.34),
      new THREE.MeshStandardMaterial({ map: qHoodTex, roughness: 0.4 })
    );
    qDecal.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    qDecal.position.set(-0.38, 0.54, 0);

    const cartSeat = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.32, 0.64, 2, 0.03), this.darkWoodMat);
    cartSeat.position.set(0.24, 0.48, 0);
    const cartCanopyTex = this._makeCanvasTex(256, 128, (ctx) => {
      for (let x = 0; x < 256; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? "#dc2626" : "#facc15";
        ctx.fillRect(x, 0, 32, 128);
      }
    });
    const cartCanopy = new THREE.Mesh(
      new RoundedBoxGeometry(0.92, 0.08, 0.78, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: cartCanopyTex, roughness: 0.5 })
    );
    cartCanopy.position.set(0.08, 1.06, 0);
    cartCanopy.castShadow = true;

    for (const [px, pz] of [
      [-0.25, -0.32],
      [-0.25, 0.32],
      [0.42, -0.32],
      [0.42, 0.32],
    ]) {
      const cPost = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 8), tDarkMat);
      cPost.position.set(px, 0.72, pz);
      cart.add(cPost);
    }
    for (const [wx, wz] of [
      [-0.38, -0.38],
      [-0.38, 0.38],
      [0.38, -0.38],
      [0.38, 0.38],
    ]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 14), tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.14, wz);
      cart.add(wheel);
    }
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 6), tDarkMat);
    flagPole.position.set(0.58, 0.72, 0.25);
    const flagTri = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.24, 3),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 })
    );
    flagTri.rotation.z = -Math.PI / 2;
    flagTri.position.set(0.7, 0.92, 0.25);
    cart.add(cartChassis, cartHood, qDecal, cartSeat, cartCanopy, flagPole, flagTri);
    cart.position.set(5.9, -0.06, 1.15);
    cart.rotation.y = 0.72;
    this.scene.add(cart);

    // === NATURAL FOREST EXTERIOR: STEPPING STONES, 3D GRASS TUFTS, MUSHROOMS, FENCE & LOG ===
    const stoneStepMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 });
    for (const [sx, sz, rad] of [
      [0.0, 4.45, 0.32],
      [-0.25, 5.15, 0.28],
      [0.18, 5.85, 0.34],
      [1.85, 4.65, 0.26],
      [3.1, 3.8, 0.28],
      [4.25, 2.85, 0.3],
      [5.1, 1.8, 0.26],
    ]) {
      const step = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.1, 0.06, 7), stoneStepMat);
      step.position.set(sx, -0.04, sz);
      step.receiveShadow = true;
      this.scene.add(step);
    }

    // 3D Wild Grass Tufts & Forest Ferns scattered outside the dirt paths
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.82 });
    const natRand = seededRand(99);
    for (let i = 0; i < 42; i++) {
      const gx = -5.8 + natRand() * 13.6;
      const gz = -4.8 + natRand() * 10.6;
      if (gx > -2.5 && gx < 5.7 && gz > -2.9 && gz < 4.2) continue;
      const tuft = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28 + natRand() * 0.16, 4), b % 2 === 0 ? bladeMat : tipMat);
        blade.position.set((b - 1) * 0.06, 0.11, (natRand() - 0.5) * 0.08);
        blade.rotation.z = (b - 1) * 0.25;
        tuft.add(blade);
      }
      tuft.position.set(gx, -0.06, gz);
      this.scene.add(tuft);
    }

    // Iconic Red-Capped White-Spotted Forest Mushrooms near trees & porch corners
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    for (const [mx, mz, sc] of [
      [-4.3, 2.6, 1.0],
      [-4.1, 2.9, 0.7],
      [6.1, -1.5, 1.1],
      [2.35, 2.8, 0.85],
      [-2.8, -2.5, 0.95],
    ]) {
      const mush = new THREE.Group();
      const mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.16, 8), stemMat);
      mStem.position.y = 0.08;
      const mCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.11, 10), capMat);
      mCap.position.y = 0.18;
      mush.add(mStem, mCap);
      mush.position.set(mx, -0.06, mz);
      mush.scale.setScalar(sc);
      this.scene.add(mush);
    }

    // Extra Mossy Boulders + Fallen Hollow Timber Log (right foreground edge)
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9 });
    for (const [bx, bz, sx, sy, sz] of [
      [-4.4, -0.6, 0.75, 0.42, 0.65],
      [4.95, 3.65, 0.85, 0.36, 0.68],
      [-1.8, -3.5, 0.9, 0.45, 0.72],
    ]) {
      const bld = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), boulderMat);
      bld.position.set(bx, 0.06, bz);
      bld.scale.set(sx, sy, sz);
      bld.castShadow = true;
      bld.receiveShadow = true;
      this.scene.add(bld);
    }

    const fallenLog = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.1, 10), trunkMat);
    fallenLog.rotation.z = Math.PI / 2;
    fallenLog.rotation.y = 0.35;
    fallenLog.position.set(3.2, 0.06, 5.2);
    fallenLog.castShadow = true;
    this.scene.add(fallenLog);

    // Rustic Split-Rail Wooden Fence along back-left & rear clearing border
    for (const [fx, fz, ry] of [
      [-4.6, -2.4, 0.12],
      [-4.8, -0.6, 0.05],
      [3.8, -4.4, 1.52],
    ]) {
      const fSeg = new THREE.Group();
      for (const px of [-0.8, 0.8]) {
        const fPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.1), this.darkWoodMat);
        fPost.position.set(px, 0.34, 0);
        fPost.castShadow = true;
        fSeg.add(fPost);
      }
      for (const ryY of [0.26, 0.54]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.06), trunkMat);
        rail.position.set(0, ryY, 0);
        fSeg.add(rail);
      }
      fSeg.position.set(fx, -0.06, fz);
      fSeg.rotation.y = Math.PI / 2 + ry;
      this.scene.add(fSeg);
    }
  }

  _setupButterflies() {
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const wingGeo = new THREE.PlaneGeometry(0.14, 0.18);
    const configs = [
      { cx: -2.6, cy: 3.8, cz: 3.2, rad: 0.65, speed: 1.4, phase: 0 },
      { cx: 4.8, cy: 3.1, cz: 0.9, rad: 0.65, speed: 1.7, phase: 2.3 },
    ];
    for (const cfg of configs) {
      const g = new THREE.Group();
      const leftW = new THREE.Mesh(wingGeo, wingMat);
      leftW.position.x = -0.07;
      const rightW = new THREE.Mesh(wingGeo, wingMat);
      rightW.position.x = 0.07;
      g.add(leftW, rightW);
      g.position.set(cfg.cx, cfg.cy, cfg.cz);
      this.scene.add(g);
      this.butterflies.push({ group: g, leftW, rightW, ...cfg });
    }
  }

  _setupDust() {
    this.dustGroups = [[], []];
    const dustGeo = new THREE.DodecahedronGeometry(0.082, 0);
    const dustMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.3,
    });
    const rand = seededRand(42);

    // Room A bounds inside Wing 1 open floor; Room B bounds inside Wing 2 open floor
    const bounds = [
      { xMin: -1.2, xSpan: 2.65, zMin: -1.15, zSpan: 3.0 },
      { xMin: 2.4, xSpan: 1.65, zMin: -1.65, zSpan: 1.4 },
    ];

    for (let roomIdx = 0; roomIdx < 2; roomIdx++) {
      const b = bounds[roomIdx];
      for (let k = 0; k < 26; k++) {
        const rx = b.xMin + rand() * b.xSpan;
        const rz = b.zMin + rand() * b.zSpan;
        const scale = 0.65 + rand() * 0.65;
        const mesh = new THREE.Mesh(dustGeo, dustMat);
        mesh.position.set(rx, FLOOR_Y + 0.09 * scale, rz);
        mesh.rotation.set(rand() * Math.PI, rand() * Math.PI, 0);
        mesh.scale.setScalar(scale);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.dustGroups[roomIdx].push({
          mesh,
          basePos: new THREE.Vector3(rx, FLOOR_Y + 0.09 * scale, rz),
          baseScale: scale,
        });
      }
    }
  }

  _setupRobot() {
    this.robotGroup = new THREE.Group();
    this.robotBody = new THREE.Group();
    this.robotGroup.add(this.robotBody);

    const chassis = new THREE.Mesh(
      new RoundedBoxGeometry(0.96, 0.46, 0.7, 4, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.65 })
    );
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.robotBody.add(chassis);

    const podMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
    for (const px of [-0.49, 0.49]) {
      const pod = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.24, 0.42, 2, 0.05), podMat);
      pod.position.set(px, 0.02, 0);
      pod.castShadow = true;
      this.robotBody.add(pod);
    }

    const topBar = new THREE.Mesh(
      new RoundedBoxGeometry(0.66, 0.07, 0.38, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.45 })
    );
    topBar.position.set(0, 0.24, 0);
    this.robotBody.add(topBar);

    const visor = new THREE.Mesh(
      new RoundedBoxGeometry(0.76, 0.22, 0.1, 3, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x0a0f1a, roughness: 0.15, metalness: 0.85 })
    );
    visor.position.set(0, 0.04, 0.32);
    this.robotBody.add(visor);

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
    });
    this.eyes = [];
    const eyeGeo = new THREE.SphereGeometry(0.058, 16, 16);
    for (const ex of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
      eye.position.set(ex, 0.04, 0.37);
      this.robotBody.add(eye);
      this.eyes.push({ mesh: eye, baseX: ex });
    }

    const wheelGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.1, 20);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.45 });
    const hubGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.11, 16);
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.5 });
    for (const wx of [-0.51, 0.51]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, -0.16, 0);
      wheel.castShadow = true;
      this.robotBody.add(wheel);

      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, -0.16, 0);
      this.robotBody.add(hub);
    }

    this.nozzleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.3,
      roughness: 0.35,
    });
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.12, 24), this.nozzleMat);
    nozzle.position.set(0, -0.27, 0);
    this.robotBody.add(nozzle);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.75 })
    );
    stem.position.set(0, 0.36, 0);
    this.robotBody.add(stem);

    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.3,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), this.beaconMat);
    beacon.position.set(0, 0.49, 0);
    this.robotBody.add(beacon);

    this.robotLight = new THREE.PointLight(0x38bdf8, 2.8, 4.5);
    this.robotLight.position.set(0, -0.2, 0);
    this.robotGroup.add(this.robotLight);

    this.suctionGroup = new THREE.Group();
    this.suctionGroup.visible = false;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 0.6, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    cone.position.y = -0.32;
    this.suctionGroup.add(cone);

    this.suctionRings = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.4, 0.022, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 })
      );
      ring.rotation.x = Math.PI / 2;
      this.suctionGroup.add(ring);
      this.suctionRings.push(ring);
    }
    this.robotGroup.add(this.suctionGroup);

    this.robotGroup.position.copy(ROBOT_HOME[0]);
    this.scene.add(this.robotGroup);
  }

  _setupSparklePool() {
    this.sparkleGroup = new THREE.Group();
    this.scene.add(this.sparkleGroup);
    this.sparkleGeo = new THREE.OctahedronGeometry(0.055, 0);
  }

  _spawnSparkles(roomIdx) {
    const home = ROBOT_HOME[roomIdx];
    for (let i = 0; i < 30; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.sparkleGeo, mat);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 1.7;
      mesh.position.set(home.x + (Math.random() - 0.5) * 1.0, FLOOR_Y + 0.14, home.z + (Math.random() - 0.5) * 0.9);
      this.sparkleGroup.add(mesh);
      this.sparkles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 1.6,
        vz: Math.sin(ang) * spd,
        life: 1.0,
      });
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 36), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(home.x, FLOOR_Y + 0.045, home.z);
    this.sparkleGroup.add(ring);
    this.shockwaves.push({ mesh: ring, mat: ringMat, life: 1.0 });
  }

  _applyRoomAppearance(roomIdx, isDirty) {
    const ch = this.chambers[roomIdx];
    if (isDirty) {
      ch.floorMat.color.setHex(0xd6b08c);
      ch.trimMat.color.setHex(0xfbbf24);
      ch.trimMat.emissive.setHex(0xf59e0b);
      ch.signMat.map = ch.texDirty;
    } else {
      ch.floorMat.color.setHex(0xffffff);
      ch.trimMat.color.setHex(0x34d399);
      ch.trimMat.emissive.setHex(0x10b981);
      ch.signMat.map = ch.texClean;
    }
    ch.signMat.needsUpdate = true;
  }

  setState(stateArr) {
    this.stepAnim = null;
    this.suctionGroup.visible = false;
    this.state = [...stateArr];
    const home = ROBOT_HOME[stateArr[0]];
    this.robotGroup.position.copy(home);
    this.robotBody.rotation.set(0, 0, 0);

    for (let i = 0; i < 2; i++) {
      const isDirty = stateArr[1 + i] === 1;
      this._applyRoomAppearance(i, isDirty);
      for (const d of this.dustGroups[i]) {
        d.mesh.visible = isDirty;
        d.mesh.position.copy(d.basePos);
        d.mesh.scale.setScalar(d.baseScale);
      }
    }
  }

  startStep(fromState, toState, action, durationSec = 0.65) {
    this.setState(fromState);
    const roomIdx = fromState[0];
    const wasDirty = fromState[1 + roomIdx] === 1;
    const isSuckingDust = action === "Suck" && wasDirty;
    this.stepAnim = {
      fromState: [...fromState],
      toState: [...toState],
      action,
      isSuckingDust,
      suckRoom: roomIdx,
      t: 0,
      duration: Math.max(0.18, durationSec),
    };
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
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
      const hits = this.raycaster.intersectObjects(this.clickTargets, false);
      const nextHover = hits.length > 0 ? hits[0].object.userData.roomIdx : -1;
      if (nextHover !== this.hoveredRoom) {
        this.hoveredRoom = nextHover;
        dom.style.cursor = nextHover >= 0 ? "pointer" : "grab";
        for (let i = 0; i < 2; i++) {
          this.chambers[i].floorMat.emissive.setHex(i === nextHover ? 0x1e293b : 0x000000);
          this.chambers[i].floorMat.emissiveIntensity = i === nextHover ? 0.28 : 0;
        }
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
      const hits = this.raycaster.intersectObjects(this.clickTargets, false);
      if (hits.length > 0) {
        this.onRoomClick(hits[0].object.userData.roomIdx);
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

    // Gently float Bill Cipher
    if (this.billCipher) {
      this.billCipher.position.y = 5.1 + Math.sin(elapsed * 2.1) * 0.18;
      this.billCipher.rotation.y = 0.55 + Math.sin(elapsed * 0.9) * 0.12;
    }

    for (const bf of this.butterflies) {
      const a = elapsed * bf.speed + bf.phase;
      bf.group.position.set(
        bf.cx + Math.cos(a) * bf.rad,
        bf.cy + Math.sin(a * 2.1) * 0.25,
        bf.cz + Math.sin(a) * bf.rad
      );
      bf.group.rotation.y = -a;
      const flap = Math.sin(elapsed * 16 + bf.phase) * 0.85;
      bf.leftW.rotation.y = flap;
      bf.rightW.rotation.y = -flap;
    }

    for (let i = 0; i < 2; i++) {
      if (!this.stepAnim || !this.stepAnim.isSuckingDust || this.stepAnim.suckRoom !== i) {
        for (const d of this.dustGroups[i]) {
          if (d.mesh.visible) d.mesh.rotation.y += dt * 0.45;
        }
      }
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.life -= dt * 1.4;
      if (sp.life <= 0) {
        this.sparkleGroup.remove(sp.mesh);
        sp.mat.dispose();
        this.sparkles.splice(i, 1);
      } else {
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.vy -= 2.5 * dt;
        sp.mesh.rotation.y += dt * 6;
        sp.mat.opacity = sp.life;
      }
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt * 1.6;
      if (sw.life <= 0) {
        this.sparkleGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const sc = 1 + (1 - sw.life) * 3.8;
        sw.mesh.scale.setScalar(sc);
        sw.mat.opacity = sw.life * 0.85;
      }
    }

    const blinkCycle = elapsed % 3.8;
    const blinkScale = blinkCycle > 3.66 ? 0.15 : 1.0;
    let glanceX = 0;
    let baseY = ROBOT_HOME[this.state[0]].y;

    if (this.stepAnim) {
      this.stepAnim.t += dt / this.stepAnim.duration;
      const t = Math.min(1, this.stepAnim.t);
      const eased = easeInOutCubic(t);
      const fromIdx = this.stepAnim.fromState[0];
      const toIdx = this.stepAnim.toState[0];

      if (fromIdx !== toIdx) {
        const u = fromIdx === 0 ? eased : 1 - eased;
        const pt = MOVE_CURVE.getPoint(u);
        const tang = MOVE_CURVE.getTangent(u);
        if (fromIdx === 1) tang.negate();

        this.robotGroup.position.copy(pt);
        baseY = pt.y;
        glanceX = Math.sign(tang.x) * 0.04;
        this.robotBody.rotation.z = -tang.x * 0.12;
        this.robotBody.rotation.x = tang.z * 0.12;
        this.robotBody.rotation.y = Math.sin(t * Math.PI) * (fromIdx === 0 ? -0.35 : 0.35);
      } else {
        this.robotGroup.position.copy(ROBOT_HOME[fromIdx]);
        baseY = ROBOT_HOME[fromIdx].y;
        this.robotBody.rotation.set(0, 0, 0);
      }

      const sucking = this.stepAnim.action === "Suck";
      this.suctionGroup.visible = sucking;
      if (sucking) {
        this.beaconMat.color.setHex(0x34d399);
        this.beaconMat.emissive.setHex(0x34d399);
        this.eyeMat.color.setHex(0x34d399);
        this.eyeMat.emissive.setHex(0x34d399);
        this.robotLight.color.setHex(0x34d399);
        this.robotLight.intensity = 4.2;
        this.nozzleMat.emissiveIntensity = 1.4;

        for (let r = 0; r < 4; r++) {
          const rt = (elapsed * 2.8 + r / 4) % 1;
          this.suctionRings[r].position.y = -0.34 + rt * 0.3;
          this.suctionRings[r].scale.setScalar(1.22 - rt * 0.72);
        }
        if (this.stepAnim.isSuckingDust) {
          const nozPos = this.robotGroup.position;
          const targetY = FLOOR_Y + 0.28;
          for (let idx = 0; idx < this.dustGroups[this.stepAnim.suckRoom].length; idx++) {
            const d = this.dustGroups[this.stepAnim.suckRoom][idx];
            const lt = Math.max(0, Math.min(1, eased * 1.25 - (idx % 5) * 0.05));
            const swirl = lt * Math.PI * 3.0 + idx;
            const curX = THREE.MathUtils.lerp(d.basePos.x, nozPos.x, lt) + Math.cos(swirl) * (1 - lt) * 0.22;
            const curZ = THREE.MathUtils.lerp(d.basePos.z, nozPos.z, lt) + Math.sin(swirl) * (1 - lt) * 0.22;
            const curY = THREE.MathUtils.lerp(d.basePos.y, targetY, Math.pow(lt, 1.4));
            d.mesh.position.set(curX, curY, curZ);
            d.mesh.scale.setScalar(Math.max(0.01, d.baseScale * (1 - lt)));
            d.mesh.rotation.y += dt * 12;
          }
        }
      }

      if (t >= 1) {
        const wasSuck = this.stepAnim.isSuckingDust;
        const suckRm = this.stepAnim.suckRoom;
        const nextSt = this.stepAnim.toState;
        this.setState(nextSt);
        if (wasSuck) this._spawnSparkles(suckRm);
      }
    } else {
      const hover = Math.sin(elapsed * 2.6) * 0.032;
      this.robotGroup.position.y = baseY + hover;
      this.robotBody.rotation.z = Math.sin(elapsed * 1.5) * 0.03;
      this.robotBody.rotation.x = Math.cos(elapsed * 1.2) * 0.025;
      this.robotBody.rotation.y = Math.sin(elapsed * 0.9) * 0.07;

      const curDirty = this.state[1 + this.state[0]] === 1;
      const bHex = curDirty ? 0xfbbf24 : 0x34d399;
      this.beaconMat.color.setHex(bHex);
      this.beaconMat.emissive.setHex(bHex);
      this.eyeMat.color.setHex(0x38bdf8);
      this.eyeMat.emissive.setHex(0x38bdf8);
      this.robotLight.color.setHex(0x38bdf8);
      this.robotLight.intensity = 2.8;
      this.nozzleMat.emissiveIntensity = 0.35;
    }

    for (const e of this.eyes) {
      e.mesh.scale.y = blinkScale;
      e.mesh.position.x = e.baseX + glanceX;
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
    for (const tex of this.textures) tex.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
