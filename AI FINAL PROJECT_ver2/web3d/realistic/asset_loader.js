import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export class AssetLoader {
  constructor(renderer) {
    this.renderer = renderer;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    this.rgbeLoader = new RGBELoader();
    this.textureLoader = new THREE.TextureLoader();
    this._gltfCache = new Map();
    this._texCache = new Map();
  }

  async loadHDRI(url) {
    const tex = await this.rgbeLoader.loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(tex);
    pmrem.dispose();
    return { envMap: envRT.texture, background: tex, dispose: () => { envRT.dispose(); tex.dispose(); } };
  }

  loadTexture(url, { isColor = false, repeatX = 1, repeatY = 1, rotation = 0 } = {}) {
    const key = `${url}|${isColor}|${repeatX}|${repeatY}|${rotation}`;
    if (this._texCache.has(key)) return this._texCache.get(key);
    const tex = this.textureLoader.load(url);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.rotation = rotation;
    tex.anisotropy = this.maxAnisotropy;
    this._texCache.set(key, tex);
    return tex;
  }

  loadPBRMaterial({
    basePath,
    colorFile = "color.jpg",
    normalFile = "normal.jpg",
    roughFile = "roughness.jpg",
    metalFile = null,
    repeatX = 1,
    repeatY = 1,
    normalScale = 1.0,
    roughness = 1.0,
    metalness = 0.0,
    colorTint = 0xffffff,
    envMapIntensity = 0.85,
  }) {
    const opts = { repeatX, repeatY };
    const mat = new THREE.MeshStandardMaterial({
      color: colorTint,
      map: this.loadTexture(`${basePath}/${colorFile}`, { ...opts, isColor: true }),
      normalMap: normalFile ? this.loadTexture(`${basePath}/${normalFile}`, opts) : null,
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: roughFile ? this.loadTexture(`${basePath}/${roughFile}`, opts) : null,
      metalnessMap: metalFile ? this.loadTexture(`${basePath}/${metalFile}`, opts) : null,
      roughness,
      metalness,
      envMapIntensity,
    });
    return mat;
  }

  loadGLTF(url) {
    if (this._gltfCache.has(url)) return this._gltfCache.get(url);
    const p = this.gltfLoader.loadAsync(url).then((gltf) => {
      gltf.scene.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          m.envMapIntensity = 0.9;
          if (m.map) m.map.anisotropy = this.maxAnisotropy;
        }
      });
      return gltf;
    });
    this._gltfCache.set(url, p);
    return p;
  }

  async cloneGLTF(url) {
    const gltf = await this.loadGLTF(url);
    return gltf.scene.clone(true);
  }
}

export function groundObject(obj, targetY = 0) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.y += targetY - box.min.y;
    obj.updateMatrixWorld(true);
  }
  return obj;
}

export function normalizeToHeight(obj, targetHeight, { groundY = 0, centerXZ = true } = {}) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 1e-4) {
    const s = targetHeight / size.y;
    obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
  }
  const scaledBox = new THREE.Box3().setFromObject(obj);
  scaledBox.getCenter(center);
  if (centerXZ) {
    obj.position.x -= center.x;
    obj.position.z -= center.z;
  }
  obj.position.y += groundY - scaledBox.min.y;
  obj.updateMatrixWorld(true);
  return obj;
}

export function normalizeToLength(obj, targetLength, { groundY = 0, alignLongestAxis = "z" } = {}) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  const longest = Math.max(size.x, size.z);
  if (longest > 1e-4) {
    const s = targetLength / longest;
    obj.scale.multiplyScalar(s);
    obj.updateMatrixWorld(true);
  }
  if (alignLongestAxis === "z" && size.x > size.z) {
    obj.rotation.y += Math.PI / 2;
    obj.updateMatrixWorld(true);
  } else if (alignLongestAxis === "x" && size.z > size.x) {
    obj.rotation.y += Math.PI / 2;
    obj.updateMatrixWorld(true);
  }
  const finalBox = new THREE.Box3().setFromObject(obj);
  const center = new THREE.Vector3();
  finalBox.getCenter(center);
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  obj.position.y += groundY - finalBox.min.y;
  obj.updateMatrixWorld(true);
  return obj;
}

export function wrapToHeight(obj, targetHeight, { groundY = 0, centerXZ = true } = {}) {
  const pivot = new THREE.Group();
  normalizeToHeight(obj, targetHeight, { groundY: 0, centerXZ });
  pivot.add(obj);
  pivot.position.y = groundY;
  return pivot;
}

export function wrapToLength(obj, targetLength, { groundY = 0, alignLongestAxis = "z" } = {}) {
  const pivot = new THREE.Group();
  normalizeToLength(obj, targetLength, { groundY: 0, alignLongestAxis });
  pivot.add(obj);
  pivot.position.y = groundY;
  return pivot;
}

export function findNodeByName(root, exactName) {
  let found = null;
  root.traverse((obj) => {
    if (!found && obj.name === exactName) found = obj;
  });
  return found;
}

