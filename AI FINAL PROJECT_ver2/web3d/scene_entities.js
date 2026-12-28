import * as THREE from "three";
import { TILE_SIZE } from "/scene_city.js";
import { createTextBadge } from "/models/props.js";
import { wrapToHeight, wrapToLength } from "/realistic/asset_loader.js";

const PRIORITY_COLORS = {
  3: 0xef4444,
  2: 0xf59e0b,
  1: 0x10b981,
};

let cachedContactShadowTex = null;
function getContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, "rgba(10, 14, 18, 0.52)");
  grad.addColorStop(0.55, "rgba(10, 14, 18, 0.25)");
  grad.addColorStop(1, "rgba(10, 14, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedContactShadowTex = new THREE.CanvasTexture(canvas);
  return cachedContactShadowTex;
}

function createContactShadow(radiusX, radiusZ, y = 0.025) {
  const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  return mesh;
}

function lerpAngle(current, target, t) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

export class EntitiesManager {
  constructor(cityScene) {
    this.city = cityScene;
    this.group = cityScene.entitiesGroup;
    this.robots = new Map(); // id -> { group, cargoFill, beaconMesh, sensorRing, pulseRing, yaw, data }
    this.primaryRobotId = null;
    this.trashMeshes = new Map();
    this.agentMap = new Map(); // id -> { group, kind, patrol, yaw, patrolIdx, progress, speed }
    this.agentsGroup = new THREE.Group();
    this.ambientPedGroup = new THREE.Group();
    this.ambientPeds = [];
    this.mapAgents = [];
    this.simulationControlsAgents = false;
    this.blockedSet = new Set();
    this._currentRobotGrid = new Map(); // id -> "r,c"
    this.mapGrid = [];
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpPos = new THREE.Vector3();
  }

  _gridToWorldInto(r, c, y, out) {
    out.set(
      (c - this.city.cols / 2 + 0.5) * TILE_SIZE,
      y,
      (r - this.city.rows / 2 + 0.5) * TILE_SIZE
    );
    return out;
  }

