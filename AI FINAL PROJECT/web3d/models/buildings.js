import * as THREE from "three";
import { TILE_SIZE } from "/models/props.js";

const WALL_PALETTE = [0xe2e8f0, 0xfef3c7, 0xdbeafe, 0xfce7f3, 0xd1fae5, 0xfde68a];
const ROOF_PALETTE = [0xb91c1c, 0xc2410c, 0x334155, 0x0f766e, 0x7c2d12];
const ACCENT_PALETTE = [0x3b82f6, 0x10b981, 0xf59e0b, 0xec4899, 0x6366f1];

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function createApartment2x2(rng) {
  const grp = new THREE.Group();
  const w = TILE_SIZE * 1.72;
  const d = TILE_SIZE * 1.66;
  const h = 4.2 + rng() * 1.4;
  const wallColor = pick([0xe2e8f0, 0xcbd5e1, 0xf1f5f9, 0xdbeafe], rng);
  const trimColor = pick([0x334155, 0x1e293b, 0x0f766e], rng);

  // Concrete courtyard plinth
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 1.9, 0.14, TILE_SIZE * 1.9),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
  );
  base.position.y = 0.08;
  base.receiveShadow = true;
  grp.add(base);

  // Main tower
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.72 })
  );
  body.position.y = h / 2 + 0.14;
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  // Window bands per floor
  const floors = Math.max(3, Math.floor(h / 1.1));
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.32,
    roughness: 0.3,
  });
  for (let f = 1; f < floors; f++) {
    const wy = 0.4 + f * 1.0;
    if (wy > h - 0.3) break;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.3, d + 0.04), winMat);
    strip.position.y = wy;
    grp.add(strip);
  }

  // Front glass lobby (+Z)
  const lobby = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 0.85, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35 })
  );
  lobby.position.set(0, 0.56, d / 2 + 0.08);
  grp.add(lobby);

  // Rooftop parapet & utility unit
  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.12, 0.22, d + 0.12),
    new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.65 })
  );
  parapet.position.y = h + 0.22;
  const roofUnit = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.48, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 })
  );
  roofUnit.position.set(-0.35, h + 0.54, -0.2);
  roofUnit.castShadow = true;
  grp.add(parapet, roofUnit);

  return grp;
}

function createVilla2x2(rng) {
  const grp = new THREE.Group();
  const wallColor = pick([0xfef3c7, 0xf8fafc, 0xfde68a], rng);
  const roofColor = pick([0xb91c1c, 0xc2410c, 0x0f766e], rng);

  // Lawn + stone walkway
  const lawn = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 1.9, 0.12, TILE_SIZE * 1.9),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
  );
  lawn.position.y = 0.08;
  lawn.receiveShadow = true;
  grp.add(lawn);

  // Main 2-story house wing
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.85, 2.0),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 })
  );
  mainBody.position.set(-0.45, 1.05, -0.35);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  grp.add(mainBody);

  const mainRoof = new THREE.Mesh(
    new THREE.ConeGeometry(1.75, 0.95, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.68 })
  );
  mainRoof.position.set(-0.45, 2.42, -0.35);
  mainRoof.rotation.y = Math.PI / 4;
  mainRoof.castShadow = true;
  grp.add(mainRoof);

  // Side garage wing (+X)
  const garage = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 1.1, 1.45),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 })
  );
  garage.position.set(1.0, 0.68, 0.1);
  garage.castShadow = true;
  const garageDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.72, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 })
  );
  garageDoor.position.set(1.0, 0.5, 0.84);
  grp.add(garage, garageDoor);

  // Front porch & door (+Z)
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.78, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
  );
  door.position.set(-0.45, 0.52, 0.68);
  const shrub = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 })
  );
  shrub.position.set(-1.35, 0.36, 1.25);
  shrub.castShadow = true;
  grp.add(door, shrub);

  return grp;
}

