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
    this.grid = [];
    this.simulationControlsAgents = false;
    this.blockedSet = new Set();
    this._currentRobotGrid = new Map(); // id -> "r,c"
  }

  buildFromMap(mapData) {
    this._clear();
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
    this.grid = mapData.grid || [];
    this.crosswalkSet = this._findCentralCrosswalks(this.grid);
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
    for (const entry of this.agentMap.values()) {
      if (entry.detourPath) {
        const remainingBlocked = entry.detourPath
          .slice(entry.detourIdx + 1)
          .some((pt) => next.has(`${pt[0]},${pt[1]}`));
        if (remainingBlocked) {
          entry.detourPath = null;
          entry.detourIdx = 0;
          entry.detourTargetIdx = null;
        }
      }
    }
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
        cluster.add(can);
      }
      if (cb?.trashBagGltf) {
        const bag = wrapToHeight(cb.trashBagGltf.scene.clone(true), 0.62, {
          groundY: 0,
          centerXZ: true,
        });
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

      this.trashMeshes.set(tp.id, { group: grp, cluster, halo, ring, badge, baseColor: color });
      pickables.push(grp);
    }
    this.city.setTrashPickMeshes(pickables);
  }

  _buildAmbientPedestrians(mapData) {
    this.ambientPedGroup.clear();
    this.ambientPeds = [];

    const grid = mapData.grid || [];
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const cb = this.city.cityBuilder;
    if (!cb?.pedManGltf && !cb?.pedWomanGltf) return;

    // Closed sidewalk & zebra-crosswalk routes: strictly walk along sidewalk curbs (±1.72m, y=0.15)
    // and cross streets in straight lines directly across the 4 central zebra crosswalks (y=0.03).
    const candidateLoops = [
      // Tuyến 1: Đi vòng 4 góc ngã tư chính thẳng qua 4 vạch kẻ đường ngựa vằn
      [
        [13, 11, 0.15, 1.72, 1.35],
        [13, 12, 0.03, 0.0, 1.35],
        [13, 13, 0.03, 0.0, 1.35],
        [13, 14, 0.15, -1.35, 1.72],
        [14, 14, 0.03, -1.35, 0.0],
        [15, 14, 0.03, -1.35, 0.0],
        [16, 14, 0.15, -1.35, -1.72],
        [16, 13, 0.03, 0.0, -1.35],
        [16, 12, 0.03, 0.0, -1.35],
        [16, 11, 0.15, 1.35, -1.72],
        [15, 11, 0.03, 1.35, 0.0],
        [14, 11, 0.03, 1.35, 0.0],
      ],
      // Tuyến 2: Vỉa hè Công viên Đông-Bắc (r=12..13, c=14..17) & qua vạch kẻ đường Bắc
      [
        [13, 14, 0.15, -1.72, 1.35],
        [13, 17, 0.15, 1.72, 1.35],
        [12, 17, 0.15, 1.72, -1.72],
        [12, 14, 0.15, -1.72, -1.72],
        [13, 14, 0.15, -1.72, 1.35],
        [13, 13, 0.03, 0.0, 1.35],
        [13, 12, 0.03, 0.0, 1.35],
        [13, 11, 0.15, 1.72, 1.35],
        [13, 12, 0.03, 0.0, 1.35],
        [13, 13, 0.03, 0.0, 1.35],
      ],
      // Tuyến 3: Dọc vỉa hè đại lộ Tây (r=13 và r=16, c=6..11) & qua vạch kẻ đường Tây
      [
        [13, 6, 0.15, -1.72, 1.72],
        [13, 11, 0.15, 1.35, 1.72],
        [14, 11, 0.03, 1.35, 0.0],
        [15, 11, 0.03, 1.35, 0.0],
        [16, 11, 0.15, 1.35, -1.72],
        [16, 6, 0.15, -1.72, -1.72],
        [16, 11, 0.15, 1.35, -1.72],
        [15, 11, 0.03, 1.35, 0.0],
        [14, 11, 0.03, 1.35, 0.0],
        [13, 11, 0.15, 1.35, 1.72],
      ],
      // Tuyến 4: Dọc vỉa hè Bắc-Nam phía Bắc (r=10..13, c=11 & c=14) & qua vạch kẻ đường Bắc
      [
        [13, 11, 0.15, 1.72, 1.35],
        [10, 11, 0.15, 1.72, -1.72],
        [13, 11, 0.15, 1.72, 1.35],
        [13, 12, 0.03, 0.0, 1.35],
        [13, 13, 0.03, 0.0, 1.35],
        [13, 14, 0.15, -1.72, 1.35],
        [10, 14, 0.15, -1.72, -1.72],
        [13, 14, 0.15, -1.72, 1.35],
        [13, 13, 0.03, 0.0, 1.35],
        [13, 12, 0.03, 0.0, 1.35],
      ],
      // Tuyến 5: Dọc vỉa hè đại lộ Đông-Tây phía Nam (r=16, c=6..11 & c=14..17) qua vạch kẻ đường Nam
      [
        [16, 17, 0.15, 1.72, -1.72],
        [16, 14, 0.15, -1.72, -1.35],
        [16, 13, 0.03, 0.0, -1.35],
        [16, 12, 0.03, 0.0, -1.35],
        [16, 11, 0.15, 1.72, -1.35],
        [16, 6, 0.15, -1.72, -1.72],
        [16, 11, 0.15, 1.72, -1.35],
        [16, 12, 0.03, 0.0, -1.35],
        [16, 13, 0.03, 0.0, -1.35],
        [16, 14, 0.15, -1.72, -1.35],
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
        grp.add(wrapToHeight(src.scene.clone(true), h, { groundY: 0, centerXZ: true }));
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
    this.agentsGroup.clear();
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
          grp.add(wrapToHeight(src.scene.clone(true), h, { groundY: 0, centerXZ: true }));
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
      // Tính phía vỉa hè hướng vào tâm khối phố cho NPC đi bộ (luôn bám sát 1 bên vỉa hè đồng nhất, không bao giờ nhảy sang bên kia đường)
      let loopSide = 1;
      let initOffX = 0;
      let initOffZ = 0;
      let initY = 0.02;
      if (ag.kind === "pedestrian" && patrol.length >= 2) {
        let sumR = 0;
        let sumC = 0;
        for (const pt of patrol) {
          sumR += pt[0];
          sumC += pt[1];
        }
        const cenR = sumR / patrol.length;
        const cenC = sumC / patrol.length;
        const p0 = patrol[0];
        const p1 = patrol[1];
        const pPrev = patrol[patrol.length - 1];
        const ddc = p1[1] - p0[1];
        const ddr = p1[0] - p0[0];
        const dLen = Math.hypot(ddc, ddr) || 1;
        const rx = -ddr / dLen;
        const rz = ddc / dLen;
        const toCenX = cenC - p0[1];
        const toCenZ = cenR - p0[0];
        loopSide = rx * toCenX + rz * toCenZ >= 0 ? 1 : -1;

        const p2c = p0[1] - pPrev[1];
        const p2r = p0[0] - pPrev[0];
        const pLen = Math.hypot(p2c, p2r) || 1;
        const prx = -p2r / pLen;
        const prz = p2c / pLen;
        const dot = rx * prx + rz * prz;
        if (Math.abs(dot) < 0.1) {
          initOffX = (rx + prx) * 1.82 * loopSide;
          initOffZ = (rz + prz) * 1.82 * loopSide;
        } else {
          initOffX = rx * 1.82 * loopSide;
          initOffZ = rz * 1.82 * loopSide;
        }
        initY = 0.16;
      }

      const pos = this.city.gridToWorld(ag.pos[0], ag.pos[1], initY);
      pos.x += initOffX;
      pos.z += initOffZ;
      grp.position.copy(pos);
      this.agentsGroup.add(grp);

      this.agentMap.set(ag.id, {
        group: grp,
        kind: ag.kind,
        patrol,
        patrolIdx: 0,
        dir: 1,
        loopSide,
        detourPath: null,
        detourIdx: 0,
        detourTargetIdx: null,
        progress: 0,
        speed: ag.kind === "vehicle" ? 1.35 : 0.62,
        yaw: 0,
        waitTimer: 0,
        curOffset: new THREE.Vector3(initOffX, 0, initOffZ),
        curY: initY,
      });
    }
  }

  resetDynamicAgents() {
    this.setDynamicAgents(this.mapAgents);
  }

  _edgeSidewalkOffset(gA, gB, dirSign = 1) {
    const dx = gB[1] - gA[1];
    const dz = gB[0] - gA[0];
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return null;
    const rx = -dz / len;
    const rz = dx / len;
    return { x: rx * 1.82 * dirSign, z: rz * 1.82 * dirSign };
  }

  _combineCornerOffset(offA, offB) {
    if (!offA) return offB || { x: 0, z: 0 };
    if (!offB) return offA;
    const dot = offA.x * offB.x + offA.z * offB.z;
    // Khi rẽ góc 90°, giao điểm hai mép vỉa hè chính là tổng hai vector pháp tuyến (offA + offB)
    if (Math.abs(dot) < 0.2) {
      return { x: offA.x + offB.x, z: offA.z + offB.z };
    }
    return offB;
  }

  setAgentPose(id, fromGrid, toGrid, alpha = 1, smoothYaw = true, dt = 0.016, prevGrid = null, afterGrid = null) {
    const entry = this.agentMap.get(id);
    if (!entry) return;

    if (entry.kind === "pedestrian") {
      const a = this.city.gridToWorld(fromGrid[0], fromGrid[1], 0.16);
      const b = this.city.gridToWorld(toGrid[0], toGrid[1], 0.16);
      const dirSign = (entry.loopSide || 1) * (entry.dir || 1);
      const offCur = this._edgeSidewalkOffset(fromGrid, toGrid, dirSign);

      let startPos;
      let endPos;
      if (offCur) {
        const offPrev = prevGrid ? this._edgeSidewalkOffset(prevGrid, fromGrid, dirSign) : null;
        const offAfter = afterGrid ? this._edgeSidewalkOffset(toGrid, afterGrid, dirSign) : null;
        const startOff = this._combineCornerOffset(offPrev, offCur);
        const endOff = this._combineCornerOffset(offCur, offAfter);
        startPos = new THREE.Vector3(a.x + startOff.x, 0.16, a.z + startOff.z);
        endPos = new THREE.Vector3(b.x + endOff.x, 0.16, b.z + endOff.z);
        entry.curOffset = new THREE.Vector3(
          startOff.x + (endOff.x - startOff.x) * alpha,
          0,
          startOff.z + (endOff.z - startOff.z) * alpha
        );
      } else {
        const keepOff = entry.curOffset || new THREE.Vector3(0, 0, 0);
        startPos = new THREE.Vector3(a.x + keepOff.x, 0.16, a.z + keepOff.z);
        endPos = new THREE.Vector3(b.x + keepOff.x, 0.16, b.z + keepOff.z);
      }

      const basePos = new THREE.Vector3().lerpVectors(startPos, endPos, alpha);
      const dx = endPos.x - startPos.x;
      const dz = endPos.z - startPos.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.01) {
        const targetYaw = Math.atan2(dx, dz);
        const turnBlend = 1 - Math.exp(-14 * Math.min(Math.max(dt, 0), 0.1));
        entry.yaw = smoothYaw ? lerpAngle(entry.yaw, targetYaw, turnBlend) : targetYaw;
        entry.group.rotation.y = entry.yaw;
      }
      basePos.y += Math.abs(Math.sin(alpha * Math.PI * 2)) * 0.04;
      entry.group.position.copy(basePos);
      return;
    }

    const a = this.city.gridToWorld(fromGrid[0], fromGrid[1], 0.02);
    const b = this.city.gridToWorld(toGrid[0], toGrid[1], 0.02);
    const basePos = new THREE.Vector3().lerpVectors(a, b, alpha);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      const targetYaw = Math.atan2(dx, dz);
      const turnBlend = 1 - Math.exp(-14 * Math.min(Math.max(dt, 0), 0.1));
      entry.yaw = smoothYaw ? lerpAngle(entry.yaw, targetYaw, turnBlend) : targetYaw;
      entry.group.rotation.y = entry.yaw;

      const len = Math.hypot(dx, dz);
      const rx = -dz / len;
      const rz = dx / len;
      basePos.x += rx * 0.55;
      basePos.z += rz * 0.55;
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
    const a = this.city.gridToWorld(fromGrid[0], fromGrid[1], 0.04);
    const b = this.city.gridToWorld(toGrid[0], toGrid[1], 0.04);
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

  _isRoadWalkable(r, c) {
    const rows = this.grid.length;
    const cols = rows > 0 ? this.grid[0].length : 0;
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    const cell = this.grid[r][c];
    if (cell === 3 || cell === 6) return false;
    return !this.blockedSet.has(`${r},${c}`);
  }

  _findCentralCrosswalks(grid) {
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const isRoad = (r, c) => r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c] === 0;
    let interR = Math.floor(rows / 2) - 1;
    let interC = Math.floor(cols / 2) - 1;
    outer: for (let r = 2; r < rows - 3; r++) {
      for (let c = 2; c < cols - 3; c++) {
        if (
          isRoad(r, c) && isRoad(r, c + 1) && isRoad(r + 1, c) && isRoad(r + 1, c + 1) &&
          isRoad(r - 1, c) && isRoad(r - 1, c + 1) && isRoad(r + 2, c) && isRoad(r + 2, c + 1) &&
          isRoad(r, c - 1) && isRoad(r + 1, c - 1) && isRoad(r, c + 2) && isRoad(r + 1, c + 2)
        ) {
          interR = r;
          interC = c;
          break outer;
        }
      }
    }
    const marked = new Set();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const horizontal = (r === interR - 1 || r === interR + 2) && (c === interC || c === interC + 1);
        const vertical = (c === interC - 1 || c === interC + 2) && (r === interR || r === interR + 1);
        if ((horizontal || vertical) && isRoad(r, c)) marked.add(`${r},${c}`);
      }
    }
    return marked;
  }

  _getPedestrianSideOffset(fromGrid, toGrid, normalX, normalZ, dirSign = 1) {
    // Luôn bám sát mép vỉa hè theo phía đồng nhất của vòng tuần tra (kể cả khi qua góc vạch kẻ đường)
    const sideR = Math.round(normalZ * dirSign);
    const sideC = Math.round(normalX * dirSign);
    if (this.grid[fromGrid[0] + sideR]?.[fromGrid[1] + sideC] === 3 || this.grid[toGrid[0] + sideR]?.[toGrid[1] + sideC] === 3) {
      return { x: normalX * 1.82 * dirSign, z: normalZ * 1.82 * dirSign };
    }
    return { x: normalX * 1.68 * dirSign, z: normalZ * 1.68 * dirSign };
  }

  _getAgentStepPair(entry) {
    const patrol = entry.patrol || [];
    const len = patrol.length;
    const dir = entry.dir || 1;
    if (entry.detourPath && entry.detourIdx < entry.detourPath.length - 1) {
      const cur = entry.detourPath[entry.detourIdx];
      const nxt = entry.detourPath[entry.detourIdx + 1];
      const prev = entry.detourIdx > 0 ? entry.detourPath[entry.detourIdx - 1] : null;
      const after =
        entry.detourIdx + 2 < entry.detourPath.length
          ? entry.detourPath[entry.detourIdx + 2]
          : entry.detourTargetIdx !== null && len > 1
            ? patrol[((entry.detourTargetIdx + dir) % len + len) % len]
            : null;
      return { cur, nxt, prev, after, onDetour: true };
    }
    const curIdx = ((entry.patrolIdx % len) + len) % len;
    const nxtIdx = len > 1 ? ((entry.patrolIdx + dir) % len + len) % len : curIdx;
    const prevIdx = len > 1 ? ((entry.patrolIdx - dir) % len + len) % len : curIdx;
    const afterIdx = len > 1 ? ((entry.patrolIdx + 2 * dir) % len + len) % len : curIdx;
    return {
      cur: patrol[curIdx],
      nxt: patrol[nxtIdx],
      prev: patrol[prevIdx],
      after: patrol[afterIdx],
      onDetour: false,
    };
  }

  _computeDetour(cur, patrol, fromIdx, dir = 1) {
    if (!this.grid || this.grid.length === 0 || patrol.length < 2) return null;
    const len = patrol.length;
    const goalKeyToIdx = new Map();
    const maxLookahead = Math.max(2, Math.min(Math.floor(len / 2), 6));
    for (let offset = 2; offset <= maxLookahead; offset++) {
      const idx = ((fromIdx + offset * dir) % len + len) % len;
      const pt = patrol[idx];
      if (!this._isRoadWalkable(pt[0], pt[1])) continue;
      const key = `${pt[0]},${pt[1]}`;
      if (!goalKeyToIdx.has(key)) {
        goalKeyToIdx.set(key, idx);
        if (goalKeyToIdx.size >= 3) break;
      }
    }
    if (goalKeyToIdx.size === 0) return null;

    const startKey = `${cur[0]},${cur[1]}`;
    const q = [[cur[0], cur[1]]];
    const parent = new Map([[startKey, null]]);
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    let head = 0;
    while (head < q.length) {
      const [r, c] = q[head++];
      const curKey = `${r},${c}`;
      if (curKey !== startKey && goalKeyToIdx.has(curKey)) {
        const path = [];
        let k = curKey;
        while (k !== null) {
          const [pr, pc] = k.split(",").map(Number);
          path.push([pr, pc]);
          k = parent.get(k);
        }
        path.reverse();
        if (path.length >= 2) {
          return { path, targetIdx: goalKeyToIdx.get(curKey) };
        }
      }
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        const nk = `${nr},${nc}`;
        if (!parent.has(nk) && this._isRoadWalkable(nr, nc)) {
          parent.set(nk, curKey);
          q.push([nr, nc]);
        }
      }
    }
    return null;
  }

  _isTileBlockedForAgent(gridCoord, selfId = null, selfKind = null, selfCur = null, selfWaitTimer = 0, selfProgress = 0) {
    const key = `${gridCoord[0]},${gridCoord[1]}`;
    if (this.blockedSet.has(key)) return true;
    for (const [rid, rKey] of this._currentRobotGrid.entries()) {
      const rb = this.robots.get(rid);
      if (rb?.group.visible && rKey === key) return true;
    }
    if (selfKind === "vehicle" && selfWaitTimer < 1.5) {
      const selfCurKey = selfCur ? `${selfCur[0]},${selfCur[1]}` : null;
      const selfCommitted = selfProgress > 0.05;
      for (const [otherId, other] of this.agentMap.entries()) {
        if (otherId === selfId || other.kind !== "vehicle") continue;
        const oPatrol = other.patrol;
        if (!oPatrol || oPatrol.length === 0) continue;
        const { cur: oCur, nxt: oNxt } = this._getAgentStepPair(other);
        const oCurKey = `${oCur[0]},${oCur[1]}`;
        const oNxtKey = `${oNxt[0]},${oNxt[1]}`;

        // Xe đi ngược chiều nhau (head-on) đã có làn phải 0.55m nên tự tránh qua nhau, không dừng kẹt
        if (selfCurKey && oCurKey === key && oNxtKey === selfCurKey) {
          continue;
        }
        // Nếu xe khác đang đứng trên ô đích (chưa đi qua) -> nhường
        if (oCurKey === key && other.progress < 0.85) return true;
        // Nếu 2 xe cùng tranh 1 ô giao lộ: ưu tiên bất đối xứng (không bao giờ cả 2 cùng nhường)
        if (oNxtKey === key) {
          const otherCommitted = other.progress > 0.05;
          if (otherCommitted && !selfCommitted) return true;
          if (otherCommitted === selfCommitted && selfId > otherId) return true;
        }
      }
    }
    return false;
  }

  _isVehicleYieldingToNPC(entry, cur, nxt) {
    if (entry.kind !== "vehicle") return false;
    const a = this.city.gridToWorld(cur[0], cur[1], 0);
    const b = this.city.gridToWorld(nxt[0], nxt[1], 0);
    const fx = b.x - a.x;
    const fz = b.z - a.z;
    const fLen = Math.hypot(fx, fz);
    if (fLen < 0.01) return false;
    const ux = fx / fLen;
    const uz = fz / fLen;
    const carPos = entry.group.position;

    const checkNpcPos = (npcPos) => {
      const dx = npcPos.x - carPos.x;
      const dz = npcPos.z - carPos.z;
      const forward = dx * ux + dz * uz;
      const lateral = Math.abs(dx * -uz + dz * ux);
      return forward > -0.25 && forward < 4.6 && lateral < 1.95;
    };

    for (const other of this.agentMap.values()) {
      if (other.kind === "pedestrian" && checkNpcPos(other.group.position)) {
        return true;
      }
    }
    for (const p of this.ambientPeds) {
      if (checkNpcPos(p.group.position)) {
        return true;
      }
    }
    return false;
  }

  update(elapsed, dt = 0.016) {
    // Ignore long frame stalls so traffic and pedestrians do not jump through
    // intersections or skip collision checks after the tab becomes active again.
    dt = Math.min(Math.max(dt, 0), 0.05);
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

    // Ambient closed-loop traffic with automatic roadblock detouring & yielding
    if (!this.simulationControlsAgents) {
      for (const [id, entry] of this.agentMap.entries()) {
        const patrol = entry.patrol;
        if (!patrol || patrol.length < 2) continue;

        let stepInfo = this._getAgentStepPair(entry);
        let cur = stepInfo.cur;
        let nxt = stepInfo.nxt;
        const nxtKey = `${nxt[0]},${nxt[1]}`;

        // Nếu ô phía trước bị rào chắn chặn -> tự tìm đường vòng BFS hoặc quay đầu
        if (this.blockedSet.has(nxtKey)) {
          if (stepInfo.onDetour) {
            entry.detourPath = null;
            entry.detourIdx = 0;
            entry.detourTargetIdx = null;
          }
          const dir = entry.dir || 1;
          const detour = this._computeDetour(cur, patrol, entry.patrolIdx, dir);
          if (detour) {
            entry.detourPath = detour.path;
            entry.detourIdx = 0;
            entry.detourTargetIdx = detour.targetIdx;
            entry.progress = 0;
          } else {
            const revDir = -dir;
            const len = patrol.length;
            const revIdx = ((entry.patrolIdx + revDir) % len + len) % len;
            const revPt = patrol[revIdx];
            if (this._isRoadWalkable(revPt[0], revPt[1])) {
              entry.dir = revDir;
              entry.progress = 0;
            }
          }
          stepInfo = this._getAgentStepPair(entry);
          cur = stepInfo.cur;
          nxt = stepInfo.nxt;
        }

        const blockedByTraffic = this._isTileBlockedForAgent(nxt, id, entry.kind, cur, entry.waitTimer || 0, entry.progress);
        const yieldingToNpc = this._isVehicleYieldingToNPC(entry, cur, nxt);
        if (!blockedByTraffic && !yieldingToNpc) {
          entry.waitTimer = 0;
          entry.progress += dt * entry.speed;
          if (entry.progress >= 1) {
            entry.progress -= 1;
            if (entry.detourPath) {
              entry.detourIdx += 1;
              if (entry.detourIdx >= entry.detourPath.length - 1) {
                entry.patrolIdx = entry.detourTargetIdx ?? entry.patrolIdx;
                entry.detourPath = null;
                entry.detourIdx = 0;
                entry.detourTargetIdx = null;
              }
            } else {
              const len = patrol.length;
              const dir = entry.dir || 1;
              entry.patrolIdx = ((entry.patrolIdx + dir) % len + len) % len;
            }
          }
        } else if (blockedByTraffic) {
          entry.waitTimer = (entry.waitTimer || 0) + dt;
        }
        const after = this._getAgentStepPair(entry);
        this.setAgentPose(id, after.cur, after.nxt, entry.progress, true, dt, after.prev, after.after);
      }
    }

    // Ambient sidewalk & park pedestrians always stroll gently regardless of algorithm mode
    for (const p of this.ambientPeds) {
      const a = p.pts[p.segIdx];
      const b = p.pts[(p.segIdx + 1) % p.pts.length];
      const segLen = Math.max(0.1, a.distanceTo(b));
      p.progress += (dt * p.speedMeters) / segLen;
      if (p.progress >= 1) {
        p.progress -= 1;
        p.segIdx = (p.segIdx + 1) % p.pts.length;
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
    this.group.clear();
    this.robots.clear();
    this.primaryRobotId = null;
    this.trashMeshes.clear();
    this.agentMap.clear();
    this.ambientPeds = [];
    this._currentRobotGrid.clear();
    this.city.setTrashPickMeshes([]);
  }
}