export function cloneModuleByName(root, name, { resetPosition = true } = {}) {
  const src = findNodeByName(root, name);
  if (!src) return null;
  const clone = src.clone(true);
  if (resetPosition) {
    clone.position.set(0, 0, 0);
  }
  clone.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return clone;
}

export function extractPrefixGroup(root, prefix, { centerXZ = true, groundY = null, excludeNames = [] } = {}) {
  const exclude = new Set(excludeNames);
  const grp = new THREE.Group();
  root.traverse((obj) => {
    if (obj.isMesh && obj.name.startsWith(prefix) && !exclude.has(obj.name)) {
      const clone = obj.clone(true);
      clone.castShadow = true;
      clone.receiveShadow = true;
      grp.add(clone);
    }
  });
  if (grp.children.length === 0) return null;
  grp.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(grp);
  const center = new THREE.Vector3();
  box.getCenter(center);
  if (centerXZ) {
    for (const ch of grp.children) {
      ch.position.x -= center.x;
      ch.position.z -= center.z;
    }
  }
  if (groundY !== null) {
    const shiftY = groundY - box.min.y;
    for (const ch of grp.children) {
      ch.position.y += shiftY;
    }
  }
  return grp;
}

/**
 * Merges all descendant meshes of `root` by unique material (+ attribute layout)
 * so complex multi-node buildings/props collapse down to just a few draw calls.
 */
export function mergeObjectByMaterial(root, { castShadow = true, receiveShadow = true } = {}) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const fallback = [];

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) {
      const mClone = obj.clone(false);
      mClone.matrix.multiplyMatrices(invRoot, obj.matrixWorld);
      mClone.matrix.decompose(mClone.position, mClone.quaternion, mClone.scale);
      mClone.castShadow = castShadow;
      mClone.receiveShadow = receiveShadow;
      fallback.push(mClone);
      return;
    }

    const srcGeo = obj.geometry;
    const pos = srcGeo.getAttribute("position");
    if (!pos) return;

    let g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(relMat);

    if (!g.getAttribute("normal")) {
      g.computeVertexNormals();
    }

    const hasUV = Boolean(g.getAttribute("uv"));
    const keep = new Set(["position", "normal"]);
    if (hasUV) keep.add("uv");
    for (const attrName of Object.keys(g.attributes)) {
      if (!keep.has(attrName)) {
        g.deleteAttribute(attrName);
        continue;
      }
      const attr = g.getAttribute(attrName);
      if (!(attr.array instanceof Float32Array)) {
        const f32 = new Float32Array(attr.count * attr.itemSize);
        for (let i = 0; i < attr.count; i++) {
          f32[i * attr.itemSize] = attr.getX(i);
          if (attr.itemSize >= 2) f32[i * attr.itemSize + 1] = attr.getY(i);
          if (attr.itemSize >= 3) f32[i * attr.itemSize + 2] = attr.getZ(i);
        }
        g.setAttribute(attrName, new THREE.BufferAttribute(f32, attr.itemSize));
      }
    }

    const key = `${obj.material.uuid}|${hasUV ? 1 : 0}`;
    if (!buckets.has(key)) {
      buckets.set(key, { material: obj.material, geos: [] });
    }
    buckets.get(key).geos.push(g);
  });

  const out = new THREE.Group();
  for (const bucket of buckets.values()) {
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (merged) {
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      out.add(mesh);
    } else {
      for (const g of bucket.geos) {
        const mesh = new THREE.Mesh(g, bucket.material);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        out.add(mesh);
      }
    }
  }
  for (const m of fallback) out.add(m);
  return out;
}

/**
 * Instances a multi-mesh prototype group across an array of transforms:
 * [{ x, y, z, ry, sx, sy, sz }, ...].
 * Preserves each child mesh's local matrix relative to `protoGroup`.
 */
export function createInstancedFromObject(
  protoGroup,
  transforms,
  { castShadow = true, receiveShadow = true } = {}
) {
  const out = new THREE.Group();
  if (!protoGroup || !transforms || transforms.length === 0) return out;

  protoGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(protoGroup.matrixWorld).invert();
  const children = [];
  protoGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) return;
    const localMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    children.push({ geometry: obj.geometry, material: obj.material, localMat });
  });

  const instMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  for (const ch of children) {
    const inst = new THREE.InstancedMesh(ch.geometry, ch.material, transforms.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      pos.set(t.x || 0, t.y || 0, t.z || 0);
      euler.set(t.rx || 0, t.ry || 0, t.rz || 0);
      quat.setFromEuler(euler);
      scale.set(
        t.sx !== undefined ? t.sx : 1,
        t.sy !== undefined ? t.sy : 1,
        t.sz !== undefined ? t.sz : 1
      );
      instMat.compose(pos, quat, scale);
      finalMat.multiplyMatrices(instMat, ch.localMat);
      inst.setMatrixAt(i, finalMat);
    }
    inst.instanceMatrix.needsUpdate = true;
    out.add(inst);
  }
  return out;
}