function createTownhouse1x2(rng) {
  const grp = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 1.92, 0.12, TILE_SIZE * 0.92),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
  );
  base.position.y = 0.08;
  base.receiveShadow = true;
  grp.add(base);

  const roofCol = pick(ROOF_PALETTE, rng);
  for (const [idx, ox] of [[-0.9, 0], [0.9, 1]]) {
    const h = 1.65 + (idx < 0 ? 0.25 : 0);
    const col = WALL_PALETTE[(Math.floor(rng() * WALL_PALETTE.length) + ox) % WALL_PALETTE.length];
    const house = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, h, 1.45),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
    );
    house.position.set(idx, h / 2 + 0.12, -0.05);
    house.castShadow = true;
    house.receiveShadow = true;

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.26, 0.65, 4),
      new THREE.MeshStandardMaterial({ color: roofCol, roughness: 0.7 })
    );
    roof.position.set(idx, h + 0.44, -0.05);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.65, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 })
    );
    door.position.set(idx - 0.35, 0.45, 0.69);

    const win = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.35, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.3 })
    );
    win.position.set(idx + 0.3, 1.15, 0.69);

    grp.add(house, roof, door, win);
  }
  return grp;
}

function createMinimart1x2(rng) {
  const grp = new THREE.Group();
  const accent = pick(ACCENT_PALETTE, rng);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 1.92, 0.12, TILE_SIZE * 0.94),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 })
  );
  base.position.y = 0.08;
  base.receiveShadow = true;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 1.45, 1.48),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
  );
  body.position.set(0, 0.84, -0.05);
  body.castShadow = true;
  body.receiveShadow = true;

  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.34, 0.14),
    new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.45 })
  );
  signBoard.position.set(0, 1.42, 0.72);

  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(3.3, 0.12, 0.46),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 })
  );
  awning.position.set(0, 1.05, 0.82);
  awning.rotation.x = 0.25;

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.66, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.35 })
  );
  glass.position.set(0, 0.55, 0.71);

  grp.add(base, body, signBoard, awning, glass);
  return grp;
}

function createHouse1x1(rng) {
  const grp = new THREE.Group();
  const h = 1.25 + rng() * 0.55;
  const w = 1.42;
  const d = 1.42;
  const wallColor = pick(WALL_PALETTE, rng);
  const roofColor = pick(ROOF_PALETTE, rng);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 })
  );
  body.position.y = h / 2 + 0.08;
  body.castShadow = true;
  body.receiveShadow = true;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(1.12, 0.7, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.7 })
  );
  roof.position.y = h + 0.42;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.56, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
  );
  door.position.set(0, 0.36, d / 2 + 0.02);

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.28, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.3 })
  );
  win.position.set(0.38, h * 0.68, d / 2 + 0.02);

  grp.add(body, roof, door, win);
  return grp;
}

function createModern1x1(rng) {
  const grp = new THREE.Group();
  const h = 1.9 + rng() * 0.9;
  const w = 1.44;
  const d = 1.44;
  const wallColor = pick([0xe2e8f0, 0xcbd5e1, 0xdbeafe], rng);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.68 })
  );
  body.position.y = h / 2 + 0.08;
  body.castShadow = true;
  body.receiveShadow = true;

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.1),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
  );
  cap.position.y = h + 0.14;

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.04, 0.28, d + 0.04),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.35 })
  );
  win.position.y = h * 0.7;

  const balcony = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.12, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 })
  );
  balcony.position.set(0, h * 0.45, d / 2 + 0.12);

  grp.add(body, cap, win, balcony);
  return grp;
}

export const BUILDING_PREFABS = {
  apartment_2x2: { spanR: 2, spanC: 2, create: createApartment2x2 },
  villa_2x2: { spanR: 2, spanC: 2, create: createVilla2x2 },
  townhouse_1x2: { spanR: 1, spanC: 2, create: createTownhouse1x2 },
  minimart_1x2: { spanR: 1, spanC: 2, create: createMinimart1x2 },
  house_1x1: { spanR: 1, spanC: 1, create: createHouse1x1 },
  modern_1x1: { spanR: 1, spanC: 1, create: createModern1x1 },
};
