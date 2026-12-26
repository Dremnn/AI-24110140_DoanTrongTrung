import * as THREE from "three";
import { TILE_SIZE, createTextBadge } from "/models/props.js";

const PRIORITY_COLORS = {
  3: 0xef4444,
  2: 0xf59e0b,
  1: 0x10b981,
};

export class EntitiesManager {
  constructor(cityScene) {
    this.city = cityScene;
    this.group = cityScene.entitiesGroup;
    this.robots = new Map(); // id -> { group, cargoFill, beaconMesh, yaw, data }
    this.primaryRobotId = null;
    this.trashMeshes = new Map();
    this.agentMap = new Map(); // id -> { group, kind }
    this.agentsGroup = new THREE.Group();
    this.mapAgents = [];
  }

  buildFromMap(mapData) {
    this._clear();
    this.group.add(this.agentsGroup);

    const robotList = mapData.robots || [];
    robotList.forEach((rb, idx) => {
      const entry = this._createRobot(rb);
      entry.group.visible = idx === 0;
      this.robots.set(rb.id, entry);
      if (idx === 0) this.primaryRobotId = rb.id;
    });

    this._createTrashBins(mapData.trash_points || []);
    this.mapAgents = mapData.dynamic_agents || [];
    this.setDynamicAgents(this.mapAgents);
  }