  _disposeObject3D(root) {
    if (!root || root.userData?.sharedAsset) return;
    const children = [...root.children];
    for (const child of children) {
      root.remove(child);
      this._disposeObject3D(child);
    }
    if (root.geometry) {
      root.geometry.dispose();
    }
    if (root.material) {
      const mats = Array.isArray(root.material) ? root.material : [root.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat.map && mat.map !== cachedContactShadowTex) {
          mat.map.dispose();
        }
        mat.dispose();
      }
    }
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[group.children.length - 1];
      group.remove(child);
      this._disposeObject3D(child);
    }
  }

  buildFromMap(mapData) {
    this._clear();
    this.mapGrid = mapData.grid || [];
    this.group.add(this.agentsGroup);
    this.group.add(this.ambientPedGroup);

    const robotList = mapData.robots || [];
    robotList.forEach((rb, idx) => {
      const entry = this._createRobot(rb);
      entry.group.visible = idx === 0;
      this.robots.set(rb.id, entry);
      this._currentRobotGrid.set(rb.id, `${rb.start[0]},${rb.start[1]}`);
      if (idx === 0) this.primaryRobotId = rb.id;
    });

    this._createTrashBins(mapData.trash_points || []);
    this.mapAgents = mapData.dynamic_agents || [];
    this.setDynamicAgents(this.mapAgents);
    this._buildAmbientPedestrians(mapData);
  }

  setSimulationControlsAgents(active) {
    this.simulationControlsAgents = Boolean(active);
  }

  setRoadblocks(items) {
    const next = new Set();
    for (const item of items || []) {
      const r = Array.isArray(item) ? item[0] : item.r;
      const c = Array.isArray(item) ? item[1] : item.c;
      next.add(`${r},${c}`);
    }
    this.blockedSet = next;
  }

  _createRobot(robotData) {
    const grp = new THREE.Group();
    const accent = new THREE.Color(robotData.color || "#38bdf8");
    const cb = this.city.cityBuilder;

    if (cb?.robotGltf) {
      const model = wrapToHeight(cb.robotGltf.scene.clone(true), 1.55, {
        groundY: 0,
        centerXZ: true,
      });
      model.userData.sharedAsset = true;
      grp.add(model);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.2, 1.3),
        new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 })
      );
      fallback.position.y = 0.6;
      grp.add(fallback);
    }

    // Soft contact shadow so static baked shadow map keeps moving robots visually grounded
    grp.add(createContactShadow(1.05, 1.2, 0.02));

    const idRing = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.35, 36),
      new THREE.MeshBasicMaterial({
        color: accent,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    idRing.rotation.x = -Math.PI / 2;
    idRing.position.y = 0.05;
    grp.add(idRing);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.22, 12),
      new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.25 })
    );
    beacon.position.set(0, 1.72, 0);
    grp.add(beacon);

    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.5, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.35 })
    );
    fill.position.set(0, 0.9, -0.78);
    fill.scale.y = 0.01;
    fill.visible = false;
    grp.add(fill);

    const sensorRadius = (robotData.sensor_radius || 3) * TILE_SIZE;
    const sensorRing = new THREE.Mesh(
      new THREE.RingGeometry(sensorRadius - 0.24, sensorRadius, 56),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    sensorRing.rotation.x = -Math.PI / 2;
    sensorRing.position.y = 0.09;
    sensorRing.visible = false;
    grp.add(sensorRing);

    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.48, 36),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.1;
    pulseRing.visible = false;
    grp.add(pulseRing);

    const startWorld = this.city.gridToWorld(robotData.start[0], robotData.start[1], 0.04);
    grp.position.copy(startWorld);
    this.group.add(grp);

    return {
      group: grp,
      cargoFill: fill,
      beaconMesh: beacon,
      idRing,
      sensorRing,
      pulseRing,
      pulseTime: 0,
      yaw: 0,
      data: robotData,
    };
  }

  _createTrashBins(trashPoints) {
    const pickables = [];
    const cb = this.city.cityBuilder;

    for (const tp of trashPoints) {
      const grp = new THREE.Group();
      grp.userData = { trashId: tp.id };

      const cluster = new THREE.Group();
      if (cb?.trashCanGltf) {
        const can = wrapToHeight(cb.trashCanGltf.scene.clone(true), 1.05, {
          groundY: 0,
          centerXZ: true,
        });
        can.userData.sharedAsset = true;
        cluster.add(can);
      }
      if (cb?.trashBagGltf) {
        const bag = wrapToHeight(cb.trashBagGltf.scene.clone(true), 0.62, {
          groundY: 0,
          centerXZ: true,
        });
        bag.userData.sharedAsset = true;
        bag.position.set(0.68, 0, 0.25);
        cluster.add(bag);
      }
      if (cluster.children.length === 0) {
        const box = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.36, 0.9, 10),
          new THREE.MeshStandardMaterial({ color: PRIORITY_COLORS[tp.priority] || 0x10b981 })
        );
        box.position.y = 0.45;
        cluster.add(box);
      }
      cluster.traverse((n) => {
        n.userData = { trashId: tp.id };
      });
      grp.add(cluster);

      const color = PRIORITY_COLORS[tp.priority] || 0x10b981;
      const halo = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.3, 0),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.95 })
      );
      halo.position.y = 2.05;
      halo.userData = { trashId: tp.id };

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.12, 1.42, 28),
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;

      const badgeBg =
        tp.priority === 3
          ? "rgba(185,28,28,0.92)"
          : tp.priority === 2
            ? "rgba(180,83,9,0.92)"
            : "rgba(4,120,87,0.92)";
      const badge = createTextBadge(tp.id, badgeBg, "#f8fafc", [2.1, 0.72]);
      badge.position.y = 2.95;

      grp.add(halo, ring, badge);
      const pos = this.city.gridToWorld(tp.pos[0], tp.pos[1], 0);
      grp.position.copy(pos);
      this.group.add(grp);

      this.trashMeshes.set(tp.id, {
        group: grp,
        cluster,
        halo,
        ring,
        badge,
        baseColor: color,
        pos: tp.pos,
        gridKey: `${tp.pos[0]},${tp.pos[1]}`,
      });
      pickables.push(grp);
    }
    this.city.setTrashPickMeshes(pickables);
  }

  _buildAmbientPedestrians(mapData) {
    this._clearGroup(this.ambientPedGroup);
    this.ambientPeds = [];

    const grid = mapData.grid || [];
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const cb = this.city.cityBuilder;
    if (!cb?.pedManGltf && !cb?.pedWomanGltf) return;

    // Closed sidewalk & park strolling loops at y = 0.15m (keeps ambient walkers on sidewalks/crosswalks!)
    const candidateLoops = [
      // Central park plaza loop (sidewalk perimeter around park_2x2 r=12..13, c=14..17)
      [
        [12, 14, 0.15, -1.2, -1.2],
        [12, 17, 0.15, 1.2, -1.2],
        [13, 17, 0.15, 1.2, 1.2],
        [13, 14, 0.15, -1.2, 1.2],
      ],
      // South-central park plaza loop
      [
        [23, 16, 0.15, -1.2, -1.2],
        [23, 17, 0.15, 1.2, -1.2],
        [24, 17, 0.15, 1.2, 1.2],
        [24, 16, 0.15, -1.2, 1.2],
      ],
      // West apartment sidewalk loop
      [
        [10, 10, 0.15, 1.4, -1.4],
        [10, 11, 0.15, 1.4, -1.4],
        [13, 11, 0.15, 1.4, 1.4],
        [13, 10, 0.15, 1.4, 1.4],
      ],
      // Grand intersection crosswalk stroll (steps briefly down on zebra crosswalk!)
      [
        [13, 11, 0.15, 1.5, 1.5],
        [13, 14, 0.15, -1.5, 1.5],
        [16, 14, 0.15, -1.5, -1.5],
        [16, 11, 0.15, 1.5, -1.5],
      ],
      // North peninsula park stroll
      [
        [6, 14, 0.15, -1.2, -1.2],
        [6, 15, 0.15, 1.2, -1.2],
        [7, 15, 0.15, 1.2, 1.2],
        [7, 14, 0.15, -1.2, 1.2],
      ],
    ];

    candidateLoops.forEach((rawLoop, idx) => {
      const valid = rawLoop.every(([r, c]) => r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c] !== 6);
      if (!valid) return;
      const pts = rawLoop.map(([r, c, y, dx, dz]) => {
        const w = this.city.gridToWorld(r, c, y);
        return new THREE.Vector3(w.x + dx, y, w.z + dz);
      });

      const grp = new THREE.Group();
      const src = idx % 2 === 0 ? cb.pedWomanGltf : cb.pedManGltf;
      const h = idx % 2 === 0 ? 1.66 : 1.72;
      if (src) {
        const pedModel = wrapToHeight(src.scene.clone(true), h, { groundY: 0, centerXZ: true });
        pedModel.userData.sharedAsset = true;
        grp.add(pedModel);
      }
      grp.add(createContactShadow(0.42, 0.42, 0.02));
      grp.position.copy(pts[0]);
      this.ambientPedGroup.add(grp);

      this.ambientPeds.push({
        group: grp,
        pts,
        segIdx: 0,
        progress: (idx * 0.27) % 1,
        speedMeters: 1.15 + (idx % 3) * 0.22,
        yaw: 0,
        phase: idx * 1.4,
      });
    });
  }

  setDynamicAgents(agents) {
    this._clearGroup(this.agentsGroup);
    this.agentMap.clear();

    const cb = this.city.cityBuilder;
    let vehIdx = 0;
    let pedIdx = 0;

    for (const ag of agents || []) {
      const grp = new THREE.Group();
      if (ag.kind === "vehicle") {
        const src = vehIdx % 2 === 0 ? cb?.priusGltf : cb?.yarisGltf;
        vehIdx += 1;
        if (src) {
          const carWrap = wrapToLength(src.scene.clone(true), 4.1, { groundY: 0, alignLongestAxis: "z" });
          // Both Prius & Yaris GLB fronts face local -Z, so rotate PI to align nose with +Z heading (atan2(dx, dz))
          carWrap.rotation.y = Math.PI;
          carWrap.userData.sharedAsset = true;
          grp.add(carWrap);
        } else {
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 1.3, 3.6),
            new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.4 })
          );
          body.position.y = 0.65;
          grp.add(body);
        }
        grp.add(createContactShadow(1.25, 2.35, 0.022));
      } else {
        const src = pedIdx % 2 === 0 ? cb?.pedManGltf : cb?.pedWomanGltf;
        const h = pedIdx % 2 === 0 ? 1.7 : 1.66;
        pedIdx += 1;
        if (src) {
          const pedWrap = wrapToHeight(src.scene.clone(true), h, { groundY: 0, centerXZ: true });
          pedWrap.userData.sharedAsset = true;
          grp.add(pedWrap);
        } else {
          const body = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.24, 0.9, 4, 8),
            new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.6 })
          );
          body.position.y = 0.85;
          grp.add(body);
        }
        grp.add(createContactShadow(0.45, 0.45, 0.022));
      }

      const patrol = Array.isArray(ag.patrol) && ag.patrol.length > 0 ? ag.patrol : [ag.pos];
      const pos = this.city.gridToWorld(ag.pos[0], ag.pos[1], 0.02);
      grp.position.copy(pos);
      this.agentsGroup.add(grp);

      this.agentMap.set(ag.id, {
        group: grp,
        kind: ag.kind,
        patrol,
        patrolIdx: 0,
        progress: 0,
        speed: ag.kind === "vehicle" ? 1.35 : 0.62,
        yaw: 0,
      });
    }
  }

  resetDynamicAgents() {
    this.setDynamicAgents(this.mapAgents);
  }

  setAgentPose(id, fromGrid, toGrid, alpha = 1, smoothYaw = true) {
    const entry = this.agentMap.get(id);
    if (!entry) return;
    const a = this._gridToWorldInto(fromGrid[0], fromGrid[1], 0.02, this._tmpVecA);
    const b = this._gridToWorldInto(toGrid[0], toGrid[1], 0.02, this._tmpVecB);
    const basePos = this._tmpPos.lerpVectors(a, b, alpha);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      const targetYaw = Math.atan2(dx, dz);
      entry.yaw = smoothYaw ? lerpAngle(entry.yaw, targetYaw, 0.22) : targetYaw;
      entry.group.rotation.y = entry.yaw;

      // Subtle right-hand lane offset for vehicles so two-way traffic looks realistic
      if (entry.kind === "vehicle") {
        const len = Math.hypot(dx, dz);
        const rx = -dz / len;
        const rz = dx / len;
        basePos.x += rx * 0.55;
        basePos.z += rz * 0.55;
      }
    }

    if (entry.kind === "pedestrian") {
      basePos.y += Math.abs(Math.sin(alpha * Math.PI * 2)) * 0.045;
    }
    entry.group.position.copy(basePos);
  }

  setMultiRobotMode(enabled) {
    let idx = 0;
    for (const entry of this.robots.values()) {
      entry.group.visible = enabled ? true : idx === 0;
      idx += 1;
    }
  }

  resetRobotsToStart() {
    for (const entry of this.robots.values()) {
      this.setRobotPoseById(entry.data.id, entry.data.start, entry.data.start, 1);
      this.setRobotLoadById(entry.data.id, 0);
      this._currentRobotGrid.set(entry.data.id, `${entry.data.start[0]},${entry.data.start[1]}`);
    }
  }

  setBeaconColor(hexColor) {
    if (this.primaryRobotId) {
      this.setRobotBeaconById(this.primaryRobotId, hexColor);
    }
  }

  setRobotBeaconById(id, hexColor) {
    const entry = this.robots.get(id);
    if (!entry) return;
    const c = new THREE.Color(hexColor);
    entry.beaconMesh.material.color.copy(c);
    entry.beaconMesh.material.emissive.copy(c);
    if (entry.idRing) entry.idRing.material.color.copy(c);
  }

  setRobotLoadRatio(ratio) {
    if (this.primaryRobotId) {
      this.setRobotLoadById(this.primaryRobotId, ratio);
    }
  }

  setRobotLoadById(id, ratio) {
    const entry = this.robots.get(id);
    if (!entry) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    if (clamped <= 0.01) {
      entry.cargoFill.visible = false;
      return;
    }
    entry.cargoFill.visible = true;
    entry.cargoFill.scale.y = clamped;
    entry.cargoFill.position.y = 0.65 + 0.25 * clamped;
  }

  setRobotPose(fromGrid, toGrid, alpha = 1) {
    if (this.primaryRobotId) {
      this.setRobotPoseById(this.primaryRobotId, fromGrid, toGrid, alpha);
    }
  }

  setRobotPoseById(id, fromGrid, toGrid, alpha = 1) {
    const entry = this.robots.get(id);
    if (!entry) return;
    this._currentRobotGrid.set(id, `${toGrid[0]},${toGrid[1]}`);
    const a = this._gridToWorldInto(fromGrid[0], fromGrid[1], 0.04, this._tmpVecA);
    const b = this._gridToWorldInto(toGrid[0], toGrid[1], 0.04, this._tmpVecB);
    entry.group.position.lerpVectors(a, b, alpha);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      entry.yaw = lerpAngle(entry.yaw, Math.atan2(dx, dz), 0.35);
      entry.group.rotation.y = entry.yaw;
    }
  }

  setSensorRingVisible(visible) {
    for (const entry of this.robots.values()) {
      if (entry.sensorRing) {
        entry.sensorRing.visible = Boolean(visible) && entry.group.visible;
      }
    }
  }

  triggerRobotPulse(id, hexColor = "#10b981") {
    const entry = this.robots.get(id || this.primaryRobotId);
    if (!entry || !entry.pulseRing) return;
    entry.pulseRing.material.color.set(hexColor);
    entry.pulseRing.material.opacity = 0.9;
    entry.pulseRing.scale.setScalar(1);
    entry.pulseRing.visible = true;
    entry.pulseTime = 0.65;
  }

  getPrimaryRobotWorldPos() {
    const entry = this.robots.get(this.primaryRobotId);
    return entry ? entry.group.position.clone() : null;
  }

  setCollectedIds(collectedIds) {
    const collected = new Set(collectedIds || []);
    for (const [id, entry] of this.trashMeshes.entries()) {
      const isDone = collected.has(id);
      entry.halo.visible = !isDone;
      if (entry.badge) entry.badge.visible = !isDone;
      entry.cluster.visible = !isDone;
      entry.ring.material.opacity = isDone ? 0.16 : 0.85;
    }
  }

  highlightSelectedTrash(trashId) {
    for (const [id, entry] of this.trashMeshes.entries()) {
      const active = id === trashId;
      entry.ring.scale.setScalar(active ? 1.32 : 1.0);
    }
  }

  _isTileBlockedForAgent(gridCoord, selfId = null) {
    const key = `${gridCoord[0]},${gridCoord[1]}`;
    if (this.blockedSet.has(key)) return true;
    for (const [rid, rKey] of this._currentRobotGrid.entries()) {
      const rb = this.robots.get(rid);
      if (rb?.group.visible && rKey === key) return true;
    }
    for (const entry of this.trashMeshes.values()) {
      if (entry.cluster.visible && entry.gridKey === key) return true;
    }
    for (const [aid, aEntry] of this.agentMap.entries()) {
      if (aid === selfId) continue;
      const patrol = aEntry.patrol;
      if (!patrol || patrol.length === 0) continue;
      const cur = patrol[aEntry.patrolIdx % patrol.length];
      if (cur && `${cur[0]},${cur[1]}` === key) return true;
      if (aEntry.progress > 0 && patrol.length >= 2) {
        const nxt = patrol[(aEntry.patrolIdx + 1) % patrol.length];
        if (nxt && `${nxt[0]},${nxt[1]}` === key) return true;
      }
    }
    return false;
  }

  _isWorldPosBlockedForAmbientPed(worldPos) {
    const cols = this.city.cols || 0;
    const rows = this.city.rows || 0;
    if (cols <= 0 || rows <= 0) return false;
    const c = Math.floor(worldPos.x / TILE_SIZE + cols / 2);
    const r = Math.floor(worldPos.z / TILE_SIZE + rows / 2);
    if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
    if (this.mapGrid[r]?.[c] === 6) return true;
    const key = `${r},${c}`;
    if (this.blockedSet.has(key)) return true;
    for (const entry of this.trashMeshes.values()) {
      if (entry.cluster.visible && entry.gridKey === key) return true;
    }
    return false;
  }

  update(elapsed, dt = 0.016) {
    for (const entry of this.trashMeshes.values()) {
      if (entry.halo.visible) {
        entry.halo.position.y = 2.05 + Math.sin(elapsed * 3.2) * 0.18;
        entry.halo.rotation.y = elapsed * 1.8;
      }
    }
    for (const entry of this.robots.values()) {
      if (entry.pulseTime > 0 && entry.pulseRing) {
        entry.pulseTime = Math.max(0, entry.pulseTime - dt);
        const progress = 1 - entry.pulseTime / 0.65;
        entry.pulseRing.scale.setScalar(1 + progress * 2.4);
        entry.pulseRing.material.opacity = Math.max(0, (1 - progress) * 0.85);
        if (entry.pulseTime === 0) entry.pulseRing.visible = false;
      }
    }

    // Ambient closed-loop traffic with smooth 90° turns & roadblock/robot yielding when backend isn't overriding
    if (!this.simulationControlsAgents) {
      for (const [id, entry] of this.agentMap.entries()) {
        const patrol = entry.patrol;
        if (!patrol || patrol.length < 2) continue;
        const cur = patrol[entry.patrolIdx % patrol.length];
        const nxt = patrol[(entry.patrolIdx + 1) % patrol.length];
        if (!this._isTileBlockedForAgent(nxt, id)) {
          entry.progress += dt * entry.speed;
          if (entry.progress >= 1) {
            entry.progress -= 1;
            entry.patrolIdx = (entry.patrolIdx + 1) % patrol.length;
          }
        }
        const cur2 = patrol[entry.patrolIdx % patrol.length];
        const nxt2 = patrol[(entry.patrolIdx + 1) % patrol.length];
        this.setAgentPose(id, cur2, nxt2, entry.progress, true);
      }
    }

    // Ambient sidewalk & park pedestrians always stroll gently regardless of algorithm mode
    for (const p of this.ambientPeds) {
      const a = p.pts[p.segIdx];
      const b = p.pts[(p.segIdx + 1) % p.pts.length];
      const segLen = Math.max(0.1, a.distanceTo(b));
      const nextStep = Math.min(1, p.progress + (dt * p.speedMeters) / segLen + 0.55 / segLen);
      this._tmpPos.lerpVectors(a, b, nextStep);
      if (!this._isWorldPosBlockedForAmbientPed(this._tmpPos)) {
        p.progress += (dt * p.speedMeters) / segLen;
        if (p.progress >= 1) {
          p.progress -= 1;
          p.segIdx = (p.segIdx + 1) % p.pts.length;
        }
      }
      const p0 = p.pts[p.segIdx];
      const p1 = p.pts[(p.segIdx + 1) % p.pts.length];
      p.group.position.lerpVectors(p0, p1, p.progress);
      p.group.position.y += Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.04;
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.01) {
        p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), 0.14);
        p.group.rotation.y = p.yaw;
      }
    }
  }

  _clear() {
    this._clearGroup(this.agentsGroup);
    this._clearGroup(this.ambientPedGroup);
    this._clearGroup(this.group);
    this.robots.clear();
    this.primaryRobotId = null;
    this.trashMeshes.clear();
    this.agentMap.clear();
    this.ambientPeds = [];
    this._currentRobotGrid.clear();
    this.city.setTrashPickMeshes([]);
  }

  dispose() {
    this._clear();
    if (cachedContactShadowTex) {
      cachedContactShadowTex.dispose();
      cachedContactShadowTex = null;
    }
  }
}
