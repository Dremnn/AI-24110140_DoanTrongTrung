import * as THREE from "three";
import { Tree } from "@dgreenheck/ez-tree";
import { packCityBlocks } from "/map_packer.js";
import { createTextBadge } from "/models/props.js";
import {
  cloneModuleByName,
  createInstancedFromObject,
  extractPrefixGroup,
  mergeObjectByMaterial,
  normalizeToHeight,
  wrapToHeight,
  wrapToLength,
} from "/realistic/asset_loader.js";

export const TILE_SIZE = 4.0; // 1 tile = 4 meters
export const CELL_OUTSIDE = 6;

export function isWalkableCell(cell) {
  return cell !== 3 && cell !== CELL_OUTSIDE;
}

function createWaterNormalTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const dx =
        Math.cos(u * 2 + Math.sin(v * 2) * 0.8) * 0.16 +
        Math.sin(u * 3 + v * 2) * 0.08 +
        Math.cos(v * 4 - u * 1) * 0.06;
      const dy =
        Math.cos(v * 2 + Math.sin(u * 2) * 0.8) * 0.16 +
        Math.sin(v * 3 - u * 2) * 0.08 +
        Math.cos(u * 4 + v * 1) * 0.06;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((dx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      img.data[idx + 2] = 248;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 7);
  return tex;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hashRand(seedInit) {
  let s = (seedInit >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createWeatheredRoadMarkingTexture(type = "dash") {
  const canvas = document.createElement("canvas");
  canvas.width = type === "zebra" ? 512 : 256;
  canvas.height = type === "zebra" ? 512 : 256;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "rgba(212, 208, 196, 0.86)";
  if (type === "dash") {
    ctx.fillRect(114, 18, 28, 92);
    ctx.fillRect(114, 148, 28, 92);
  } else if (type === "zebra") {
    const stripes = 6;
    const step = canvas.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(i * step + 18, 96, step - 34, 320);
    }
  } else if (type === "stop") {
    ctx.fillRect(24, 196, 208, 30);
  }

  const rand = hashRand(1337 + type.length * 97);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.18 + rand() * 0.55})`;
    ctx.fillRect(rand() * canvas.width, rand() * canvas.height, 2 + rand() * 14, 2 + rand() * 10);
  }
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPatchAlphaTexture(seedInit = 19) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 256, 256);

  const rand = hashRand(seedInit);
  ctx.filter = "blur(6px)";
  ctx.fillStyle = "rgba(215, 215, 215, 0.9)";
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rad = 70 + rand() * 34;
    const px = 128 + Math.cos(a) * rad * 1.1;
    const py = 128 + Math.sin(a) * rad * 0.85;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.filter = "none";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createMutedWallTexture({ baseHex = "#8b6956", isBrick = false } = {}) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const rand = hashRand(isBrick ? 771 : 313);
  if (isBrick) {
    const bh = 16;
    const bw = 32;
    for (let row = 0; row < size / bh; row++) {
      const offset = (row % 2) * (bw / 2);
      for (let col = -1; col <= size / bw; col++) {
        const shade = (rand() - 0.5) * 26;
        ctx.fillStyle = `rgba(${shade > 0 ? 185 : 30}, ${shade > 0 ? 130 : 20}, ${shade > 0 ? 110 : 18}, ${Math.abs(shade) / 140})`;
        ctx.fillRect(col * bw + offset + 1, row * bh + 1, bw - 2, bh - 2);
      }
      ctx.fillStyle = "rgba(42, 34, 30, 0.35)";
      ctx.fillRect(0, row * bh, size, 2);
    }
  } else {
    for (let i = 0; i < 650; i++) {
      const dark = rand() > 0.4;
      ctx.fillStyle = dark ? `rgba(38, 28, 22, ${rand() * 0.14})` : `rgba(180, 150, 128, ${rand() * 0.08})`;
      ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 24, 3 + rand() * 18);
    }
  }
  // Subtle base-of-wall weathering band
  const g = ctx.createLinearGradient(0, size * 0.72, 0, size);
  g.addColorStop(0, "rgba(28, 24, 22, 0)");
  g.addColorStop(1, "rgba(28, 24, 22, 0.34)");
  ctx.fillStyle = g;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createSkylineTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#a3adb6";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 14; y < 246; y += 22) {
    for (let x = 12; x < 244; x += 24) {
      const lit = (x * 7 + y * 13) % 5 === 0;
      ctx.fillStyle = lit ? "rgba(130, 146, 160, 0.55)" : "rgba(104, 114, 124, 0.5)";
      ctx.fillRect(x, y, 13, 12);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWeatheredHazardTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#484a4c";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(217, 138, 43, 0.72)";
  for (let i = -256; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 26, 0);
    ctx.lineTo(i - 230, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const rand = hashRand(909);
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = `rgba(38,40,42,${0.25 + rand() * 0.45})`;
    ctx.fillRect(rand() * 256, rand() * 256, 4 + rand() * 14, 4 + rand() * 14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createWeatheredSignTexture(title, subtitle = "", bgHex = "#34463b", textHex = "#ebe6d8") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 148);
  ctx.strokeStyle = "rgba(235, 230, 216, 0.45)";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 128);

  ctx.fillStyle = textHex;
  ctx.font = "bold 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 256, subtitle ? 58 : 76);

  if (subtitle) {
    ctx.font = "600 22px Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(235,230,216,0.78)";
    ctx.fillText(subtitle, 256, 106);
  }

  const rand = hashRand(title.length * 913);
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgba(30,28,24,${rand() * 0.14})`;
    ctx.fillRect(rand() * 512, rand() * 148, 4 + rand() * 18, 2 + rand() * 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createAwningMesh(width, depth = 1.05, primaryHex = "#5c342b", stripeHex = "#cfc8ba") {
  const grp = new THREE.Group();
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? primaryHex : stripeHex;
    ctx.fillRect(i * 32, 0, 32, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const clothMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const slope = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, depth), clothMat);
  slope.rotation.x = 0.34;
  slope.position.set(0, -0.18, depth / 2);
  grp.add(slope);

  const valance = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, 0.03), clothMat);
  valance.position.set(0, -0.46, depth - 0.05);
  grp.add(valance);
  return grp;
}

function createCatenaryCable(p1, p2, sag = 0.55, radius = 0.025) {
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
  const geo = new THREE.TubeGeometry(curve, 10, radius, 4, false);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.78, metalness: 0.35 });
  return new THREE.Mesh(geo, mat);
}

function createWallRun(gltfScene, moduleNames, bays = 2) {
  // Each Poly Haven modular wall is 3.0m wide x 3.0m tall, x in [-3, 0], facing +Z
  const grp = new THREE.Group();
  const totalW = bays * 3.0;
  for (let i = 0; i < bays; i++) {
    const names = moduleNames[i % moduleNames.length];
    const bayGrp = new THREE.Group();
    for (const nm of names) {
      const m = cloneModuleByName(gltfScene, nm, { resetPosition: true });
      if (m) bayGrp.add(m);
    }
    bayGrp.position.x = (i + 1) * 3.0 - totalW / 2;
    grp.add(bayGrp);
  }
  return grp;
}

function createWallRing(gltfScene, floorY, widthBays, depthBays, floorModules, { skipRear = true } = {}) {
  const grp = new THREE.Group();
  const halfW = (widthBays * 3.0) / 2;
  const halfD = (depthBays * 3.0) / 2;

  const sides = [
    { x: 0, z: halfD, ry: 0, bays: widthBays, mods: floorModules.south },
    { x: halfW, z: 0, ry: Math.PI / 2, bays: depthBays, mods: floorModules.east },
  ];
  if (!skipRear) {
    sides.push(
      { x: 0, z: -halfD, ry: Math.PI, bays: widthBays, mods: floorModules.north },
      { x: -halfW, z: 0, ry: -Math.PI / 2, bays: depthBays, mods: floorModules.west }
    );
  }
  for (const s of sides) {
    const wall = createWallRun(gltfScene, s.mods, s.bays);
    wall.position.set(s.x, floorY, s.z);
    wall.rotation.y = s.ry;
    grp.add(wall);
  }

  for (const [cx, cz, ry] of [
    [-halfW, halfD, 0],
    [halfW, halfD, Math.PI / 2],
    [halfW, -halfD, Math.PI],
    [-halfW, -halfD, -Math.PI / 2],
  ]) {
    const pier = cloneModuleByName(gltfScene, "wall_pier_corner_01", { resetPosition: true });
    if (pier) {
      pier.position.set(cx, floorY, cz);
      pier.rotation.y = ry;
      grp.add(pier);
    }
  }
  return grp;
}

