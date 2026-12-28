import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AssetLoader } from "/realistic/asset_loader.js";
import { StreetBuilder } from "/realistic/street_builder.js";
import { BuildingAssembler } from "/realistic/building_assembler.js";
import { StreetPropsBuilder } from "/realistic/street_props.js";

const GRID_6X6 = [
  [3, 3, 0, 0, 3, 3], // r=0: NW Apartment (2x2), NE Brick Shophouse (2x2)
  [3, 3, 0, 0, 3, 3], // r=1
  [0, 0, 0, 0, 0, 0], // r=2: East-West main street
  [1, 1, 0, 0, 1, 1], // r=3: Side street / alley
  [3, 3, 0, 0, 3, 3], // r=4: SW Corner Café (2x2), SE Pocket Park + Dumpster (2x2)
  [3, 3, 0, 0, 3, 3], // r=5
];

const CAM_PRESETS = {
  aerial: {
    pos: new THREE.Vector3(0.5, 31, 16.5),
    target: new THREE.Vector3(0, 0.5, -0.5),
  },
  eye: {
    pos: new THREE.Vector3(1.4, 1.7, 10.6),
    target: new THREE.Vector3(-0.8, 2.75, -5.8),
  },
  iso: {
    pos: new THREE.Vector3(19, 12.5, 21),
    target: new THREE.Vector3(0, 2.2, 0),
  },
};

const canvas = document.getElementById("viewport");
const loadingEl = document.getElementById("loading");
const loadingTextEl = document.getElementById("loading-text");
const loadingErrEl = document.getElementById("loading-err");
const spinnerEl = document.getElementById("spinner");
const fpsEl = document.getElementById("fps-readout");
const tileEl = document.getElementById("tile-readout");
const statsEl = document.getElementById("stats-readout");
const camButtons = Array.from(document.querySelectorAll(".hud-btn[data-cam]"));

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9d4df);
scene.fog = new THREE.FogExp2(0xc9d4df, 0.0068);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.15, 420);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 2.0;
controls.maxDistance = 95.0;

function setCameraPreset(name) {
  const preset = CAM_PRESETS[name] || CAM_PRESETS.aerial;
  camera.position.copy(preset.pos);
  controls.target.copy(preset.target);
  controls.update();
  camButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.cam === name));
}

camButtons.forEach((btn) => {
  btn.addEventListener("click", () => setCameraPreset(btn.dataset.cam));
});

const params = new URLSearchParams(window.location.search);
setCameraPreset(params.get("cam") || "eye");

// Daytime directional sunlight (warm-neutral sun, soft shadow map)
const sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
sun.position.set(22, 34, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 4;
sun.shadow.camera.far = 96;
sun.shadow.camera.left = -22;
sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
scene.add(sun);

const hemi = new THREE.HemisphereLight(0xcbe0f5, 0x6f6c62, 0.52);
scene.add(hemi);

const loader = new AssetLoader(renderer);
const streetBuilder = new StreetBuilder(loader);
const buildingAssembler = new BuildingAssembler(loader);
const propsBuilder = new StreetPropsBuilder(loader);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;

canvas.addEventListener("pointerdown", (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", (e) => {
  if (!downPos) return;
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (dist > 6 || streetBuilder.walkableHitMeshes.length === 0) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(streetBuilder.walkableHitMeshes, false);
  if (hits.length > 0) {
    const { r, c } = hits[0].object.userData;
    streetBuilder.highlightTile(r, c, GRID_6X6.length, GRID_6X6[0].length);
    tileEl.textContent = `(${r}, ${c})`;
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let frameCount = 0;
let lastFpsTime = performance.now();
let currentFps = 0;

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);

  frameCount++;
  const now = performance.now();
  if (now - lastFpsTime >= 500) {
    currentFps = Math.round((frameCount * 1000) / (now - lastFpsTime));
    frameCount = 0;
    lastFpsTime = now;
    fpsEl.textContent = `${currentFps} FPS`;
    const tris = renderer.info.render.triangles;
    statsEl.textContent = `Draw: ${renderer.info.render.calls} | Tri: ${(tris / 1000).toFixed(1)}k`;
    window.__STATS__ = {
      fps: currentFps,
      drawCalls: renderer.info.render.calls,
      triangles: tris,
    };
  }
}

window.__SET_CAM__ = setCameraPreset;
window.__SCENE_READY__ = false;
window.__SCENE_ERROR__ = null;

async function init() {
  try {
    loadingTextEl.textContent = "Đang tải HDRI bầu trời ban ngày…";
    const hdri = await loader.loadHDRI("/assets/hdri/daytime_sky_2k.hdr");
    scene.environment = hdri.envMap;
    scene.background = hdri.background;
    scene.backgroundBlurriness = 0.02;
    scene.environmentIntensity = 0.78;

    loadingTextEl.textContent = "Đang dựng mặt đường PBR, vỉa hè & cảnh nền…";
    scene.add(streetBuilder.build(GRID_6X6));

    loadingTextEl.textContent = "Đang lắp ghép các tòa nhà module & cửa hàng…";
    await buildingAssembler.preload();
    const aptNW = buildingAssembler.buildApartmentNW();
    aptNW.position.set(-8, aptNW.position.y, -8);
    scene.add(aptNW);

    const shopNE = buildingAssembler.buildShophouseNE();
    shopNE.position.set(8, shopNE.position.y, -8);
    scene.add(shopNE);

    const cafeSW = buildingAssembler.buildCafeSW();
    cafeSW.position.set(-8, cafeSW.position.y, 8);
    scene.add(cafeSW);

    loadingTextEl.textContent = "Đang bố trí cột điện, xe đỗ, cây xanh, robot & người…";
    scene.add(await propsBuilder.populate());

    // Render 2 warmup frames so textures & shadows settle before marking ready
    controls.update();
    renderer.render(scene, camera);
    renderer.render(scene, camera);

    window.__SCENE_READY__ = true;
    loadingEl.classList.add("hidden");
  } catch (err) {
    console.error("Preview 6x6 init failed:", err);
    window.__SCENE_ERROR__ = String(err && err.stack ? err.stack : err);
    spinnerEl.style.display = "none";
    loadingTextEl.textContent = "Lỗi tải tài nguyên phố mẫu 6×6";
    loadingErrEl.textContent = window.__SCENE_ERROR__;
  }
}

animate();
init();
