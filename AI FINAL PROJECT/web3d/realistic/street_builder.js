import * as THREE from "three";

export const REAL_TILE_SIZE = 4.0; // 1 tile = 4 meters

function createWeatheredRoadMarkingTexture({ type = "dash" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = type === "zebra" ? 512 : 256;
  canvas.height = type === "zebra" ? 512 : 256;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Base worn off-white paint (never pure bright white)
  ctx.fillStyle = "rgba(210, 206, 194, 0.86)";
  if (type === "dash") {
    ctx.fillRect(114, 18, 28, 92);
    ctx.fillRect(114, 148, 28, 92);
  } else if (type === "edge") {
    ctx.fillRect(16, 0, 14, 256);
    ctx.fillRect(226, 0, 14, 256);
  } else if (type === "zebra") {
    const stripes = 6;
    const step = canvas.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(i * step + 18, 96, step - 34, 320);
    }
  } else if (type === "stop") {
    ctx.fillRect(24, 196, 208, 30);
  }

  // Deterministic wear scratches & grime patches via destination-out
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 420; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const w = 2 + rand() * 14;
    const h = 2 + rand() * 10;
    ctx.fillStyle = `rgba(0,0,0,${0.18 + rand() * 0.55})`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPatchAlphaTexture(seedInit = 7) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 256, 256);

  let s = seedInit;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.filter = "blur(6px)";
  ctx.fillStyle = "rgba(215, 215, 215, 0.9)";
  ctx.beginPath();
  const cx = 128;
  const cy = 128;
  const pts = 14;
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rad = 70 + rand() * 34;
    const px = cx + Math.cos(a) * rad * 1.1;
    const py = cy + Math.sin(a) * rad * 0.85;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.filter = "none";

  // Subtle crack veins around repair edge
  ctx.strokeStyle = "rgba(180,180,180,0.45)";
  ctx.lineWidth = 2;
  for (let c = 0; c < 4; c++) {
    let x = cx + (rand() - 0.5) * 90;
    let y = cy + (rand() - 0.5) * 60;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rand() - 0.5) * 28;
      y += (rand() - 0.5) * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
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
      const lit = ((x * 7 + y * 13) % 5) === 0;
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

export class StreetBuilder {
  constructor(loader) {
    this.loader = loader;
    this.tileSize = REAL_TILE_SIZE;
    this.walkableHitMeshes = [];
    this.highlightMesh = null;
  }

  gridToWorld(r, c, rows, cols, y = 0) {
    const x = (c - cols / 2 + 0.5) * this.tileSize;
    const z = (r - rows / 2 + 0.5) * this.tileSize;
    return new THREE.Vector3(x, y, z);
  }

