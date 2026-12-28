import * as THREE from "three";
import { TILE_SIZE } from "/scene_city.js";

export class SearchOverlay {
  constructor(cityScene) {
    this.city = cityScene;
    this.group = cityScene.overlayGroup;
    this.expandedMesh = null;
    this.expandedCoords = [];
    this.pathGroup = new THREE.Group();
    this.fogMesh = null;
    this.fogIndexMap = new Map();
    this.fogPositions = [];
    this.group.add(this.pathGroup);
  }

  clear() {
    if (this.expandedMesh) {
      this.group.remove(this.expandedMesh);
      this.expandedMesh.geometry.dispose();
      this.expandedMesh.material.dispose();
      this.expandedMesh = null;
    }
    this.expandedCoords = [];
    this._clearPathGroup();
    this.clearFog();
  }

  setExpandedData(expandedList, hexColor = "#38bdf8") {
    if (this.expandedMesh) {
      this.group.remove(this.expandedMesh);
      this.expandedMesh.geometry.dispose();
      this.expandedMesh.material.dispose();
      this.expandedMesh = null;
    }

    const seen = new Set();
    const unique = [];
    for (const item of expandedList || []) {
      const coord = Array.isArray(item[0]) ? item[0] : item;
      const key = `${coord[0]},${coord[1]}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(coord);
      }
    }
    this.expandedCoords = unique;
    if (unique.length === 0) return;

    const geo = new THREE.PlaneGeometry(TILE_SIZE * 0.84, TILE_SIZE * 0.84);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hexColor),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });

    const inst = new THREE.InstancedMesh(geo, mat, unique.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < unique.length; i++) {
      const [r, c] = unique[i];
      const p = this.city.gridToWorld(r, c, 0.08);
      dummy.position.copy(p);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.count = 0;
    this.group.add(inst);
    this.expandedMesh = inst;
  }

  showExpandedCount(count) {
    if (!this.expandedMesh) return;
    this.expandedMesh.count = Math.max(0, Math.min(this.expandedCoords.length, count));
  }

  setPath(pathCoords, hexColor = "#38bdf8") {
    this._clearPathGroup();
    this._addRouteTube(pathCoords, hexColor);
  }

  setMultiPaths(entries) {
    this._clearPathGroup();
    for (const entry of entries || []) {
      this._addRouteTube(entry.path, entry.color || "#38bdf8");
    }
  }

  _addRouteTube(pathCoords, hexColor) {
    if (!pathCoords || pathCoords.length < 2) return;

    const pts = pathCoords.map(([r, c]) => this.city.gridToWorld(r, c, 0.3));
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.08);
    const tubeGeo = new THREE.TubeGeometry(curve, Math.max(12, pts.length * 4), 0.24, 8, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hexColor),
      emissive: new THREE.Color(hexColor),
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    this.pathGroup.add(tube);

    const nodeGeo = new THREE.SphereGeometry(0.32, 10, 10);
    for (const p of [pts[0], pts[pts.length - 1]]) {
      const marker = new THREE.Mesh(nodeGeo, tubeMat);
      marker.position.copy(p);
      this.pathGroup.add(marker);
    }
  }

  initFog(grid, revealedList = []) {
    this.clearFog();
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] !== 3 && grid[r][c] !== 6) cells.push([r, c]);
      }
    }
    if (cells.length === 0) return;

    const geo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 0.55, TILE_SIZE * 0.96);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.72,
      roughness: 0.9,
      depthWrite: false,
    });
    const inst = new THREE.InstancedMesh(geo, mat, cells.length);
    const dummy = new THREE.Object3D();

    cells.forEach(([r, c], idx) => {
      const p = this.city.gridToWorld(r, c, 0.34);
      dummy.position.copy(p);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      this.fogIndexMap.set(`${r},${c}`, idx);
      this.fogPositions.push(p);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
    this.fogMesh = inst;

    if (revealedList.length > 0) {
      this.revealFogCells(revealedList);
    }
  }

  revealFogCells(cells) {
    if (!this.fogMesh || !cells || cells.length === 0) return;
    const dummy = new THREE.Object3D();
    let changed = false;
    for (const [r, c] of cells) {
      const idx = this.fogIndexMap.get(`${r},${c}`);
      if (idx === undefined) continue;
      dummy.position.set(0, -100, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      this.fogMesh.setMatrixAt(idx, dummy.matrix);
      this.fogIndexMap.delete(`${r},${c}`);
      changed = true;
    }
    if (changed) {
      this.fogMesh.instanceMatrix.needsUpdate = true;
    }
  }

  clearFog() {
    if (this.fogMesh) {
      this.group.remove(this.fogMesh);
      this.fogMesh.geometry.dispose();
      this.fogMesh.material.dispose();
      this.fogMesh = null;
    }
    this.fogIndexMap.clear();
    this.fogPositions = [];
  }

  _clearPathGroup() {
    while (this.pathGroup.children.length > 0) {
      const obj = this.pathGroup.children.pop();
      if (obj.geometry) obj.geometry.dispose();
    }
  }
}
