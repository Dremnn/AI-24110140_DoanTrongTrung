import * as THREE from "three";
import { TILE_SIZE } from "/models/props.js";

function createPineTall(rng) {
  const grp = new THREE.Group();
  const scale = 0.9 + rng() * 0.28;

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.2, 0.85, 8),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
  );
  trunk.position.y = 0.48;
  trunk.castShadow = true;
  grp.add(trunk);

  const foliageColor = rng() < 0.5 ? 0x15803d : 0x166534;
  const mat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.85 });
  const tiers = [
    [0.72, 1.15, 1.15],
    [0.54, 0.95, 1.75],
    [0.36, 0.78, 2.28],
  ];
  for (const [r, h, y] of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat);
    cone.position.y = y;
    cone.castShadow = true;
    grp.add(cone);
  }
  grp.scale.setScalar(scale);
  return grp;
}

function createOakWide(rng) {
  const grp = new THREE.Group();
  const scale = 0.88 + rng() * 0.25;

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 0.95, 8),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.9 })
  );
  trunk.position.y = 0.52;
  trunk.castShadow = true;
  grp.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({
    color: rng() < 0.5 ? 0x16a34a : 0x22c55e,
    roughness: 0.85,
  });
  const puffs = [
    [0, 1.38, 0, 0.62],
    [-0.36, 1.24, 0.2, 0.44],
    [0.38, 1.28, -0.18, 0.42],
    [0.05, 1.68, 0.08, 0.42],
  ];
  for (const [x, y, z, rad] of puffs) {
    const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), leafMat);
    sphere.position.set(x, y, z);
    sphere.castShadow = true;
    grp.add(sphere);
  }
  grp.scale.setScalar(scale);
  return grp;
}

function createTreeSmall(rng) {
  const grp = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.14, 0.55, 7),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
  );
  trunk.position.y = 0.34;
  trunk.castShadow = true;

  const crown = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.5, 1),
    new THREE.MeshStandardMaterial({ color: rng() < 0.5 ? 0x22c55e : 0x4ade80, roughness: 0.85 })
  );
  crown.position.y = 0.92;
  crown.castShadow = true;
  grp.add(trunk, crown);
  return grp;
}

function createBushCluster(rng) {
  const grp = new THREE.Group();
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 });
  const spots = [
    [-0.32, 0.28, 0.22, 0.3],
    [0.28, 0.32, -0.18, 0.34],
    [0.05, 0.26, 0.3, 0.24],
    [-0.18, 0.24, -0.32, 0.25],
  ];
  for (const [x, y, z, r] of spots) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), bushMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    grp.add(m);
  }
  const flowerColors = [0xf43f5e, 0xfacc15, 0x38bdf8];
  const fMat = new THREE.MeshStandardMaterial({ color: flowerColors[Math.floor(rng() * flowerColors.length)] });
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), fMat);
    f.position.set((rng() - 0.5) * 0.8, 0.45, (rng() - 0.5) * 0.8);
    grp.add(f);
  }
  return grp;
}

function createPark2x2(rng) {
  const grp = new THREE.Group();
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_SIZE * 1.92, 0.14, TILE_SIZE * 1.92),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.92 })
  );
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  grp.add(pad);

  // Cross stone paths
  const pathMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE * 1.85, 0.04, 0.65), pathMat);
  p1.position.y = 0.16;
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.04, TILE_SIZE * 1.85), pathMat);
  p2.position.y = 0.16;
  grp.add(p1, p2);

  // Central fountain
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.7, 0.3, 14),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 })
  );
  basin.position.y = 0.28;
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 0.08, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35 })
  );
  water.position.y = 0.42;
  grp.add(basin, water);

  // Corner trees (mixed tall pine & oak)
  const cornerCoords = [
    [-1.25, -1.25, true],
    [1.25, -1.25, false],
    [-1.25, 1.25, false],
    [1.25, 1.25, true],
  ];
  for (const [cx, cz, isPine] of cornerCoords) {
    const t = isPine ? createPineTall(rng) : createTreeSmall(rng);
    t.position.set(cx, 0.08, cz);
    t.scale.multiplyScalar(0.85);
    grp.add(t);
  }

  // Park benches
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
  for (const [bx, bz, rot] of [[0, 1.05, 0], [1.05, 0, Math.PI / 2]]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.24), benchMat);
    bench.position.set(bx, 0.26, bz);
    bench.rotation.y = rot;
    grp.add(bench);
  }
  return grp;
}

export const NATURE_PREFABS = {
  park_2x2: { spanR: 2, spanC: 2, create: createPark2x2 },
  pine_tall: { spanR: 1, spanC: 1, create: createPineTall },
  oak_wide: { spanR: 1, spanC: 1, create: createOakWide },
  tree_small: { spanR: 1, spanC: 1, create: createTreeSmall },
  bush_cluster: { spanR: 1, spanC: 1, create: createBushCluster },
};