function createSignboardMesh(title, subtitle, bgHex, w, h, x, y, z, ry = 0) {
  const grp = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.45 });
  const frontMat = new THREE.MeshStandardMaterial({
    map: createWeatheredSignTexture(title, subtitle, bgHex),
    roughness: 0.75,
    metalness: 0.08,
  });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), frameMat);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), frontMat);
  face.position.z = 0.056;
  grp.add(frame, face);
  grp.position.set(x, y, z);
  grp.rotation.y = ry;
  return grp;
}

function createEZTreePrototype(presetName, targetHeight, seed, branchLevels = 2, leafCount = 10) {
  const t = new Tree();
  t.loadPreset(presetName);
  t.options.seed = seed;
  if (t.options.branch) {
    t.options.branch.levels = branchLevels;
    if (t.options.branch.sections && typeof t.options.branch.sections === "object") {
      t.options.branch.sections = { 0: 6, 1: 4, 2: 3, 3: 2 };
    }
    if (t.options.branch.segments && typeof t.options.branch.segments === "object") {
      t.options.branch.segments = { 0: 5, 1: 4, 2: 3, 3: 3 };
    }
  }
  if (t.options.leaves && typeof leafCount === "number") {
    t.options.leaves.count = leafCount;
  }
  t.generate();
  t.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      // EZ-Tree's leaf onBeforeCompile omits instanceMatrix, which collapses instanced foliage to (0,0,0).
      // Replace leaf materials with a clean instancing-safe MeshStandardMaterial preserving the exact leaf texture.
      if (obj === t.leavesMesh && obj.material) {
        const src = obj.material;
        obj.material = new THREE.MeshStandardMaterial({
          map: src.map || null,
          alphaMap: src.alphaMap || null,
          color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
          alphaTest: src.alphaTest || 0.5,
          side: THREE.DoubleSide,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.45,
        });
      } else {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) m.envMapIntensity = 0.55;
        }
      }
    }
  });
  // Wrap in a unit-scale pivot BEFORE merging so invRoot does NOT undo the height normalization!
  const pivot = wrapToHeight(t, targetHeight, { groundY: 0, centerXZ: true });
  return mergeObjectByMaterial(pivot, { castShadow: true, receiveShadow: true });
}

export class RealisticCityBuilder {
  constructor(loader) {
    this.loader = loader;
    this.tileSize = TILE_SIZE;
    this.preloaded = false;
    this.hdri = null;
    this.prototypes = {};
    this.treePrototypes = [];
  }

