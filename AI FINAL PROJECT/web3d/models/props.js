import * as THREE from "three";

export const TILE_SIZE = 2.0;

export function createHazardTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#451a03";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#f97316";
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 112, 128);
    ctx.lineTo(i - 128, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBarrierTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = "#ef4444";
  for (let i = -64; i < 192; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 16, 64);
    ctx.lineTo(i - 32, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTrafficCones() {
  const grp = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(0.16, 0.42, 8);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  for (const [dx, dz] of [[-0.65, -0.65], [0.65, 0.65]]) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(dx, 0.27, dz);
    cone.castShadow = true;
    grp.add(cone);
  }
  return grp;
}

export function createDepotYard() {
  const grp = new THREE.Group();
  const container = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.72, 0.78),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.45 })
  );
  container.position.set(-0.2, 0.42, -0.35);
  container.castShadow = true;

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.24, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.5 })
  );
  sign.position.set(-0.2, 0.95, -0.35);

  grp.add(container, sign);
  return grp;
}

export function createChargerStation() {
  const grp = new THREE.Group();
  const pillar = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 1.15, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 })
  );
  pillar.position.set(0.55, 0.63, -0.55);
  pillar.castShadow = true;

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.2 })
  );
  beacon.position.set(0.55, 1.32, -0.55);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.78, 24),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.08, 0);

  grp.add(pillar, beacon, ring);
  return { group: grp, beacon };
}

export function createRoadblock({ barrierTex, transparent = false } = {}) {
  const bodyMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    roughness: 0.6,
    transparent,
    opacity: transparent ? 0.55 : 1.0,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.8,
    transparent,
    opacity: transparent ? 0.55 : 1.0,
  });
  const grp = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.52, 0.22), bodyMat);
  board.position.y = 0.52;
  board.castShadow = !transparent;

  for (const lx of [-0.52, 0.52]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.48), legMat);
    leg.position.set(lx, 0.24, 0);
    grp.add(leg);
  }
  grp.add(board);
  return grp;
}

export function createStreetLamp() {
  const grp = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.9, 6), poleMat);
  pole.position.y = 0.98;
  pole.castShadow = true;

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.06), poleMat);
  arm.position.set(0.18, 1.9, 0);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.08, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 1.4,
    })
  );
  head.position.set(0.32, 1.84, 0);

  grp.add(pole, arm, head);
  return grp;
}

export function createZebraCrosswalk(horizontal = true) {
  const grp = new THREE.Group();
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.78 });
  const stripeGeo = new THREE.PlaneGeometry(horizontal ? 0.2 : 1.1, horizontal ? 1.1 : 0.2);
  for (let i = -1.5; i <= 1.5; i += 1) {
    const s = new THREE.Mesh(stripeGeo, stripeMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(horizontal ? i * 0.4 : 0, 0.068, horizontal ? 0 : i * 0.4);
    grp.add(s);
  }
  return grp;
}

export function createTextBadge(text, bgColor = "#0f172a", textColor = "#f8fafc", scale = [1.5, 0.52]) {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(6, 8, 180, 48, 18);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = "bold 28px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 96, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale[0], scale[1], 1);
  return sprite;
}
