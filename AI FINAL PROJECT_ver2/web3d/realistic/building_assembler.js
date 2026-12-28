import * as THREE from "three";
import { cloneModuleByName, extractPrefixGroup } from "/realistic/asset_loader.js";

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

  // Subtle grime & fading
  let s = title.length * 913;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = `rgba(30,28,24,${rand() * 0.14})`;
    ctx.fillRect(rand() * 512, rand() * 148, 4 + rand() * 18, 2 + rand() * 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createAwningMesh(width, depth = 1.15, primaryHex = "#5c342b", stripeHex = "#cfc8ba") {
  const grp = new THREE.Group();
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? primaryHex : stripeHex;
    ctx.fillRect(i * 32, 0, 32, 128);
  }
  ctx.fillStyle = "rgba(25,22,20,0.16)";
  ctx.fillRect(0, 0, 256, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const clothMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const slope = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, depth), clothMat);
  slope.rotation.x = 0.34;
  slope.position.set(0, -0.18, depth / 2);
  slope.castShadow = true;
  slope.receiveShadow = true;
  grp.add(slope);

  const valance = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, 0.03), clothMat);
  valance.position.set(0, -0.46, depth - 0.05);
  valance.castShadow = true;
  grp.add(valance);

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x35373a, roughness: 0.65, metalness: 0.7 });
  for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, depth * 0.92, 6), ironMat);
    brace.rotation.x = Math.PI / 2 - 0.18;
    brace.position.set(sx, -0.34, depth * 0.42);
    grp.add(brace);
  }
  return grp;
}

function createWallRun(rootGltf, moduleNames, bays = 2) {
  // Each Poly Haven modular wall is 3.0m wide x 3.0m tall, spanning x in [-3, 0], facing +Z
  const grp = new THREE.Group();
  const totalW = bays * 3.0;
  for (let i = 0; i < bays; i++) {
    const names = moduleNames[i % moduleNames.length];
    const bayGrp = new THREE.Group();
    for (const nm of names) {
      const m = cloneModuleByName(rootGltf, nm, { resetPosition: true });
      if (m) bayGrp.add(m);
    }
    bayGrp.position.x = (i + 1) * 3.0 - totalW / 2;
    grp.add(bayGrp);
  }
  return grp;
}

