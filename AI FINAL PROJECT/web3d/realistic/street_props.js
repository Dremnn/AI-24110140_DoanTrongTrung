import * as THREE from "three";
import { Tree } from "@dgreenheck/ez-tree";
import {
  extractPrefixGroup,
  normalizeToHeight,
  wrapToHeight,
  wrapToLength,
} from "/realistic/asset_loader.js";

function createCatenaryCable(p1, p2, sag = 0.55, radius = 0.022) {
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
  const geo = new THREE.TubeGeometry(curve, 14, radius, 5, false);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.78, metalness: 0.35 });
  return new THREE.Mesh(geo, mat);
}

function buildEZTreeLOD(presetName, targetHeight, seed) {
  const lod = new THREE.LOD();

  const makeVariant = (branchLevels, leafCount) => {
    const t = new Tree();
    t.loadPreset(presetName);
    t.options.seed = seed;
    t.options.branch.levels = branchLevels;
    if (t.options.leaves && typeof leafCount === "number") {
      t.options.leaves.count = leafCount;
    }
    t.generate();
    t.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) m.envMapIntensity = 0.55;
        }
      }
    });
    normalizeToHeight(t, targetHeight, { groundY: 0, centerXZ: true });
    return t;
  };

  // LOD0: balanced detailed botanical tree (< 34 m)
  lod.addLevel(makeVariant(3, 14), 0);
  // LOD1: fewer branches/leaves (>= 34 m) for fast full-map FPS
  lod.addLevel(makeVariant(2, 8), 34);
  return lod;
}

export class StreetPropsBuilder {
  constructor(loader) {
    this.loader = loader;
  }