  _createRobot(robotData) {
    const grp = new THREE.Group();
    const accent = new THREE.Color(robotData.color || "#38bdf8");

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.34, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 })
    );
    chassis.position.y = 0.28;
    chassis.castShadow = true;
    grp.add(chassis);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.52, 0.52),
      new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35, metalness: 0.25 })
    );
    cab.position.set(0, 0.68, 0.36);
    cab.castShadow = true;
    grp.add(cab);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.22, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x38bdf8, emissiveIntensity: 0.45 })
    );
    visor.position.set(0, 0.74, 0.62);
    grp.add(visor);

    for (const hx of [-0.3, 0.3]) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.2 })
      );
      lamp.position.set(hx, 0.36, 0.68);
      grp.add(lamp);
    }

    const hopper = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.46, 0.68),
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.5,
        transparent: true,
        opacity: 0.45,
      })
    );
    hopper.position.set(0, 0.64, -0.28);
    grp.add(hopper);

    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.4, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.6 })
    );
    fill.position.set(0, 0.44, -0.28);
    fill.scale.y = 0.01;
    fill.visible = false;
    grp.add(fill);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.16, 12),
      new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.3 })
    );
    beacon.position.set(0, 1.02, 0.36);
    grp.add(beacon);

    const wheelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.9 });
    for (const [wx, wz] of [[-0.58, 0.42], [0.58, 0.42], [-0.58, -0.42], [0.58, -0.42]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.2, wz);
      w.castShadow = true;
      grp.add(w);
    }

    const sensorRadius = (robotData.sensor_radius || 3) * TILE_SIZE;
    const sensorRing = new THREE.Mesh(
      new THREE.RingGeometry(sensorRadius - 0.18, sensorRadius, 48),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    sensorRing.rotation.x = -Math.PI / 2;
    sensorRing.position.y = 0.08;
    sensorRing.visible = false;
    grp.add(sensorRing);

    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.88, 32),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.09;
    pulseRing.visible = false;
    grp.add(pulseRing);

    const startWorld = this.city.gridToWorld(robotData.start[0], robotData.start[1], 0.06);
    grp.position.copy(startWorld);
    this.group.add(grp);

    return {
      group: grp,
      cargoFill: fill,
      beaconMesh: beacon,
      sensorRing,
      pulseRing,
      pulseTime: 0,
      yaw: 0,
      data: robotData,
    };
  }

  _createTrashBins(trashPoints) {
    const pickables = [];
    for (const tp of trashPoints) {
      const grp = new THREE.Group();
      grp.userData = { trashId: tp.id };

      const color = PRIORITY_COLORS[tp.priority] || 0x10b981;
      const bin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.26, 0.62, 10),
        new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
      );
      bin.position.y = 0.38;
      bin.castShadow = true;
      bin.userData = { trashId: tp.id };

      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.1, 10),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
      );
      lid.position.y = 0.72;
      lid.userData = { trashId: tp.id };

      const halo = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9 })
      );
      halo.position.y = 1.18;
      halo.userData = { trashId: tp.id };

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.56, 20),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;

      const badgeBg =
        tp.priority === 3
          ? "rgba(185,28,28,0.9)"
          : tp.priority === 2
            ? "rgba(180,83,9,0.9)"
            : "rgba(4,120,87,0.9)";
      const badge = createTextBadge(tp.id, badgeBg, "#f8fafc", [1.05, 0.36]);
      badge.position.y = 1.62;

      grp.add(bin, lid, halo, ring, badge);
      const pos = this.city.gridToWorld(tp.pos[0], tp.pos[1], 0);
      grp.position.copy(pos);
      this.group.add(grp);

      this.trashMeshes.set(tp.id, { group: grp, bin, halo, ring, badge, baseColor: color });
      pickables.push(grp);
    }
    this.city.setTrashPickMeshes(pickables);
  }

  setDynamicAgents(agents) {
    while (this.agentsGroup.children.length > 0) {
      const ch = this.agentsGroup.children.pop();
      ch.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
      });
    }
    this.agentMap.clear();

    for (const ag of agents || []) {
      const grp = new THREE.Group();
      if (ag.kind === "vehicle") {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.45, 1.45),
          new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.4 })
        );
        body.position.y = 0.35;
        body.castShadow = true;
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(0.74, 0.28, 0.78),
          new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.35 })
        );
        roof.position.y = 0.68;
        grp.add(body, roof);
      } else {
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.18, 0.45, 4, 8),
          new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.6 })
        );
        body.position.y = 0.46;
        body.castShadow = true;
        grp.add(body);
      }
      const pos = this.city.gridToWorld(ag.pos[0], ag.pos[1], 0.06);
      grp.position.copy(pos);
      this.agentsGroup.add(grp);
      this.agentMap.set(ag.id, { group: grp, kind: ag.kind });
    }
  }

  resetDynamicAgents() {
    this.setDynamicAgents(this.mapAgents);
  }

  setAgentPose(id, fromGrid, toGrid, alpha = 1) {
    const entry = this.agentMap.get(id);
    if (!entry) return;
    const a = this.city.gridToWorld(fromGrid[0], fromGrid[1], 0.06);
    const b = this.city.gridToWorld(toGrid[0], toGrid[1], 0.06);
    entry.group.position.lerpVectors(a, b, alpha);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      entry.group.rotation.y = Math.atan2(dx, dz);
    }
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
    entry.cargoFill.position.y = 0.44 + 0.2 * clamped;
  }

  setRobotPose(fromGrid, toGrid, alpha = 1) {
    if (this.primaryRobotId) {
      this.setRobotPoseById(this.primaryRobotId, fromGrid, toGrid, alpha);
    }
  }

  setRobotPoseById(id, fromGrid, toGrid, alpha = 1) {
    const entry = this.robots.get(id);
    if (!entry) return;
    const a = this.city.gridToWorld(fromGrid[0], fromGrid[1], 0.06);
    const b = this.city.gridToWorld(toGrid[0], toGrid[1], 0.06);
    entry.group.position.lerpVectors(a, b, alpha);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - entry.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.yaw += diff * 0.35;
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
      entry.bin.scale.setScalar(isDone ? 0.55 : 1.0);
      entry.bin.material.color.setHex(isDone ? 0x334155 : entry.baseColor);
      entry.ring.material.opacity = isDone ? 0.15 : 0.72;
    }
  }

  highlightSelectedTrash(trashId) {
    for (const [id, entry] of this.trashMeshes.entries()) {
      const active = id === trashId;
      entry.ring.scale.setScalar(active ? 1.35 : 1.0);
    }
  }

  update(elapsed, dt = 0.016) {
    for (const entry of this.trashMeshes.values()) {
      if (entry.halo.visible) {
        entry.halo.position.y = 1.18 + Math.sin(elapsed * 3.2) * 0.12;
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
  }

  _clear() {
    while (this.group.children.length > 0) {
      const child = this.group.children.pop();
      child.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
      });
    }
    this.robots.clear();
    this.primaryRobotId = null;
    this.trashMeshes.clear();
    this.agentMap.clear();
    this.city.setTrashPickMeshes([]);
  }
}