function createEnclosedBox(w, h, d, colorHex = 0x5c5852) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.95, metalness: 0.0 })
  );
  mesh.position.y = h / 2;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export class BuildingAssembler {
  constructor(loader) {
    this.loader = loader;
  }

  async preload() {
    this.aptGltf = await this.loader.loadGLTF(
      "/assets/models/polyhaven/modular_urban_apartments_facade/modular_urban_apartments_facade_1k.gltf"
    );
    this.factoryGltf = await this.loader.loadGLTF(
      "/assets/models/polyhaven/modular_factory_facade/modular_factory_facade_1k.gltf"
    );
    this.shutterGltf = await this.loader.loadGLTF(
      "/assets/models/polyhaven/rollershutter_door/rollershutter_door_1k.gltf"
    );
    this.fireEscapeGltf = await this.loader.loadGLTF(
      "/assets/models/polyhaven/modular_fire_escape/modular_fire_escape_1k.gltf"
    );
    this.acGltf = await this.loader.loadGLTF(
      "/assets/models/polyhaven/exterior_aircon_unit/exterior_aircon_unit_1k.gltf"
    );
    this.roofMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/roof_tiles",
      repeatX: 2.5,
      repeatY: 1.8,
      normalScale: 1.25,
      roughness: 0.86,
      colorTint: 0x9b7562,
      envMapIntensity: 0.45,
    });
    this.concreteMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/concrete_curb",
      repeatX: 2,
      repeatY: 2,
      normalScale: 0.9,
      roughness: 0.9,
      colorTint: 0xbcb7ae,
      envMapIntensity: 0.4,
    });
  }

  _addWallRing(buildingGrp, gltfScene, floorY, floorModules) {
    // 2x2 bay = 6.0m x 6.0m exterior shell with all 4 facades facing outward
    const half = 3.0;
    const sides = [
      { x: 0, z: half, ry: 0, mods: floorModules.south },
      { x: half, z: 0, ry: Math.PI / 2, mods: floorModules.east },
      { x: 0, z: -half, ry: Math.PI, mods: floorModules.north },
      { x: -half, z: 0, ry: -Math.PI / 2, mods: floorModules.west },
    ];
    for (const s of sides) {
      const wall = createWallRun(gltfScene, s.mods, 2);
      wall.position.set(s.x, floorY, s.z);
      wall.rotation.y = s.ry;
      buildingGrp.add(wall);
    }

    // Corner piers to seal seams
    for (const [cx, cz, ry] of [
      [-half, half, 0],
      [half, half, Math.PI / 2],
      [half, -half, Math.PI],
      [-half, -half, -Math.PI / 2],
    ]) {
      const pier = cloneModuleByName(gltfScene, "wall_pier_corner_01", { resetPosition: true });
      if (pier) {
        pier.position.set(cx, floorY, cz);
        pier.rotation.y = ry;
        buildingGrp.add(pier);
      }
    }
  }

  _addAcUnit(grp, x, y, z, ry = 0, rusted = false) {
    const nodeName = rusted ? "exterior_aircon_unit_rusted" : "exterior_aircon_unit";
    const ac = cloneModuleByName(this.acGltf.scene, nodeName, { resetPosition: true });
    if (!ac) return;
    ac.position.set(x, y, z);
    ac.rotation.y = ry;
    grp.add(ac);
  }

  _addSignboard(grp, title, subtitle, bgHex, w, h, x, y, z, ry = 0) {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.12),
      [
        new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.5 }),
        new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.5 }),
        new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.5 }),
        new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.5 }),
        new THREE.MeshStandardMaterial({
          map: createWeatheredSignTexture(title, subtitle, bgHex),
          roughness: 0.75,
          metalness: 0.08,
        }),
        new THREE.MeshStandardMaterial({ color: 0x383a3d, roughness: 0.7, metalness: 0.5 }),
      ]
    );
    board.position.set(x, y, z);
    board.rotation.y = ry;
    board.castShadow = true;
    grp.add(board);
  }

  // NW Corner: 3-story Urban Apartment (9.0m tall, 6.0m x 6.0m footprint inside 8m x 8m lot)
  buildApartmentNW() {
    const grp = new THREE.Group();
    const apt = this.aptGltf.scene;
    const h = 9.0;

    // Solid opaque backing box slightly inset so no holes through windows
    grp.add(createEnclosedBox(5.72, h - 0.15, 5.72, 0x3a3834));

    const groundMods = {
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
    const upperMods = {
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

    this._addWallRing(grp, apt, 0, groundMods);
    this._addWallRing(grp, apt, 3.0, upperMods);
    this._addWallRing(grp, apt, 6.0, upperMods);

    // Flat concrete roof slab & parapet
    const slab = new THREE.Mesh(new THREE.BoxGeometry(6.18, 0.35, 6.18), this.concreteMat);
    slab.position.y = h;
    slab.castShadow = true;
    slab.receiveShadow = true;
    grp.add(slab);

    for (const [px, pz, sx, sz] of [
      [0, 2.98, 6.24, 0.24],
      [0, -2.98, 6.24, 0.24],
      [2.98, 0, 0.24, 6.24],
      [-2.98, 0, 0.24, 6.24],
    ]) {
      const par = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.65, sz), this.concreteMat);
      par.position.set(px, h + 0.42, pz);
      par.castShadow = true;
      grp.add(par);
    }

    // Rooftop metal stairwell & water tank
    const mech = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.1, 1.8), this.concreteMat);
    mech.position.set(-1.3, h + 1.15, -1.2);
    mech.castShadow = true;
    grp.add(mech);
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 1.45, 16),
      new THREE.MeshStandardMaterial({ color: 0x7b8084, roughness: 0.45, metalness: 0.68 })
    );
    tank.position.set(1.5, h + 1.1, -1.4);
    tank.castShadow = true;
    grp.add(tank);

    // Real Poly Haven fire escape balcony on East facade (+X) facing the avenue
    // Exclude unattached modular_fire_escape_ladder_bottom node so nothing floats off the side
    const fe = extractPrefixGroup(this.fireEscapeGltf.scene, "modular_fire_escape_", {
      centerXZ: true,
      groundY: 0,
      excludeNames: ["modular_fire_escape_ladder_bottom"],
    });
    if (fe) {
      fe.position.set(3.32, 2.75, 0);
      fe.rotation.y = Math.PI / 2;
      fe.scale.set(0.84, 0.88, 0.62);
      grp.add(fe);
    }

    // Outdoor AC units mounted beneath windows
    this._addAcUnit(grp, -1.4, 3.25, 3.22, 0, false);
    this._addAcUnit(grp, 1.5, 6.25, 3.22, 0, true);
    this._addAcUnit(grp, 3.22, 3.25, -1.5, Math.PI / 2, true);
    this._addAcUnit(grp, 3.22, 6.25, 1.5, Math.PI / 2, false);

    // Subtle ground awning & signboard above main South entrance (clear separation)
    const awning = createAwningMesh(2.3, 1.05, "#3a4d41", "#c9c3b6");
    awning.position.set(-1.55, 2.95, 3.02);
    grp.add(awning);
    this._addSignboard(grp, "CHUNG CƯ HÒA BÌNH", "Số 14 • Khu Phố Xanh", "#2e3d35", 2.95, 0.74, 1.38, 3.35, 3.16, 0);

    // Base sits cleanly on sidewalk top (y = 0.15)
    grp.position.y = 0.15;
    return grp;
  }

  // NE Corner: 2-story Brick Shophouse / Grocery (6.0m tall + pitched clay tile roof)
  buildShophouseNE() {
    const grp = new THREE.Group();
    const fac = this.factoryGltf.scene;
    const h = 6.0;

    grp.add(createEnclosedBox(5.72, h - 0.12, 5.72, 0x3b3532));

    const groundMods = {
      south: [
        ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_01"],
        ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_01"],
      ],
      west: [
        ["wall_window_centered_large_01", "window_centered_large_01", "base_standard_01"],
        ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_01"],
      ],
      east: [
        ["wall_standard_standard_01", "base_standard_01"],
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01", "base_standard_01"],
        ["wall_standard_standard_01", "base_standard_01"],
      ],
    };
    const upperMods = {
      south: [
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
      ],
      west: [
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
        ["wall_window_centered_medium_01", "window_centered_medium_01", "crown_standard_standard_01"],
      ],
      east: [
        ["wall_window_centered_small_01", "window_centered_small_01"],
        ["wall_standard_standard_01"],
      ],
      north: [
        ["wall_standard_standard_01"],
        ["wall_standard_standard_01"],
      ],
    };

    this._addWallRing(grp, fac, 0, groundMods);
    this._addWallRing(grp, fac, 3.0, upperMods);

    // Pitched clay-tile roof (weathered terracotta)
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.65, 2.05, 4), this.roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + 1.0;
    roof.castShadow = true;
    roof.receiveShadow = true;
    grp.add(roof);

    // Real Poly Haven rollershutter door on West avenue storefront
    const shutter = cloneModuleByName(this.shutterGltf.scene, "rollershutter_door", { resetPosition: true });
    if (shutter) {
      shutter.position.set(-3.04, 0, 1.5);
      shutter.rotation.y = -Math.PI / 2;
      shutter.scale.set(1.25, 0.96, 1.0);
      grp.add(shutter);
    }

    // Weathered canvas awnings & shop signs on both street-facing facades
    const awningS = createAwningMesh(5.3, 1.15, "#6b3328", "#cfc8ba");
    awningS.position.set(0, 2.95, 3.02);
    grp.add(awningS);
    this._addSignboard(grp, "TẠP HÓA MINH AN", "Nhu yếu phẩm • Nước giải khát", "#4a2c24", 4.6, 0.85, 0, 3.45, 3.12, 0);

    const awningW = createAwningMesh(2.8, 1.0, "#3a4957", "#d0cbc0");
    awningW.position.set(-3.02, 2.95, 1.5);
    awningW.rotation.y = -Math.PI / 2;
    grp.add(awningW);
    this._addSignboard(grp, "MINH AN MART", "Mở cửa 06:00 – 22:00", "#2f3d48", 3.4, 0.78, -3.12, 3.42, 0, -Math.PI / 2);

    this._addAcUnit(grp, -3.22, 3.45, -1.65, -Math.PI / 2, true);
    this._addAcUnit(grp, 3.22, 3.35, 0.85, Math.PI / 2, false);

    grp.position.y = 0.15;
    return grp;
  }

  // SW Corner: 2-story Corner Café & Townhouse (muted plaster facade, pitched roof)
  buildCafeSW() {
    const grp = new THREE.Group();
    const apt = this.aptGltf.scene;
    const h = 6.0;

    grp.add(createEnclosedBox(5.72, h - 0.12, 5.72, 0x3b3833));

    const groundMods = {
      north: [
        ["wall_door_centered_large_01", "door_centered_large_01", "base_standard_01"],
        ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
      ],
      east: [
        ["wall_window_centered_double_01", "window_centered_double_01", "base_standard_01"],
        ["wall_door_centered_small_02", "door_centered_small_02", "base_standard_01"],
      ],
      south: [
        ["wall_standard_standard_01", "base_standard_01"],
        ["wall_window_centered_small_01", "window_centered_small_01", "base_standard_01"],
      ],
      west: [
        ["wall_standard_standard_01", "base_standard_01"],
        ["wall_standard_standard_01", "base_standard_01"],
      ],
    };
    const upperMods = {
      north: [
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
      ],
      east: [
        ["wall_window_centered_large_02", "window_centered_large_02", "cornice_standard_standard_01"],
        ["wall_window_centered_small_02", "window_centered_small_02", "cornice_standard_standard_01"],
      ],
      south: [
        ["wall_standard_standard_01"],
        ["wall_window_centered_small_02", "window_centered_small_02"],
      ],
      west: [
        ["wall_standard_standard_01"],
        ["wall_standard_standard_01"],
      ],
    };

    this._addWallRing(grp, apt, 0, groundMods);
    this._addWallRing(grp, apt, 3.0, upperMods);

    // Pitched roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.65, 1.9, 4), this.roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + 0.92;
    roof.castShadow = true;
    roof.receiveShadow = true;
    grp.add(roof);

    // Café awning & weathered wooden signboard facing North cross street
    const awningN = createAwningMesh(5.2, 1.15, "#3d4c3e", "#d3ccc0");
    awningN.position.set(0, 2.95, -3.02);
    awningN.rotation.y = Math.PI;
    grp.add(awningN);
    this._addSignboard(grp, "CÀ PHÊ PHỐ", "Rang xay truyền thống", "#2c382d", 3.6, 0.82, 0, 3.45, -3.12, Math.PI);

    this._addAcUnit(grp, 3.22, 3.3, -1.2, Math.PI / 2, false);
    this._addAcUnit(grp, -1.5, 3.3, -3.22, Math.PI, true);

    grp.position.y = 0.15;
    return grp;
  }
}