  async populate() {
    const root = new THREE.Group();

    const [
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

    const concreteMat = this.loader.loadPBRMaterial({
      basePath: "/assets/textures/concrete_curb",
      repeatX: 1,
      repeatY: 1,
      roughness: 0.92,
      colorTint: 0xbcb7ae,
    });

    // 1. Utility poles & sagging power cables along West curb of Main Avenue
    const poleCoords = [
      { x: -4.45, z: -10.2, preset: "preset_01_" },
      { x: -4.45, z: 4.5, preset: "preset_02_" },
      { x: -4.45, z: 11.4, preset: "preset_01_" },
    ];
    for (const pc of poleCoords) {
      const pole = extractPrefixGroup(poleGltf.scene, pc.preset, { centerXZ: true, groundY: 0 });
      if (pole) {
        const polePivot = wrapToHeight(pole, 6.8, { groundY: 0.15, centerXZ: true });
        polePivot.position.set(pc.x, 0.15, pc.z);
        root.add(polePivot);
      }
    }
    for (let i = 0; i < poleCoords.length - 1; i++) {
      const a = poleCoords[i];
      const b = poleCoords[i + 1];
      for (const [dx, y, sag] of [
        [-0.38, 6.35, 0.55],
        [0.0, 6.45, 0.5],
        [0.38, 6.35, 0.55],
        [0.12, 5.15, 0.42],
      ]) {
        root.add(
          createCatenaryCable(
            new THREE.Vector3(a.x + dx, y, a.z),
            new THREE.Vector3(b.x + dx, y, b.z),
            sag
          )
        );
      }
    }

    // 2. Street lamps along East curb & side street
    const lampCoords = [
      [4.55, -8.5, Math.PI],
      [4.55, -4.5, Math.PI],
      [4.55, 5.2, Math.PI],
      [-7.8, 4.45, -Math.PI / 2],
    ];
    for (const [lx, lz, ry] of lampCoords) {
      const lampPivot = wrapToHeight(lampGltf.scene.clone(true), 4.6, { groundY: 0.15, centerXZ: true });
      lampPivot.position.set(lx, 0.15, lz);
      lampPivot.rotation.y = ry;
      root.add(lampPivot);
    }

    // 3. Cast-iron manhole covers flush on asphalt road
    for (const [mx, mz] of [
      [-1.1, -5.2],
      [0.8, 1.8],
      [-5.6, -2.1],
      [1.2, 8.2],
    ]) {
      const mhPivot = wrapToHeight(manholeGltf.scene.clone(true), 0.04, { groundY: 0.005, centerXZ: true });
      mhPivot.position.set(mx, 0.005, mz);
      root.add(mhPivot);
    }

    // 4. Real ambientCG Traffic Signs (Sign031A & Sign032A)
    const addTrafficSign = (x, z, ry, texFolder) => {
      const sg = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.036, 2.5, 8),
        new THREE.MeshStandardMaterial({ color: 0x767a7e, roughness: 0.45, metalness: 0.78 })
      );
      pole.position.y = 1.25;
      pole.castShadow = true;

      const signMat = new THREE.MeshStandardMaterial({
        map: this.loader.loadTexture(`/assets/textures/${texFolder}/color.jpg`, { isColor: true }),
        normalMap: this.loader.loadTexture(`/assets/textures/${texFolder}/normal.jpg`),
        roughnessMap: this.loader.loadTexture(`/assets/textures/${texFolder}/roughness.jpg`),
        roughness: 0.42,
        metalness: 0.25,
      });
      const backMat = new THREE.MeshStandardMaterial({ color: 0x62666b, roughness: 0.6, metalness: 0.7 });
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.03), [
        backMat, backMat, backMat, backMat, signMat, backMat,
      ]);
      plate.position.set(0, 2.38, 0.03);
      plate.castShadow = true;
      sg.add(pole, plate);
      sg.position.set(x, 0.15, z);
      sg.rotation.y = ry;
      root.add(sg);
    };
    addTrafficSign(4.45, -4.35, -Math.PI / 2, "sign_01");
    addTrafficSign(-4.45, -4.35, Math.PI / 2, "sign_02");

    // 5. Parked photorealistic cars (low draw-call CC-BY carros + Poly Haven covered_car)
    // Using pivot wrappers so internal GLB offsets never shift the car off-map!
    const priusPivot = wrapToLength(priusGltf.scene.clone(true), 4.45, { groundY: 0, alignLongestAxis: "z" });
    priusPivot.position.set(-2.55, 0, -7.8);
    root.add(priusPivot);

    const yarisPivot = wrapToLength(yarisGltf.scene.clone(true), 3.98, { groundY: 0, alignLongestAxis: "z" });
    yarisPivot.position.set(2.55, 0, -8.2);
    yarisPivot.rotation.y = Math.PI;
    root.add(yarisPivot);

    const covPivot = wrapToLength(coveredCarGltf.scene.clone(true), 4.3, { groundY: 0, alignLongestAxis: "z" });
    covPivot.position.set(2.65, 0, 7.2);
    covPivot.rotation.y = Math.PI;
    root.add(covPivot);

    // 6. Street furniture & urban clutter (sidewalk height = 0.15 m)
    const hydrantPivot = wrapToHeight(hydrantGltf.scene.clone(true), 0.78, { groundY: 0.15, centerXZ: true });
    hydrantPivot.position.set(4.55, 0.15, -6.2);
    root.add(hydrantPivot);

    const utilPivot = wrapToHeight(utilBoxGltf.scene.clone(true), 1.15, { groundY: 0.15, centerXZ: true });
    utilPivot.position.set(-4.65, 0.15, -5.0);
    utilPivot.rotation.y = Math.PI / 2;
    root.add(utilPivot);

    const benchPivot = wrapToHeight(benchGltf.scene.clone(true), 0.85, { groundY: 0.15, centerXZ: true });
    benchPivot.position.set(-7.6, 0.15, 5.2);
    benchPivot.rotation.y = Math.PI;
    root.add(benchPivot);

    const chalkPivot = wrapToHeight(chalkGltf.scene.clone(true), 1.05, { groundY: 0.15, centerXZ: true });
    chalkPivot.position.set(-5.2, 0.15, 5.1);
    chalkPivot.rotation.y = Math.PI * 0.82;
    root.add(chalkPivot);

    const barrierPivot = wrapToLength(barrierGltf.scene.clone(true), 2.2, { groundY: 0, alignLongestAxis: "x" });
    barrierPivot.position.set(-9.5, 0, 2.2);
    barrierPivot.rotation.y = 0.08;
    root.add(barrierPivot);

    // 7. Highlighted Trash Collection Point near NE sidewalk curb (clearly separated from sign!)
    const trashGroup = new THREE.Group();
    const canPivot = wrapToHeight(trashCanGltf.scene.clone(true), 0.92, { groundY: 0.15, centerXZ: true });
    canPivot.position.set(5.95, 0.15, -4.5);
    trashGroup.add(canPivot);

    const bag1Pivot = wrapToHeight(trashBagGltf.scene.clone(true), 0.56, { groundY: 0.15, centerXZ: true });
    bag1Pivot.position.set(6.95, 0.15, -4.45);
    trashGroup.add(bag1Pivot);

    const bag2Pivot = wrapToHeight(trashBagGltf.scene.clone(true), 0.48, { groundY: 0.15, centerXZ: true });
    bag2Pivot.position.set(6.65, 0.15, -4.82);
    bag2Pivot.rotation.y = 1.2;
    trashGroup.add(bag2Pivot);

    const trashRing = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.25, 36),
      new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    trashRing.rotation.x = -Math.PI / 2;
    trashRing.position.set(6.35, 0.17, -4.55);
    trashGroup.add(trashRing);
    root.add(trashGroup);

    // Extra dumpster inside SE Pocket Park / Waste Depot corner
    const dumpsterPivot = wrapToLength(dumpsterGltf.scene.clone(true), 2.0, { groundY: 0.15, alignLongestAxis: "x" });
    dumpsterPivot.position.set(6.3, 0.15, 9.2);
    root.add(dumpsterPivot);

    // 8. Botanical EZ-Trees (6.8m - 8.6m tall) wrapped in THREE.LOD + concrete tree pits
    const treeSpecs = [
      { x: 9.2, z: 6.4, preset: "Oak Medium", height: 8.4, seed: 101, y: 0.18 },
      { x: 9.6, z: 10.1, preset: "Ash Medium", height: 7.4, seed: 207, y: 0.18 },
      { x: -13.2, z: -6.8, preset: "Ash Medium", height: 7.8, seed: 311, y: 0.0 },
      { x: 13.4, z: -7.5, preset: "Oak Medium", height: 8.2, seed: 419, y: 0.0 },
      { x: -8.8, z: -22.5, preset: "Oak Medium", height: 8.8, seed: 523, y: 0.0 },
      { x: 8.8, z: -23.5, preset: "Ash Medium", height: 8.1, seed: 641, y: 0.0 },
    ];
    const pitGeo = new THREE.BoxGeometry(1.75, 0.12, 1.75);
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b332a, roughness: 0.98 });
    for (const ts of treeSpecs) {
      const pit = new THREE.Mesh(pitGeo, concreteMat);
      pit.position.set(ts.x, ts.y, ts.z);
      pit.receiveShadow = true;
      root.add(pit);

      const soil = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 1.38), soilMat);
      soil.position.set(ts.x, ts.y, ts.z);
      root.add(soil);

      try {
        const treeLOD = buildEZTreeLOD(ts.preset, ts.height, ts.seed);
        treeLOD.position.set(ts.x, ts.y, ts.z);
        root.add(treeLOD);
      } catch (err) {
        console.warn("EZ-Tree preset failed:", ts.preset, err);
      }
    }

    // Ground shrubs around SE pocket park
    for (const [sx, sz, sh] of [
      [5.3, 6.1, 0.82],
      [7.8, 5.8, 0.72],
      [10.2, 8.2, 0.92],
    ]) {
      const shPivot = wrapToHeight(shrubGltf.scene.clone(true), sh, { groundY: 0.15, centerXZ: true });
      shPivot.position.set(sx, 0.15, sz);
      shPivot.rotation.y = sx * 0.7;
      root.add(shPivot);
    }

    // 9. Trash Collection Robot (clearly visible, photorealistic scale ~1.25m tall)
    const robotPivot = wrapToHeight(robotGltf.scene.clone(true), 1.25, { groundY: 0, centerXZ: true });
    robotPivot.position.set(-0.9, 0, 1.4);
    robotPivot.rotation.y = Math.PI * 0.15;
    root.add(robotPivot);

    const robotRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.15, 40),
      new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    robotRing.rotation.x = -Math.PI / 2;
    robotRing.position.set(-0.9, 0.03, 1.4);
    root.add(robotRing);

    // 10. Pedestrians scaled strictly to 1.70 m on tiled sidewalks
    const manPivot = wrapToHeight(pedManGltf.scene.clone(true), 1.7, { groundY: 0.15, centerXZ: true });
    manPivot.position.set(-4.65, 0.15, -5.5);
    manPivot.rotation.y = Math.PI * 0.12;
    root.add(manPivot);

    const womanPivot = wrapToHeight(pedWomanGltf.scene.clone(true), 1.66, { groundY: 0.15, centerXZ: true });
    womanPivot.position.set(5.4, 0.15, 4.9);
    womanPivot.rotation.y = -Math.PI * 0.7;
    root.add(womanPivot);

    return root;
  }
}