  async preload() {
    if (this.preloaded) return;

    const [
      hdri,
      aptGltf,
      factoryGltf,
      shutterGltf,
      fireEscapeGltf,
      acGltf,
      poleGltf,
      lampGltf,
      manholeGltf,
      trashCanGltf,
      trashBagGltf,
      hydrantGltf,
      utilBoxGltf,
      barrierGltf,
      benchGltf,
      chalkGltf,
      coveredCarGltf,
      shrubGltf,
      priusGltf,
      yarisGltf,
      dumpsterGltf,
      robotGltf,
      pedManGltf,
      pedWomanGltf,
    ] = await Promise.all([
      this.loader.loadHDRI("/assets/hdri/daytime_sky_2k.hdr"),
      this.loader.loadGLTF("/assets/models/polyhaven/modular_urban_apartments_facade/modular_urban_apartments_facade_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/modular_factory_facade/modular_factory_facade_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/rollershutter_door/rollershutter_door_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/modular_fire_escape/modular_fire_escape_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/exterior_aircon_unit/exterior_aircon_unit_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/modular_electricity_poles/modular_electricity_poles_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/street_lamp_01/street_lamp_01_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/water_manhole_cover/water_manhole_cover_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/metal_trash_can/metal_trash_can_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/trashbag/trashbag_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/fire_hydrant/fire_hydrant_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/utility_box_01/utility_box_01_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/concrete_road_barrier/concrete_road_barrier_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/modular_street_seating/modular_street_seating_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/standing_chalkboard_01/standing_chalkboard_01_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/covered_car/covered_car_1k.gltf"),
      this.loader.loadGLTF("/assets/models/polyhaven/shrub_02/shrub_02_1k.gltf"),
      this.loader.loadGLTF("/assets/models/cars/toyota-prius.glb"),
      this.loader.loadGLTF("/assets/models/cars/toyota-yaris.glb"),
      this.loader.loadGLTF("/assets/models/entities/green-metal-dumpster.glb"),
      this.loader.loadGLTF("/assets/models/entities/sidewalk-delivery-robot.glb"),
      this.loader.loadGLTF("/assets/models/entities/walking-pedestrian-man.glb"),
      this.loader.loadGLTF("/assets/models/entities/walking-pedestrian-woman.glb"),
    ]);

    this.hdri = hdri;
    // Exposed for SceneEntities & roadblock builder
    this.robotGltf = robotGltf;
    this.trashCanGltf = trashCanGltf;
    this.trashBagGltf = trashBagGltf;
    this.priusGltf = priusGltf;
    this.yarisGltf = yarisGltf;
    this.dumpsterGltf = dumpsterGltf;
    this.barrierGltf = barrierGltf;
    this.pedManGltf = pedManGltf;
    this.pedWomanGltf = pedWomanGltf;

    this.materials = {
      asphalt: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/asphalt_cracked",
        repeatX: 1,
        repeatY: 1,
        normalScale: 1.5,
        roughness: 0.94,
        colorTint: 0x5c5f62,
        envMapIntensity: 0.42,
      }),
      alley: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/asphalt_cracked",
        repeatX: 1.2,
        repeatY: 1.2,
        normalScale: 1.35,
        roughness: 0.96,
        colorTint: 0x565552,
        envMapIntensity: 0.36,
      }),
      patch: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/asphalt_patch",
        repeatX: 1.1,
        repeatY: 1.1,
        normalScale: 1.15,
        roughness: 0.78,
        colorTint: 0x3b3d40,
        envMapIntensity: 0.55,
      }),
      sidewalk: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/sidewalk_paving",
        repeatX: 2.0,
        repeatY: 2.0,
        normalScale: 1.1,
        roughness: 0.88,
        colorTint: 0xd8d3c9,
        envMapIntensity: 0.45,
      }),
      curb: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/concrete_curb",
        repeatX: 1.5,
        repeatY: 0.35,
        normalScale: 0.9,
        roughness: 0.9,
        colorTint: 0xc8c3ba,
        envMapIntensity: 0.4,
      }),
      roof: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/roof_tiles",
        repeatX: 2.5,
        repeatY: 1.8,
        normalScale: 1.25,
        roughness: 0.86,
        colorTint: 0x9b7562,
        envMapIntensity: 0.45,
      }),
      concrete: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/concrete_curb",
        repeatX: 2,
        repeatY: 2,
        normalScale: 0.9,
        roughness: 0.9,
        colorTint: 0xbcb7ae,
        envMapIntensity: 0.4,
      }),
      ground: this.loader.loadPBRMaterial({
        basePath: "/assets/textures/ground_context",
        repeatX: 48,
        repeatY: 48,
        normalScale: 0.9,
        roughness: 0.98,
        colorTint: 0xadb19c,
        envMapIntensity: 0.35,
      }),
    };
    this.materials.patch.alphaMap = createPatchAlphaTexture(19);
    this.materials.patch.transparent = true;
    this.materials.patch.opacity = 0.78;
    this.materials.patch.depthWrite = false;
    this.materials.patch.polygonOffset = true;
    this.materials.patch.polygonOffsetFactor = -1;

    this._raw = {
      aptGltf,
      factoryGltf,
      shutterGltf,
      fireEscapeGltf,
      acGltf,
      poleGltf,
      lampGltf,
      manholeGltf,
      hydrantGltf,
      utilBoxGltf,
      benchGltf,
      chalkGltf,
      coveredCarGltf,
      shrubGltf,
      priusGltf,
      yarisGltf,
      dumpsterGltf,
      barrierGltf,
    };

    // Lightweight PBR materials for rear/interior walls — MUST be defined BEFORE building prototypes!
    this.materials.plasterWall = new THREE.MeshStandardMaterial({
      map: createMutedWallTexture({ baseHex: "#7b5c49", isBrick: false }),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    this.materials.brickWall = new THREE.MeshStandardMaterial({
      map: createMutedWallTexture({ baseHex: "#624338", isBrick: true }),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.24,
    });

    // Build merged low-draw-call building prototypes once
    this.prototypes = {
      apartment_2x2: mergeObjectByMaterial(this._buildApartmentProto(aptGltf.scene, fireEscapeGltf.scene, acGltf.scene, "CHUNG CƯ HÒA BÌNH", "Số 14 • Khu Phố Xanh", "#2e3d35")),
      apartment_brick_2x2: mergeObjectByMaterial(this._buildApartmentProto(factoryGltf.scene, fireEscapeGltf.scene, acGltf.scene, "NHÀ Ở AN BÌNH", "Khu Đô Thị Xanh", "#3f302a", true)),
      luxury_apt_2x2: mergeObjectByMaterial(this._buildLuxuryAptProto()),
      villa_2x2: mergeObjectByMaterial(this._buildVillaProto(aptGltf.scene, acGltf.scene)),
      minimart_1x2: mergeObjectByMaterial(this._buildRowShopProto(factoryGltf.scene, shutterGltf.scene, acGltf.scene, "TẠP HÓA MINH AN", "Nhu yếu phẩm 06h–22h", "#4a2c24", "#6b3328")),
      townhouse_1x2: mergeObjectByMaterial(this._buildRowHouseProto(aptGltf.scene, acGltf.scene)),
      house_1x1: mergeObjectByMaterial(this._buildSingleHouseProto(aptGltf.scene)),
      modern_1x1: mergeObjectByMaterial(this._buildSingleHouseProto(factoryGltf.scene, true)),
      lamp: mergeObjectByMaterial(wrapToHeight(lampGltf.scene.clone(true), 4.6, { groundY: 0, centerXZ: true })),
      manhole: mergeObjectByMaterial(wrapToHeight(manholeGltf.scene.clone(true), 0.04, { groundY: 0.005, centerXZ: true })),
      hydrant: mergeObjectByMaterial(wrapToHeight(hydrantGltf.scene.clone(true), 0.78, { groundY: 0, centerXZ: true })),
      utilBox: mergeObjectByMaterial(wrapToHeight(utilBoxGltf.scene.clone(true), 1.15, { groundY: 0, centerXZ: true })),
      bench: mergeObjectByMaterial(wrapToHeight(benchGltf.scene.clone(true), 0.85, { groundY: 0, centerXZ: true })),
      chalk: mergeObjectByMaterial(wrapToHeight(chalkGltf.scene.clone(true), 1.05, { groundY: 0, centerXZ: true })),
      shrub: mergeObjectByMaterial(wrapToHeight(shrubGltf.scene.clone(true), 0.88, { groundY: 0, centerXZ: true })),
      barrier: mergeObjectByMaterial(wrapToLength(barrierGltf.scene.clone(true), 2.8, { groundY: 0, alignLongestAxis: "x" })),
      dumpster: mergeObjectByMaterial(wrapToLength(dumpsterGltf.scene.clone(true), 2.2, { groundY: 0, alignLongestAxis: "x" })),
      prius: mergeObjectByMaterial(wrapToLength(priusGltf.scene.clone(true), 4.4, { groundY: 0, alignLongestAxis: "z" })),
      yaris: mergeObjectByMaterial(wrapToLength(yarisGltf.scene.clone(true), 3.95, { groundY: 0, alignLongestAxis: "z" })),
      coveredCar: mergeObjectByMaterial(wrapToLength(coveredCarGltf.scene.clone(true), 4.25, { groundY: 0, alignLongestAxis: "z" })),
      pole1: mergeObjectByMaterial(
        wrapToHeight(extractPrefixGroup(poleGltf.scene, "preset_01_", { centerXZ: true, groundY: 0 }), 6.8, {
          groundY: 0,
          centerXZ: true,
        })
      ),
      pole2: mergeObjectByMaterial(
        wrapToHeight(extractPrefixGroup(poleGltf.scene, "preset_02_", { centerXZ: true, groundY: 0 }), 6.8, {
          groundY: 0,
          centerXZ: true,
        })
      ),
    };

    // 4 unique botanical EZ-Tree prototypes rendered via InstancedMesh (~8 draw calls for 50+ trees!)
    this.treePrototypes = [
      createEZTreePrototype("Oak Medium", 8.6, 101, 2, 18),
      createEZTreePrototype("Ash Medium", 7.8, 207, 2, 18),
      createEZTreePrototype("Oak Small", 6.8, 311, 2, 14),
      createEZTreePrototype("Ash Small", 6.2, 419, 2, 14),
    ];

    this.preloaded = true;
  }

  _buildApartmentProto(gltfScene, fireEscapeScene, acScene, title, subtitle, signHex, isBrick = false) {
    const grp = new THREE.Group();
    const h = 9.0;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, h - 0.12, 5.9),
      isBrick ? this.materials.brickWall : this.materials.plasterWall
    );
    backing.position.set(-0.04, (h - 0.12) / 2, -0.04);
    grp.add(backing);

    const gMods = isBrick
      ? {
          south: [
            ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_standard_01"],
            ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_standard_01"],
          ],
          east: [
            ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_standard_01"],
            ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_standard_01"],
          ],
          north: [
            ["wall_standard_standard_01", "base_standard_standard_01"],
            ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_standard_01"],
          ],
          west: [
            ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_standard_01"],
            ["wall_standard_standard_01", "base_standard_standard_01"],
          ],
        }
      : {
          south: [
            ["wall_door_centered_small_02", "door_centered_small_02", "base_standard_01"],
            ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
          ],
          east: [
            ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_01"],
            ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_01"],
          ],
          north: [
            ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
            ["wall_standard_standard_01", "base_standard_01"],
          ],
          west: [
            ["wall_standard_standard_01", "base_standard_01"],
            ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
          ],
        };

    const uMods = isBrick
      ? {
          south: [
            ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
            ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
          ],
          east: [
            ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
            ["wall_window_centered_small_01", "window_centered_small_01", "crown_standard_standard_01"],
          ],
          north: [
            ["wall_window_centered_small_01", "window_centered_small_01"],
            ["wall_standard_standard_01"],
          ],
          west: [
            ["wall_standard_standard_01"],
            ["wall_window_centered_small_01", "window_centered_small_01"],
          ],
        }
      : {
          south: [
            ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
            ["wall_window_centered_double_02", "window_centered_double_02", "cornice_standard_standard_01"],
          ],
          east: [
            ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
            ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
          ],
          north: [
            ["wall_window_centered_small_02", "window_centered_small_02"],
            ["wall_window_centered_small_02", "window_centered_small_02"],
          ],
          west: [
            ["wall_window_centered_small_02", "window_centered_small_02"],
            ["wall_standard_standard_01"],
          ],
        };

    grp.add(createWallRing(gltfScene, 0, 2, 2, gMods));
    grp.add(createWallRing(gltfScene, 3.0, 2, 2, uMods));
    grp.add(createWallRing(gltfScene, 6.0, 2, 2, uMods));

    const slab = new THREE.Mesh(new THREE.BoxGeometry(6.18, 0.35, 6.18), this.materials.concrete);
    slab.position.y = h;
    grp.add(slab);
    for (const [px, pz, sx, sz] of [
      [0, 2.98, 6.24, 0.24],
      [0, -2.98, 6.24, 0.24],
      [2.98, 0, 0.24, 6.24],
      [-2.98, 0, 0.24, 6.24],
    ]) {
      const par = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.65, sz), this.materials.concrete);
      par.position.set(px, h + 0.42, pz);
      grp.add(par);
    }

    // Rooftop utility box & water tank
    const mech = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.0, 1.8), this.materials.concrete);
    mech.position.set(-1.3, h + 1.1, -1.2);
    grp.add(mech);
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 1.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x7b8084, roughness: 0.45, metalness: 0.68 })
    );
    tank.position.set(1.5, h + 1.05, -1.3);
    grp.add(tank);

    // Fire escape WITHOUT floating ladder_bottom or roof-protruding platform_railing
    const fe = extractPrefixGroup(fireEscapeScene, "modular_fire_escape_", {
      centerXZ: true,
      groundY: 0,
      excludeNames: ["modular_fire_escape_ladder_bottom", "modular_fire_escape_platform_railing"],
    });
    if (fe) {
      fe.position.set(3.26, 2.55, 0);
      fe.rotation.y = Math.PI / 2;
      fe.scale.set(0.82, 0.72, 0.6);
      grp.add(fe);
    }

    const ac1 = cloneModuleByName(acScene, "exterior_aircon_unit", { resetPosition: true });
    if (ac1) {
      ac1.position.set(-1.4, 3.25, 3.22);
      grp.add(ac1);
    }
    const ac2 = cloneModuleByName(acScene, "exterior_aircon_unit_rusted", { resetPosition: true });
    if (ac2) {
      ac2.position.set(1.5, 6.25, 3.22);
      grp.add(ac2);
    }

    const awning = createAwningMesh(2.3, 1.02, isBrick ? "#4b3830" : "#3a4d41", "#c9c3b6");
    awning.position.set(-1.55, 2.95, 3.02);
    grp.add(awning);
    grp.add(createSignboardMesh(title, subtitle, signHex, 2.9, 0.72, 1.38, 3.35, 3.16, 0));

    return grp;
  }

  _buildLuxuryAptProto() {
    // Chung cư cao cấp mô phỏng theo ảnh mẫu: thân trắng, đế & viền tầng xanh đậm, lõi thang máy vàng nổi bật ở giữa
    const grp = new THREE.Group();
    const w = 7.4;
    const d = 5.6;
    const baseH = 2.8;
    const towerH = 11.4;
    const totalH = baseH + towerH;

    const tealMat = new THREE.MeshStandardMaterial({ color: 0x1b525c, roughness: 0.72, metalness: 0.08 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f4, roughness: 0.65, metalness: 0.04 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf4d03f, roughness: 0.58, metalness: 0.05 });
    const roofCapMat = new THREE.MeshStandardMaterial({ color: 0xc86446, roughness: 0.78, metalness: 0.05 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x263c48, roughness: 0.18, metalness: 0.45 });
    const balconyMat = new THREE.MeshStandardMaterial({ color: 0xd4dde2, roughness: 0.72, metalness: 0.05 });

    // Đế 2 tầng màu xanh cổ vịt đậm
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w, baseH, d), tealMat);
    podium.position.y = baseH / 2;
    podium.castShadow = true;
    podium.receiveShadow = true;
    grp.add(podium);

    // Thân tháp chính màu trắng (tầng 3..9)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, towerH, d - 0.12), whiteMat);
    tower.position.y = baseH + towerH / 2;
    tower.castShadow = true;
    tower.receiveShadow = true;
    grp.add(tower);

    // Viền xanh ngang các tầng & viền mái trên cùng
    for (let f = 1; f <= 6; f++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.16, d - 0.04), tealMat);
      band.position.y = baseH + f * (towerH / 6.2);
      grp.add(band);
    }
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.55, d + 0.06), tealMat);
    topBand.position.y = totalH - 0.22;
    topBand.castShadow = true;
    grp.add(topBand);

    // Mái bằng sáng màu bên trong viền
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.14, d - 0.5), whiteMat);
    roofDeck.position.y = totalH + 0.05;
    grp.add(roofDeck);

    // Lõi thang máy / cầu thang màu vàng nổi bật ở chính giữa mặt trước & nhô lên mái
    const coreW = 1.65;
    const coreH = towerH + 1.15;
    const core = new THREE.Mesh(new THREE.BoxGeometry(coreW, coreH, d + 0.36), yellowMat);
    core.position.set(0, baseH + coreH / 2 - 0.1, 0.12);
    core.castShadow = true;
    core.receiveShadow = true;
    grp.add(core);

    const coreCap = new THREE.Mesh(new THREE.BoxGeometry(coreW + 0.16, 0.22, d + 0.5), roofCapMat);
    coreCap.position.set(0, baseH + coreH - 0.02, 0.12);
    grp.add(coreCap);

    // Ô cửa sổ ngang trên lõi vàng
    for (let f = 0; f < 5; f++) {
      const wy = baseH + 1.2 + f * 1.95;
      const win = new THREE.Mesh(new THREE.BoxGeometry(coreW * 0.68, 0.58, d + 0.42), glassMat);
      win.position.set(0, wy, 0.12);
      grp.add(win);
    }

    // Các cột ban công & cửa sổ kính hai bên cánh (mặt trước & mặt sau)
    const wingXs = [-2.95, -2.15, -1.35, 1.35, 2.15, 2.95];
    for (const wx of wingXs) {
      const baseWin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, d + 0.08), glassMat);
      baseWin.position.set(wx, baseH / 2 + 0.1, 0);
      grp.add(baseWin);

      const colWin = new THREE.Mesh(new THREE.BoxGeometry(0.48, towerH - 1.0, d + 0.04), glassMat);
      colWin.position.set(wx, baseH + towerH / 2 - 0.15, 0);
      grp.add(colWin);

      for (let f = 0; f < 5; f++) {
        const by = baseH + 0.9 + f * 1.9;
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, d + 0.24), balconyMat);
        bal.position.set(wx, by, 0);
        grp.add(bal);
      }
    }

    // Cửa sổ đầu hồi 2 bên hông
    for (const sz of [-1.2, 0, 1.2]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, towerH - 1.4, 0.65), glassMat);
      sideWin.position.set(0, baseH + towerH / 2 - 0.2, sz);
      grp.add(sideWin);
    }

    return grp;
  }

  _buildVillaProto(aptScene, acScene) {
    const grp = new THREE.Group();
    const h = 6.0;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, h - 0.12, 5.9),
      this.materials.plasterWall
    );
    backing.position.set(-0.04, (h - 0.12) / 2, -0.04);
    grp.add(backing);

    const gMods = {
      south: [
        ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_01"],
        ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
      ],
      east: [
        ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01", "base_standard_01"],
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
      ],
      west: [
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
        ["wall_standard_standard_01", "base_standard_01"],
      ],
    };
    const uMods = {
      south: [
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
      ],
      east: [
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
        ["wall_window_centered_small_02", "window_centered_small_02", "cornice_standard_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01"],
        ["wall_window_centered_small_02", "window_centered_small_02"],
      ],
      west: [
        ["wall_window_centered_small_02", "window_centered_small_02"],
        ["wall_standard_standard_01"],
      ],
    };
    grp.add(createWallRing(aptScene, 0, 2, 2, gMods));
    grp.add(createWallRing(aptScene, 3.0, 2, 2, uMods));

    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.65, 1.95, 4), this.materials.roof);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + 0.94;
    grp.add(roof);

    const ac = cloneModuleByName(acScene, "exterior_aircon_unit", { resetPosition: true });
    if (ac) {
      ac.position.set(3.22, 3.3, -1.2);
      ac.rotation.y = Math.PI / 2;
      grp.add(ac);
    }
    return grp;
  }

  _buildRowShopProto(facScene, shutterScene, acScene, title, subtitle, signHex, awningHex) {
    // 1x2 lot = 8m x 4m; footprint = 6.0m x 3.0m
    const grp = new THREE.Group();
    const h = 6.0;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, h - 0.12, 2.9),
      this.materials.brickWall
    );
    backing.position.set(-0.04, (h - 0.12) / 2, -0.04);
    grp.add(backing);

    const gMods = {
      south: [
        ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_standard_01"],
        ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01", "base_standard_standard_01"],
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_standard_01"],
      ],
      east: [["wall_standard_standard_01", "base_standard_standard_01"]],
      west: [["wall_window_centered_small_01", "window_centered_small_01", "base_standard_standard_01"]],
    };
    const uMods = {
      south: [
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01"],
        ["wall_standard_standard_01"],
      ],
      east: [["wall_standard_standard_01"]],
      west: [["wall_window_centered_small_01", "window_centered_small_01"]],
    };
    grp.add(createWallRing(facScene, 0, 2, 1, gMods));
    grp.add(createWallRing(facScene, 3.0, 2, 1, uMods));

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.24, 0.3, 3.24), this.materials.concrete);
    roof.position.y = h;
    grp.add(roof);
    const capGeo = new THREE.CylinderGeometry(0.1, 2.32, 1.45, 4);
    capGeo.rotateY(Math.PI / 4);
    const tileCap = new THREE.Mesh(capGeo, this.materials.roof);
    tileCap.scale.set(1.94, 1, 1.02);
    tileCap.position.y = h + 0.85;
    grp.add(tileCap);

    const shutter = cloneModuleByName(shutterScene, "rollershutter_door", { resetPosition: true });
    if (shutter) {
      shutter.position.set(1.5, 0, 1.54);
      shutter.scale.set(1.2, 0.96, 1.0);
      grp.add(shutter);
    }

    const awning = createAwningMesh(5.2, 1.05, awningHex, "#cfc8ba");
    awning.position.set(0, 2.95, 1.52);
    grp.add(awning);
    grp.add(createSignboardMesh(title, subtitle, signHex, 4.4, 0.82, 0, 3.45, 1.62, 0));

    const ac = cloneModuleByName(acScene, "exterior_aircon_unit_rusted", { resetPosition: true });
    if (ac) {
      ac.position.set(3.22, 3.45, 0);
      ac.rotation.y = Math.PI / 2;
      grp.add(ac);
    }
    return grp;
  }

  _buildRowHouseProto(aptScene, acScene) {
    const grp = new THREE.Group();
    const h = 6.0;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, h - 0.12, 2.9),
      this.materials.plasterWall
    );
    backing.position.set(-0.04, (h - 0.12) / 2, -0.04);
    grp.add(backing);

    const gMods = {
      south: [
        ["wall_door_centered_small_02", "door_centered_small_02", "base_standard_01"],
        ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
      ],
      north: [
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
        ["wall_standard_standard_01", "base_standard_01"],
      ],
      east: [["wall_standard_standard_01", "base_standard_01"]],
      west: [["wall_standard_standard_01", "base_standard_01"]],
    };
    const uMods = {
      south: [
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
        ["wall_window_centered_double_02", "window_centered_double_02", "cornice_standard_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01"],
        ["wall_window_centered_small_02", "window_centered_small_02"],
      ],
      east: [["wall_standard_standard_01"]],
      west: [["wall_standard_standard_01"]],
    };
    grp.add(createWallRing(aptScene, 0, 2, 1, gMods));
    grp.add(createWallRing(aptScene, 3.0, 2, 1, uMods));

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.24, 0.28, 3.24), this.materials.concrete);
    roof.position.y = h;
    grp.add(roof);
    const capGeo = new THREE.CylinderGeometry(0.1, 2.32, 1.45, 4);
    capGeo.rotateY(Math.PI / 4);
    const tileCap = new THREE.Mesh(capGeo, this.materials.roof);
    tileCap.scale.set(1.94, 1, 1.02);
    tileCap.position.y = h + 0.85;
    grp.add(tileCap);

    const ac = cloneModuleByName(acScene, "exterior_aircon_unit", { resetPosition: true });
    if (ac) {
      ac.position.set(-1.5, 3.25, 1.72);
      grp.add(ac);
    }
    return grp;
  }

  _buildSingleHouseProto(gltfScene, isBrick = false) {
    const grp = new THREE.Group();
    const h = 6.0;
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(2.92, h - 0.12, 2.92),
      isBrick ? this.materials.brickWall : this.materials.plasterWall
    );
    backing.position.set(-0.03, (h - 0.12) / 2, -0.03);
    grp.add(backing);

    const baseName = isBrick ? "base_standard_standard_01" : "base_standard_01";
    const gMods = {
      south: [["wall_door_centered_small_02", "door_centered_small_02", baseName]],
      north: [["wall_window_centered_small_01", "window_centered_small_01", baseName]],
      east: [["wall_window_centered_small_01", "window_centered_small_01", baseName]],
      west: [["wall_standard_standard_01", baseName]],
    };
    const uMods = {
      south: [["wall_window_centered_small_01", "window_centered_small_01", isBrick ? "crown_standard_standard_01" : "cornice_standard_standard_01"]],
      north: [["wall_standard_standard_01"]],
      east: [["wall_window_centered_small_01", "window_centered_small_01"]],
      west: [["wall_standard_standard_01"]],
    };
    grp.add(createWallRing(gltfScene, 0, 1, 1, gMods));
    grp.add(createWallRing(gltfScene, 3.0, 1, 1, uMods));

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.45, 4), this.materials.roof);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + 0.7;
    grp.add(roof);
    return grp;
  }

  gridToWorld(r, c, rows, cols, y = 0) {
    const x = (c - cols / 2 + 0.5) * this.tileSize;
    const z = (r - rows / 2 + 0.5) * this.tileSize;
    return new THREE.Vector3(x, y, z);
  }

  footprintToWorld(r, c, spanR, spanC, rows, cols, y = 0) {
    return this.gridToWorld(r + (spanR - 1) * 0.5, c + (spanC - 1) * 0.5, rows, cols, y);
  }

  createRoadblockMesh({ transparent = false } = {}) {
    const grp = new THREE.Group();
    if (this._raw?.barrierGltf) {
      const b = wrapToLength(this._raw.barrierGltf.scene.clone(true), 2.9, {
        groundY: 0,
        alignLongestAxis: "x",
      });
      if (transparent) {
        b.traverse((n) => {
          if (n.isMesh && n.material) {
            n.material = n.material.clone();
            n.material.transparent = true;
            n.material.opacity = 0.55;
          }
        });
      }
      grp.add(b);
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.9, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x9ca3af, transparent, opacity: transparent ? 0.55 : 1 })
      );
      box.position.y = 0.45;
      grp.add(box);
    }

    // Subtle reflective orange-white warning stripe across top edge for clear gameplay readability
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xc2410c,
      emissiveIntensity: 0.35,
      roughness: 0.5,
      transparent,
      opacity: transparent ? 0.6 : 0.95,
    });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.14, 0.34), stripeMat);
    strip.position.y = 0.94;
    grp.add(strip);
    return grp;
  }

  buildMap(mapData) {
    const grid = mapData.grid || [];
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const T = this.tileSize;
    const root = new THREE.Group();
    const walkableTiles = [];
    const chargerBeacons = [];
    const waterMeshes = [];
    const rng = hashRand(202607);

    const isActive = (rr, cc) =>
      rr >= 0 && rr < rows && cc >= 0 && cc < cols && grid[rr][cc] !== CELL_OUTSIDE;
    const isWalkable = (rr, cc) =>
      rr >= 0 && rr < rows && cc >= 0 && cc < cols && isWalkableCell(grid[rr][cc]);

    // Precompute active tile centers & per-row easternmost shoreline for conforming river & hill terrain
    const activeCenters = [];
    const rowEastMax = new Float32Array(rows).fill(-1e9);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === CELL_OUTSIDE) continue;
        const p = this.gridToWorld(r, c, rows, cols, 0);
        activeCenters.push(p.x, p.z);
        if (p.x > rowEastMax[r]) rowEastMax[r] = p.x;
      }
    }

    const riverCenterXAtZ = (z) => {
      const rFloat = z / T + rows / 2 - 0.5;
      const r0 = Math.max(0, Math.min(rows - 1, Math.floor(rFloat)));
      const r1 = Math.max(0, Math.min(rows - 1, Math.ceil(rFloat)));
      const t = rFloat - r0;
      const e0 = rowEastMax[r0] > -1e8 ? rowEastMax[r0] : 24;
      const e1 = rowEastMax[r1] > -1e8 ? rowEastMax[r1] : e0;
      return e0 * (1 - t) + e1 * t + 21.0 + Math.sin(z * 0.04) * 3.5;
    };
    const riverHalfWidth = 17.5;

    const minDistToCity = (x, z) => {
      let bestSq = 1e12;
      for (let i = 0; i < activeCenters.length; i += 2) {
        const dx = x - activeCenters[i];
        const dz = z - activeCenters[i + 1];
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) bestSq = dSq;
      }
      return Math.sqrt(bestSq);
    };

    const getTerrainY = (x, z) => {
      const dCity = minDistToCity(x, z);
      // Keep ground strictly beneath the city footprint so hills never clip roads or sidewalks
      if (dCity <= 4.1) return -0.14;

      const rcx = riverCenterXAtZ(z);
      const dRiver = Math.abs(x - rcx);
      const riverMask = 1.0 - smoothstep(riverHalfWidth - 4.0, riverHalfWidth + 6.0, dRiver);
      const shoreFade = smoothstep(4.1, 8.2, dCity);

      if (riverMask > 0.01) {
        const riverbed = -2.35 + Math.sin(x * 0.14 + z * 0.09) * 0.18;
        const bankRise =
          smoothstep(4.1, 14.0, dCity) *
          (1.6 + 2.4 * (0.5 + 0.5 * Math.sin(x * 0.045 + z * 0.035)));
        const dryY = -0.14 + bankRise;
        const blended = dryY * (1 - riverMask) + riverbed * riverMask;
        return -0.14 * (1 - shoreFade) + blended * shoreFade;
      }

      // Rolling green hills — tallest in NW/North cutout, gentler meadow in SW & far bank
      const nwBoost = x < -8 && z < 8 ? 1.45 : x > rcx ? 0.95 : 1.0;
      const hillWaves =
        (0.55 + 0.45 * Math.sin(x * 0.032 + 0.7) * Math.cos(z * 0.028 - 0.4)) * 7.8 +
        Math.sin(x * 0.07 - z * 0.055) * 2.1 +
        Math.cos(z * 0.048 + x * 0.022) * 1.6;
      const distRamp = smoothstep(4.1, 34.0, dCity);
      return -0.14 + Math.max(0.0, hillWaves * nwBoost) * distRamp;
    };

    // 1. Conforming Terrain (hills + riverbed + flat city bed — NO rectangular slab!)
    const terrainGeo = new THREE.PlaneGeometry(540, 540, 64, 64);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      tPos.setY(i, getTerrainY(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(terrainGeo, this.materials.ground);
    terrain.receiveShadow = true;
    root.add(terrain);

    // Subtle winding river water surface following the carved East/SE basin
    const waterNormal = createWaterNormalTexture();
    const waterGeo = new THREE.PlaneGeometry(78, 540, 12, 36);
    waterGeo.rotateX(-Math.PI / 2);
    const wPos = waterGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const localX = wPos.getX(i);
      const wz = wPos.getZ(i);
      wPos.setX(i, riverCenterXAtZ(wz) + localX * 0.68);
    }
    waterGeo.computeVertexNormals();
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x3b6d7c,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.11, 0.11),
      roughness: 0.24,
      metalness: 0.1,
      envMapIntensity: 0.95,
      transparent: true,
      opacity: 0.92,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = -0.58;
    water.receiveShadow = true;
    root.add(water);
    waterMeshes.push({ mesh: water, texture: waterNormal });

    const skylineRadius = Math.max(152, Math.hypot(rows, cols) * T * 0.62);
    this._addDistantSkyline(root, skylineRadius, 88);

    // 2. Bucket tiles for instancing (strictly skip CELL_OUTSIDE = 6)
    const roadMats = [];
    const alleyMats = [];
    const restrictedMats = [];
    const sidewalkMats = [];
    const curbMats = [];
    const embankmentMats = [];
    const zebraMats = [];
    const dashMats = [];
    const patchMats = [];
    const manholeMats = [];
    const barrierMats = [];

    const hitGeo = new THREE.PlaneGeometry(T * 0.98, T * 0.98);
    hitGeo.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const isWideRoadAt = (rr, cc) =>
      rr >= 0 && rr < rows && cc >= 0 && cc < cols && grid[rr][cc] === 0;

    // Detect central grand 2x2 intersection dynamically (for Eye-level cam, signs, poles)
    let interR = Math.floor(rows / 2) - 1;
    let interC = Math.floor(cols / 2) - 1;
    outer: for (let r = 2; r < rows - 3; r++) {
      for (let c = 2; c < cols - 3; c++) {
        if (
          isWideRoadAt(r, c) &&
          isWideRoadAt(r, c + 1) &&
          isWideRoadAt(r + 1, c) &&
          isWideRoadAt(r + 1, c + 1) &&
          isWideRoadAt(r - 1, c) &&
          isWideRoadAt(r - 1, c + 1) &&
          isWideRoadAt(r + 2, c) &&
          isWideRoadAt(r + 2, c + 1) &&
          isWideRoadAt(r, c - 1) &&
          isWideRoadAt(r + 1, c - 1) &&
          isWideRoadAt(r, c + 2) &&
          isWideRoadAt(r + 1, c + 2)
        ) {
          interR = r;
          interC = c;
          break outer;
        }
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        if (cell === CELL_OUTSIDE) continue;

        const p = this.gridToWorld(r, c, rows, cols, 0);
        const edges = [
          { dr: -1, dc: 0, dx: 0, dz: -T / 2 + 0.11, ry: 0, ex: 0, ez: -T / 2 + 0.14 },
          { dr: 1, dc: 0, dx: 0, dz: T / 2 - 0.11, ry: 0, ex: 0, ez: T / 2 - 0.14 },
          { dr: 0, dc: -1, dx: -T / 2 + 0.11, dz: 0, ry: Math.PI / 2, ex: -T / 2 + 0.14, ez: 0 },
          { dr: 0, dc: 1, dx: T / 2 - 0.11, dz: 0, ry: Math.PI / 2, ex: T / 2 - 0.14, ez: 0 },
        ];

        // Perimeter embankment wall along every edge facing OUTSIDE (6) or grid border
        for (const e of edges) {
          if (!isActive(r + e.dr, c + e.dc)) {
            embankmentMats.push({ x: p.x + e.ex, y: -0.26, z: p.z + e.ez, ry: e.ry });
          }
        }

        if (cell === 3) {
          sidewalkMats.push({ x: p.x, y: 0.075, z: p.z });
          for (const e of edges) {
            if (isWalkable(r + e.dr, c + e.dc)) {
              curbMats.push({ x: p.x + e.dx, y: 0.085, z: p.z + e.dz, ry: e.ry });
            }
          }
          continue;
        }

        // Clickable hit plane ONLY for walkable cells (0,1,2,4,5)
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.set(p.x, 0.03, p.z);
        hit.userData = { kind: "tile", r, c };
        root.add(hit);
        walkableTiles.push(hit);

        if (cell === 1) {
          alleyMats.push({ x: p.x, y: 0, z: p.z });
        } else if (cell === 2) {
          roadMats.push({ x: p.x, y: 0, z: p.z });
          restrictedMats.push({ x: p.x, y: 0.012, z: p.z });
          barrierMats.push({ x: p.x, y: 0, z: p.z - 1.35, ry: 0, sx: 0.72, sy: 0.72, sz: 0.72 });
        } else {
          roadMats.push({ x: p.x, y: 0, z: p.z });
        }

        if (cell === 0) {
          // Algorithmic crosswalks around detected central 2x2 intersection
          const isZebraH = (r === interR - 1 || r === interR + 2) && (c === interC || c === interC + 1);
          const isZebraV = (c === interC - 1 || c === interC + 2) && (r === interR || r === interR + 1);
          if (isZebraH) {
            zebraMats.push({ x: p.x, y: 0.008, z: p.z, ry: 0 });
          } else if (isZebraV) {
            zebraMats.push({ x: p.x, y: 0.008, z: p.z, ry: Math.PI / 2 });
          } else if (
            r === interR &&
            c !== interC &&
            c !== interC + 1 &&
            isWideRoadAt(r + 1, c) &&
            c % 2 === 0
          ) {
            dashMats.push({ x: p.x, y: 0.008, z: p.z + T / 2, ry: Math.PI / 2 });
          } else if (
            c === interC &&
            r !== interR &&
            r !== interR + 1 &&
            isWideRoadAt(r, c + 1) &&
            r % 2 === 0
          ) {
            dashMats.push({ x: p.x + T / 2, y: 0.008, z: p.z, ry: 0 });
          }

          // Sparse organic patches & cast-iron manhole covers
          if (rng() < 0.13 && !isZebraH && !isZebraV) {
            patchMats.push({
              x: p.x + (rng() - 0.5) * 1.4,
              y: 0.009,
              z: p.z + (rng() - 0.5) * 1.4,
              ry: (rng() - 0.5) * 0.4,
              sx: 1.8 + rng() * 1.1,
              sz: 1.3 + rng() * 1.1,
            });
          }
          if ((r === interR || r === interR + 1 || c === interC || c === interC + 1) && (r + c) % 5 === 0) {
            manholeMats.push({ x: p.x + 0.65, y: 0.005, z: p.z - 0.55, ry: rng() * Math.PI });
          }
        } else if (cell === 4) {
          const pad = new THREE.Mesh(
            new THREE.BoxGeometry(T * 0.96, 0.06, T * 0.96),
            new THREE.MeshStandardMaterial({ color: 0x355e3b, roughness: 0.85 })
          );
          pad.position.set(p.x, 0.015, p.z);
          pad.receiveShadow = true;
          root.add(pad);

          const dump = this.prototypes.dumpster.clone(true);
          dump.position.set(p.x - 0.4, 0.04, p.z - 0.7);
          root.add(dump);

          const badge = createTextBadge("DEPOT", "rgba(22,101,52,0.94)", "#dcfce7", [3.6, 1.18]);
          badge.position.set(p.x, 3.6, p.z);
          root.add(badge);
        } else if (cell === 5) {
          const pad = new THREE.Mesh(
            new THREE.BoxGeometry(T * 0.96, 0.06, T * 0.96),
            new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.75 })
          );
          pad.position.set(p.x, 0.015, p.z);
          pad.receiveShadow = true;
          root.add(pad);

          const cab = new THREE.Mesh(
            new THREE.BoxGeometry(0.72, 2.05, 0.56),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 })
          );
          cab.position.set(p.x + 1.0, 1.05, p.z - 0.95);
          cab.castShadow = true;
          root.add(cab);

          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 12, 12),
            new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.3 })
          );
          beacon.position.set(p.x + 1.0, 2.35, p.z - 0.95);
          root.add(beacon);
          chargerBeacons.push(beacon);

          const ring = new THREE.Mesh(
            new THREE.RingGeometry(1.1, 1.48, 28),
            new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(p.x, 0.065, p.z);
          root.add(ring);

          const badge = createTextBadge("⚡ SẠC", "rgba(14,116,144,0.94)", "#cffafe", [3.2, 1.08]);
          badge.position.set(p.x, 3.85, p.z);
          root.add(badge);
        }
      }
    }

    const addInstPlane = (geo, mat, list, castShadow = false) => {
      if (!list.length) return;
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.receiveShadow = true;
      inst.castShadow = castShadow;
      const dummy = new THREE.Object3D();
      list.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.ry || 0, 0);
        dummy.scale.set(t.sx || 1, t.sy || 1, t.sz || 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      root.add(inst);
    };

    const planeGeo = new THREE.PlaneGeometry(T, T);
    planeGeo.rotateX(-Math.PI / 2);
    addInstPlane(planeGeo, this.materials.asphalt, roadMats);
    addInstPlane(planeGeo, this.materials.alley, alleyMats);

    const hazardMat = new THREE.MeshStandardMaterial({
      map: createWeatheredHazardTexture(),
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    addInstPlane(planeGeo, hazardMat, restrictedMats);

    const swGeo = new THREE.BoxGeometry(T, 0.15, T);
    addInstPlane(swGeo, this.materials.sidewalk, sidewalkMats, false);

    const curbGeo = new THREE.BoxGeometry(T, 0.17, 0.22);
    addInstPlane(curbGeo, this.materials.curb, curbMats, false);

    const embankGeo = new THREE.BoxGeometry(T, 0.84, 0.28);
    addInstPlane(embankGeo, this.materials.concrete, embankmentMats, false);

    const markZebraMat = new THREE.MeshStandardMaterial({
      map: createWeatheredRoadMarkingTexture("zebra"),
      transparent: true,
      roughness: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const markDashMat = markZebraMat.clone();
    markDashMat.map = createWeatheredRoadMarkingTexture("dash");

    addInstPlane(planeGeo, markZebraMat, zebraMats);
    addInstPlane(planeGeo, markDashMat, dashMats);

    const patchGeo = new THREE.PlaneGeometry(1, 1);
    patchGeo.rotateX(-Math.PI / 2);
    addInstPlane(patchGeo, this.materials.patch, patchMats);

    // 3. Buildings, Parks & Trees via existing packCityBlocks() (skips cell === 6!)
    const placements = packCityBlocks(mapData);
    const buckets = {
      apartment_2x2: [],
      apartment_brick_2x2: [],
      luxury_apt_2x2: [],
      villa_2x2: [],
      minimart_1x2: [],
      townhouse_1x2: [],
      house_1x1: [],
      modern_1x1: [],
    };
    const treeBuckets = [[], [], [], []];
    const shrubMats = [];
    const benchMats = [];
    const lawnMats = [];

    for (const pl of placements) {
      if (grid[pl.r]?.[pl.c] === CELL_OUTSIDE) continue;
      const wp = this.footprintToWorld(pl.r, pl.c, pl.spanR, pl.spanC, rows, cols, 0.15);
      if (pl.prefab === "apartment_2x2") {
        const key = (pl.r + pl.c) % 2 === 0 ? "apartment_2x2" : "apartment_brick_2x2";
        buckets[key].push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "luxury_apt_2x2") {
        buckets.luxury_apt_2x2.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "villa_2x2") {
        buckets.villa_2x2.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "minimart_1x2") {
        buckets.minimart_1x2.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "townhouse_1x2") {
        buckets.townhouse_1x2.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "house_1x1") {
        buckets.house_1x1.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "modern_1x1") {
        buckets.modern_1x1.push({ x: wp.x, y: 0.15, z: wp.z, ry: pl.rot });
      } else if (pl.prefab === "park_2x2") {
        lawnMats.push({ x: wp.x, y: 0.16, z: wp.z, sx: 1.9, sz: 1.9 });
        treeBuckets[(pl.r + pl.c) % 2].push({ x: wp.x - 1.6, y: 0.16, z: wp.z - 1.5, ry: rng() * Math.PI * 2, sx: 1.0, sy: 1.0, sz: 1.0 });
        treeBuckets[2 + ((pl.r + pl.c) % 2)].push({ x: wp.x + 1.8, y: 0.16, z: wp.z + 1.5, ry: rng() * Math.PI * 2, sx: 0.92, sy: 0.92, sz: 0.92 });
        benchMats.push({ x: wp.x + 1.1, y: 0.16, z: wp.z - 2.0, ry: pl.rot });
        shrubMats.push({ x: wp.x - 2.2, y: 0.16, z: wp.z + 1.9, ry: rng() * 6, sx: 1.0, sy: 0.95, sz: 1.0 });
      } else if (pl.prefab === "grass_1x1") {
        lawnMats.push({ x: wp.x, y: 0.16, z: wp.z, sx: 1.0, sz: 1.0 });
      } else if (pl.prefab === "pine_tall") {
        treeBuckets[0].push({ x: wp.x, y: 0.15, z: wp.z, ry: rng() * Math.PI * 2, sx: 0.95, sy: 1.08, sz: 0.95 });
      } else if (pl.prefab === "oak_wide") {
        treeBuckets[1].push({ x: wp.x, y: 0.15, z: wp.z, ry: rng() * Math.PI * 2, sx: 1.0, sy: 0.98, sz: 1.0 });
      } else if (pl.prefab === "tree_small") {
        treeBuckets[2 + (pl.r % 2)].push({ x: wp.x, y: 0.15, z: wp.z, ry: rng() * Math.PI * 2, sx: 0.9, sy: 0.9, sz: 0.9 });
      } else if (pl.prefab === "bush_cluster") {
        shrubMats.push({ x: wp.x, y: 0.15, z: wp.z, ry: rng() * 6, sx: 1.2, sy: 1.0, sz: 1.2 });
      }
    }

    // Add background trees on rolling hills & riverbanks split into 4 frustum-cullable quadrants (no shadow pass cost!)
    const hillTreeRng = hashRand(9871);
    const hillQuadBuckets = Array.from({ length: 4 }, () => [[], [], [], []]);
    for (let i = 0; i < 140; i++) {
      const hx = (hillTreeRng() - 0.5) * 210;
      const hz = (hillTreeRng() - 0.5) * 210;
      const dCity = minDistToCity(hx, hz);
      if (dCity < 7.5 || dCity > 95) continue;
      const hy = getTerrainY(hx, hz);
      if (hy < 0.05) continue; // Never place trees inside river water!
      const s = 0.85 + hillTreeRng() * 0.55;
      const q = (hx >= 0 ? 1 : 0) + (hz >= 0 ? 2 : 0);
      hillQuadBuckets[q][i % 4].push({ x: hx, y: hy - 0.08, z: hz, ry: hillTreeRng() * Math.PI * 2, sx: s, sy: s, sz: s });
    }

    for (const [key, list] of Object.entries(buckets)) {
      if (list.length > 0 && this.prototypes[key]) {
        root.add(createInstancedFromObject(this.prototypes[key], list, { castShadow: true, receiveShadow: true }));
      }
    }

    const lawnGeo = new THREE.BoxGeometry(T, 0.04, T);
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x4b5d3f, roughness: 0.96 });
    addInstPlane(lawnGeo, lawnMat, lawnMats);

    this.treePrototypes.forEach((proto, i) => {
      if (treeBuckets[i].length > 0) {
        root.add(createInstancedFromObject(proto, treeBuckets[i], { castShadow: true, receiveShadow: true }));
      }
      for (let q = 0; q < 4; q++) {
        const qList = hillQuadBuckets[q][i];
        if (qList.length > 0) {
          root.add(createInstancedFromObject(proto, qList, { castShadow: false, receiveShadow: false }));
        }
      }
    });

    // 4. Street furniture: lamps, poles + sagging wires, hydrants, utility boxes, traffic signs, parked cars
    const lampMats = [];
    const candidateLamps = [
      [interR - 1, interC - 1, 0],
      [interR - 1, interC + 2, Math.PI],
      [interR + 2, interC - 1, 0],
      [interR + 2, interC + 2, Math.PI],
    ];
    for (const [lr, lc, ry] of candidateLamps) {
      if (grid[lr]?.[lc] === 3) {
        const lp = this.gridToWorld(lr, lc, rows, cols, 0.15);
        lampMats.push({
          x: lp.x + (lc <= interC ? 1.35 : -1.35),
          y: 0.15,
          z: lp.z + (lr <= interR ? 1.35 : -1.35),
          ry,
        });
      }
    }
    // Add lamps along main avenues on sidewalk corners every ~4 tiles
    for (let r = 2; r < rows - 2; r += 4) {
      for (const lc of [interC - 1, interC + 2]) {
        if (grid[r]?.[lc] === 3 && Math.abs(r - interR) >= 3) {
          const lp = this.gridToWorld(r, lc, rows, cols, 0.15);
          lampMats.push({ x: lp.x + (lc < interC ? 1.35 : -1.35), y: 0.15, z: lp.z, ry: lc < interC ? 0 : Math.PI });
        }
      }
    }
    for (let c = 3; c < cols - 3; c += 5) {
      for (const lr of [interR - 1, interR + 2]) {
        if (grid[lr]?.[c] === 3 && Math.abs(c - interC) >= 3) {
          const lp = this.gridToWorld(lr, c, rows, cols, 0.15);
          lampMats.push({ x: lp.x, y: 0.15, z: lp.z + (lr < interR ? 1.35 : -1.35), ry: Math.PI / 2 });
        }
      }
    }

    const pole1Mats = [];
    const pole2Mats = [];
    const poleLineNS = [];
    for (let r = 3; r < rows - 3; r += 3) {
      const pc = interC - 1;
      if (grid[r]?.[pc] !== 3) continue;
      if (r === interR - 1 || r === interR + 2) continue;
      const pp = this.gridToWorld(r, pc, rows, cols, 0.15);
      const wx = pp.x + 1.45;
      const wz = pp.z;
      (poleLineNS.length % 2 === 0 ? pole1Mats : pole2Mats).push({ x: wx, y: 0.15, z: wz, ry: 0 });
      poleLineNS.push(new THREE.Vector3(wx, 0, wz));
    }
    for (let i = 0; i < poleLineNS.length - 1; i++) {
      const a = poleLineNS[i];
      const b = poleLineNS[i + 1];
      if (a.distanceTo(b) > 28) continue;
      for (const [dx, y, sag] of [[-0.36, 6.35, 0.52], [0.0, 6.45, 0.48], [0.36, 6.35, 0.52]]) {
        root.add(createCatenaryCable(new THREE.Vector3(a.x + dx, y, a.z), new THREE.Vector3(b.x + dx, y, b.z), sag));
      }
    }

    const hydrantMats = [];
    const utilMats = [];
    for (const [hr, hc] of [
      [interR - 1, interC + 3],
      [interR + 2, interC - 2],
      [interR - 5, interC + 2],
      [interR + 5, interC - 1],
    ]) {
      if (grid[hr]?.[hc] === 3) {
        const p = this.gridToWorld(hr, hc, rows, cols, 0.15);
        hydrantMats.push({ x: p.x + (hc <= interC ? 1.35 : -1.35), y: 0.15, z: p.z + (hr <= interR ? 1.35 : -1.35), ry: 0 });
      }
    }
    for (const [ur, uc] of [
      [interR - 2, interC - 1],
      [interR + 3, interC + 2],
    ]) {
      if (grid[ur]?.[uc] === 3) {
        const p = this.gridToWorld(ur, uc, rows, cols, 0.15);
        utilMats.push({ x: p.x + (uc <= interC ? 1.45 : -1.45), y: 0.15, z: p.z, ry: Math.PI / 2 });
      }
    }

    // Dynamic parked cars tucked along open cell === 3 edge bays bordering cell === 0 (never hardcoded, never on cell 6!)
    const occupiedStruct = new Set();
    for (const st of mapData.structures || []) {
      const sp = { apartment_2x2: [2, 2], villa_2x2: [2, 2], park_2x2: [2, 2], townhouse_1x2: [1, 2], minimart_1x2: [1, 2] }[st.prefab] || [1, 1];
      for (let rr = st.r; rr < st.r + sp[0]; rr++) {
        for (let cc = st.c; cc < st.c + sp[1]; cc++) occupiedStruct.add(`${rr},${cc}`);
      }
    }
    const priusMats = [];
    const yarisMats = [];
    const covMats = [];
    const parkSpots = [];
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        if (grid[r][c] !== 3 || occupiedStruct.has(`${r},${c}`)) continue;
        const nearRoadH = grid[r - 1]?.[c] === 0 || grid[r + 1]?.[c] === 0;
        const nearRoadV = grid[r]?.[c - 1] === 0 || grid[r]?.[c + 1] === 0;
        if (!nearRoadH && !nearRoadV) continue;
        if (parkSpots.some((ps) => Math.abs(ps.r - r) + Math.abs(ps.c - c) < 5)) continue;
        const wp = this.gridToWorld(r, c, rows, cols, 0.15);
        const ry = nearRoadH ? Math.PI / 2 : 0;
        parkSpots.push({ r, c, x: wp.x, y: 0.15, z: wp.z, ry });
        if (parkSpots.length >= 6) break;
      }
      if (parkSpots.length >= 6) break;
    }
    parkSpots.forEach((ps, i) => {
      const item = { x: ps.x, y: ps.y, z: ps.z, ry: ps.ry };
      if (i % 3 === 0) priusMats.push(item);
      else if (i % 3 === 1) yarisMats.push(item);
      else covMats.push(item);
    });

    root.add(createInstancedFromObject(this.prototypes.lamp, lampMats, { castShadow: true, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.pole1, pole1Mats, { castShadow: true, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.pole2, pole2Mats, { castShadow: true, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.manhole, manholeMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.hydrant, hydrantMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.utilBox, utilMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.bench, benchMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.shrub, shrubMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.barrier, barrierMats, { castShadow: false, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.prius, priusMats, { castShadow: true, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.yaris, yarisMats, { castShadow: true, receiveShadow: true }));
    root.add(createInstancedFromObject(this.prototypes.coveredCar, covMats, { castShadow: true, receiveShadow: true }));

    // PBR traffic signs at the central grand intersection
    const addTrafficSign = (r, c, dx, dz, ry, texFolder) => {
      if (grid[r]?.[c] !== 3) return;
      const p = this.gridToWorld(r, c, rows, cols, 0.15);
      const sg = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.04, 2.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x767a7e, roughness: 0.45, metalness: 0.78 })
      );
      pole.position.y = 1.3;
      const signMat = new THREE.MeshStandardMaterial({
        map: this.loader.loadTexture(`/assets/textures/${texFolder}/color.jpg`, { isColor: true }),
        normalMap: this.loader.loadTexture(`/assets/textures/${texFolder}/normal.jpg`),
        roughnessMap: this.loader.loadTexture(`/assets/textures/${texFolder}/roughness.jpg`),
        roughness: 0.42,
        metalness: 0.25,
      });
      const backMat = new THREE.MeshStandardMaterial({ color: 0x62666b, roughness: 0.6, metalness: 0.7 });
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.04), [
        backMat, backMat, backMat, backMat, signMat, backMat,
      ]);
      plate.position.set(0, 2.45, 0.03);
      sg.add(pole, plate);
      sg.position.set(p.x + dx, 0.15, p.z + dz);
      sg.rotation.y = ry;
      root.add(sg);
    };
    addTrafficSign(interR - 1, interC + 2, -1.45, 1.45, -Math.PI / 2, "sign_01");
    addTrafficSign(interR - 1, interC - 1, 1.45, 1.45, Math.PI / 2, "sign_02");

    const eyeCamTarget = this.gridToWorld(interR + 0.5, interC + 0.5, rows, cols, 0);
    return { group: root, walkableTiles, chargerBeacons, eyeCamTarget, waterMeshes };
  }

  _addDistantSkyline(root, minRadius = 152, spread = 88) {
    const skylineMat = new THREE.MeshStandardMaterial({
      map: createSkylineTexture(),
      color: 0xc2cbd4,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const items = [];
    const rand = hashRand(4201);
    for (let i = 0; i < 90; i++) {
      const ang = (i / 90) * Math.PI * 2 + (rand() - 0.5) * 0.06;
      const dist = minRadius + rand() * spread;
      items.push({
        x: Math.cos(ang) * dist,
        z: Math.sin(ang) * dist,
        w: 12 + rand() * 16,
        d: 12 + rand() * 16,
        h: 9 + rand() * 19,
        ry: rand() * 0.35,
      });
    }
    const inst = new THREE.InstancedMesh(geo, skylineMat, items.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.h / 2 - 0.05, it.z);
      dummy.rotation.set(0, it.ry, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const shade = 0.72 + (i % 5) * 0.04;
      col.setRGB(shade * 0.98, shade, shade * 1.03);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
  }
}