  build(grid) {
    const rows = grid.length;
    const cols = grid[0].length;
    const T = this.tileSize;
    const root = new THREE.Group();
    this.walkableHitMeshes = [];

    // Shared PBR Materials (all muted, physically grounded, CC0)
    const asphaltMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/asphalt_cracked",
      repeatX: 1,
      repeatY: 1,
      normalScale: 1.55,
      roughness: 0.94,
      colorTint: 0x5c5f62,
      envMapIntensity: 0.42,
    });
    const alleyMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/asphalt_cracked",
      repeatX: 1.15,
      repeatY: 1.15,
      normalScale: 1.35,
      roughness: 0.96,
      colorTint: 0x575754,
      envMapIntensity: 0.38,
    });
    const patchMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/asphalt_patch",
      repeatX: 1.1,
      repeatY: 1.1,
      normalScale: 1.15,
      roughness: 0.78,
      colorTint: 0x3b3d40,
      envMapIntensity: 0.55,
    });
    patchMat.alphaMap = createPatchAlphaTexture(19);
    patchMat.transparent = true;
    patchMat.opacity = 0.78;
    patchMat.depthWrite = false;
    patchMat.polygonOffset = true;
    patchMat.polygonOffsetFactor = -1;

    const sidewalkMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/sidewalk_paving",
      repeatX: 2.0,
      repeatY: 2.0,
      normalScale: 1.1,
      roughness: 0.88,
      colorTint: 0xd8d3c9,
      envMapIntensity: 0.45,
    });
    const curbMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/concrete_curb",
      repeatX: 1.5,
      repeatY: 0.35,
      normalScale: 0.9,
      roughness: 0.9,
      colorTint: 0xc8c3ba,
      envMapIntensity: 0.4,
    });
    const groundMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/ground_context",
      repeatX: 34,
      repeatY: 34,
      normalScale: 0.9,
      roughness: 0.98,
      colorTint: 0xadb19c,
      envMapIntensity: 0.35,
    });

    const dashTex = createWeatheredRoadMarkingTexture({ type: "dash" });
    const zebraTex = createWeatheredRoadMarkingTexture({ type: "zebra" });
    const stopTex = createWeatheredRoadMarkingTexture({ type: "stop" });
    const markMatDash = new THREE.MeshStandardMaterial({
      map: dashTex,
      transparent: true,
      roughness: 0.88,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const markMatZebra = markMatDash.clone();
    markMatZebra.map = zebraTex;
    const markMatStop = markMatDash.clone();
    markMatStop.map = stopTex;

    // 1. Wide surrounding terrain extending to horizon (NO black void!)
    const terrain = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), groundMat);
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.y = -0.05;
    terrain.receiveShadow = true;
    root.add(terrain);

    // Subtle extended asphalt continuation arms beyond the 6x6 edges for grounded street illusion
    const armGeoNS = new THREE.PlaneGeometry(T * 2, 110);
    const armMatExt = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/asphalt_cracked",
      repeatX: 2,
      repeatY: 27.5,
      normalScale: 1.5,
      roughness: 0.94,
      colorTint: 0x5c5f62,
      envMapIntensity: 0.42,
    });
    for (const zOff of [-67, 67]) {
      const ext = new THREE.Mesh(armGeoNS, armMatExt);
      ext.rotation.x = -Math.PI / 2;
      ext.position.set(0, -0.012, zOff);
      ext.receiveShadow = true;
      root.add(ext);
    }
    const armGeoEW = new THREE.PlaneGeometry(110, T * 2);
    const armMatEW = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/asphalt_cracked",
      repeatX: 27.5,
      repeatY: 2,
      normalScale: 1.45,
      roughness: 0.95,
      colorTint: 0x5a5c5d,
      envMapIntensity: 0.4,
    });
    for (const xOff of [-67, 67]) {
      const ext = new THREE.Mesh(armGeoEW, armMatEW);
      ext.rotation.x = -Math.PI / 2;
      ext.position.set(xOff, -0.015, 0);
      ext.receiveShadow = true;
      root.add(ext);
    }

    // 2. Distant muted city context skyline blocks (80-130m away, atmospheric backdrop)
    this._addDistantSkyline(root);

    // 3. Instanced Road Tiles & Sidewalk Slabs
    const roadGeo = new THREE.PlaneGeometry(T, T);
    roadGeo.rotateX(-Math.PI / 2);
    const hitGeo = new THREE.PlaneGeometry(T * 0.98, T * 0.98);
    hitGeo.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const curbTransforms = [];
    const sidewalkTransforms = [];
    const alleyDividerTransforms = [];
    const dummy = new THREE.Object3D();
    const markGeo = new THREE.PlaneGeometry(T, T);
    markGeo.rotateX(-Math.PI / 2);
    const alleyDividerMat = new THREE.MeshStandardMaterial({
      color: 0xe8c85a,
      roughness: 0.92,
      metalness: 0,
    });

    const isRoad = (rr, cc) => rr >= 0 && rr < rows && cc >= 0 && cc < cols && grid[rr][cc] !== 3;
    const isLot = (rr, cc) => rr >= 0 && rr < rows && cc >= 0 && cc < cols && grid[rr][cc] === 3;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        const p = this.gridToWorld(r, c, rows, cols, 0);

        if (cell === 3) {
          sidewalkTransforms.push({ x: p.x, y: 0.075, z: p.z });

          // Curbs on any side facing a road cell
          const edges = [
            { dr: -1, dc: 0, dx: 0, dz: -T / 2 + 0.11, ry: 0 },
            { dr: 1, dc: 0, dx: 0, dz: T / 2 - 0.11, ry: 0 },
            { dr: 0, dc: -1, dx: -T / 2 + 0.11, dz: 0, ry: Math.PI / 2 },
            { dr: 0, dc: 1, dx: T / 2 - 0.11, dz: 0, ry: Math.PI / 2 },
          ];
          for (const e of edges) {
            if (isRoad(r + e.dr, c + e.dc)) {
              curbTransforms.push({ x: p.x + e.dx, y: 0.085, z: p.z + e.dz, ry: e.ry });
            }
          }
          continue;
        }

        // Road / alley surface tile
        // Alley tiles get a small shoulder extension so narrow lanes read clearly
        // between buildings while staying aligned with the existing grid.
        const tile = new THREE.Mesh(roadGeo, cell === 1 ? alleyMat : asphaltMat);
        if (cell === 1) tile.scale.set(1.12, 1, 1.12);
        tile.position.set(p.x, 0, p.z);
        tile.receiveShadow = true;
        root.add(tile);

        // Clickable raycast tile (preserves grid interaction)
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.set(p.x, 0.02, p.z);
        hit.userData = { kind: "tile", r, c, cell };
        root.add(hit);
        this.walkableHitMeshes.push(hit);

        if (cell === 1) {
          const northSouth = isRoad(r - 1, c) && grid[r - 1][c] === 1 || isRoad(r + 1, c) && grid[r + 1][c] === 1;
          const eastWest = isRoad(r, c - 1) && grid[r][c - 1] === 1 || isRoad(r, c + 1) && grid[r][c + 1] === 1;
          // A short yellow dash on the centerline of every alley tile marks
          // the separation between the two travel directions.
          alleyDividerTransforms.push({ x: p.x, y: 0.025, z: p.z, vertical: northSouth || !eastWest });
        }

        // Road markings on main avenue (cols 2-3, rows 0-1 & 4-5) and intersection
        if (r === 1 && (c === 2 || c === 3)) {
          const zMesh = new THREE.Mesh(markGeo, markMatZebra);
          zMesh.position.set(p.x, 0.006, p.z + 0.35);
          zMesh.receiveShadow = true;
          root.add(zMesh);
        } else if (r === 4 && (c === 2 || c === 3)) {
          const zMesh = new THREE.Mesh(markGeo, markMatZebra);
          zMesh.position.set(p.x, 0.006, p.z - 0.35);
          zMesh.receiveShadow = true;
          root.add(zMesh);
        } else if ((r === 0 || r === 5) && c === 2) {
          // Center dashed line along right edge of col 2
          const dMesh = new THREE.Mesh(markGeo, markMatDash);
          dMesh.position.set(p.x + T / 2, 0.006, p.z);
          root.add(dMesh);
        } else if (r === 2 && (c === 1 || c === 4)) {
          const zMesh = new THREE.Mesh(markGeo, markMatZebra);
          zMesh.rotation.y = Math.PI / 2;
          zMesh.position.set(p.x + (c === 1 ? 0.35 : -0.35), 0.006, p.z);
          root.add(zMesh);
        }
        // Subtle stop bar on side street entering intersection
        if (r === 2 && c === 0) {
          const sMesh = new THREE.Mesh(markGeo, markMatStop);
          sMesh.rotation.y = Math.PI / 2;
          sMesh.position.set(p.x + 1.0, 0.006, p.z);
          root.add(sMesh);
        }
      }
    }

    const alleyDashGeo = new THREE.BoxGeometry(0.09, 0.025, 0.92);
    const alleyDashes = new THREE.InstancedMesh(alleyDashGeo, alleyDividerMat, alleyDividerTransforms.length);
    alleyDashes.receiveShadow = true;
    alleyDividerTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.vertical ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      alleyDashes.setMatrixAt(i, dummy.matrix);
    });
    alleyDashes.instanceMatrix.needsUpdate = true;
    root.add(alleyDashes);

    // Instanced sidewalk slabs (y = 0 to 0.15 m)
    const swGeo = new THREE.BoxGeometry(T, 0.15, T);
    const swInst = new THREE.InstancedMesh(swGeo, sidewalkMat, sidewalkTransforms.length);
    swInst.receiveShadow = true;
    swInst.castShadow = true;
    sidewalkTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      swInst.setMatrixAt(i, dummy.matrix);
    });
    swInst.instanceMatrix.needsUpdate = true;
    root.add(swInst);

    // Instanced raised concrete curbs (0.22 m wide, 0.17 m high)
    const curbGeo = new THREE.BoxGeometry(T, 0.17, 0.22);
    const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, curbTransforms.length);
    curbInst.receiveShadow = true;
    curbInst.castShadow = true;
    curbTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      curbInst.setMatrixAt(i, dummy.matrix);
    });
    curbInst.instanceMatrix.needsUpdate = true;
    root.add(curbInst);

    // Weathered asphalt repair patches across the road surface
    const patches = [
      { x: -2.1, z: -6.2, sx: 2.3, sz: 1.5, ry: 0.12 },
      { x: 1.6, z: -1.4, sx: 1.9, sz: 2.6, ry: -0.08 },
      { x: -5.8, z: -1.6, sx: 2.4, sz: 1.4, ry: 0.06 },
      { x: 6.4, z: 2.0, sx: 1.8, sz: 1.2, ry: -0.15 },
      { x: 1.8, z: 6.8, sx: 2.6, sz: 1.6, ry: 0.05 },
      { x: -2.6, z: 9.2, sx: 1.7, sz: 2.2, ry: 0.1 },
    ];
    const pGeo = new THREE.PlaneGeometry(1, 1);
    pGeo.rotateX(-Math.PI / 2);
    for (const pt of patches) {
      const pm = new THREE.Mesh(pGeo, patchMat);
      pm.position.set(pt.x, 0.008, pt.z);
      pm.scale.set(pt.sx, 1, pt.sz);
      pm.rotation.y = pt.ry;
      pm.receiveShadow = true;
      root.add(pm);
    }

    // Tile click highlight ring
    const hlGeo = new THREE.RingGeometry(1.55, 1.85, 4);
    hlGeo.rotateX(-Math.PI / 2);
    hlGeo.rotateY(Math.PI / 4);
    this.highlightMesh = new THREE.Mesh(
      hlGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.highlightMesh.visible = false;
    this.highlightMesh.position.y = 0.05;
    root.add(this.highlightMesh);

    return root;
  }

  highlightTile(r, c, rows, cols) {
    if (!this.highlightMesh) return;
    const p = this.gridToWorld(r, c, rows, cols, 0.05);
    this.highlightMesh.position.set(p.x, 0.05, p.z);
    this.highlightMesh.visible = true;
  }

  _addDistantSkyline(root) {
    const skylineMat = new THREE.MeshStandardMaterial({
      map: createSkylineTexture(),
      color: 0xc2cbd4,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const items = [];
    let s = 4201;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const dist = 96 + rand() * 56;
      const w = 11 + rand() * 14;
      const d = 11 + rand() * 14;
      const h = 5.5 + rand() * 10.5;
      items.push({ x: Math.cos(ang) * dist, z: Math.sin(ang) * dist, w, h, d, ry: rand() * 0.35 });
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
    inst.receiveShadow = false;
    inst.castShadow = false;
    root.add(inst);
  }
}
