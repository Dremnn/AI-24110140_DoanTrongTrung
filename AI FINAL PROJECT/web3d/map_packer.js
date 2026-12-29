import { BUILDING_PREFABS } from "/models/buildings.js";
import { NATURE_PREFABS } from "/models/nature.js";

export const PREFAB_REGISTRY = {
  ...BUILDING_PREFABS,
  ...NATURE_PREFABS,
  luxury_apt_2x2: { spanR: 2, spanC: 2, create: BUILDING_PREFABS.apartment_2x2.create },
  grass_1x1: { spanR: 1, spanC: 1, create: NATURE_PREFABS.bush_cluster.create },
};

function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canFit(grid, occupied, r, c, spanR, spanC, interiorOnly = false) {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (r < 0 || c < 0 || r + spanR > rows || c + spanC > cols) return false;
  for (let rr = r; rr < r + spanR; rr++) {
    for (let cc = c; cc < c + spanC; cc++) {
      if (interiorOnly && (rr === 0 || cc === 0 || rr === rows - 1 || cc === cols - 1)) {
        return false;
      }
      if (grid[rr][cc] !== 3 || occupied[rr][cc]) return false;
    }
  }
  return true;
}

function markOccupied(occupied, r, c, spanR, spanC) {
  for (let rr = r; rr < r + spanR; rr++) {
    for (let cc = c; cc < c + spanC; cc++) {
      occupied[rr][cc] = true;
    }
  }
}

function tileRoadScore(grid, r, c) {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (r < 0 || c < 0 || r >= rows || c >= cols) return 0;
  const cell = grid[r][c];
  if (cell === 6) return 0;
  if (cell === 0) return 3;
  if (cell === 1 || cell === 4 || cell === 5) return 2;
  if (cell === 2) return 1;
  return 0;
}

function chooseFacingRotation(grid, r, c, spanR, spanC, rng) {
  let south = 0;
  let north = 0;
  let east = 0;
  let west = 0;

  for (let cc = c; cc < c + spanC; cc++) {
    south += tileRoadScore(grid, r + spanR, cc);
    north += tileRoadScore(grid, r - 1, cc);
  }
  for (let rr = r; rr < r + spanR; rr++) {
    east += tileRoadScore(grid, rr, c + spanC);
    west += tileRoadScore(grid, rr, c - 1);
  }

  let candidates;
  if (spanC > spanR) {
    candidates = [
      { rot: 0, score: south },
      { rot: Math.PI, score: north },
    ];
  } else if (spanR > spanC) {
    candidates = [
      { rot: Math.PI / 2, score: east },
      { rot: -Math.PI / 2, score: west },
    ];
  } else {
    candidates = [
      { rot: 0, score: south },
      { rot: Math.PI, score: north },
      { rot: Math.PI / 2, score: east },
      { rot: -Math.PI / 2, score: west },
    ];
  }

  const maxScore = Math.max(...candidates.map((x) => x.score));
  const best = candidates.filter((x) => x.score === maxScore);
  return best[Math.floor(rng() * best.length)].rot;
}

function pickWeighted(options, rng) {
  const total = options.reduce((acc, item) => acc + item.w, 0);
  let roll = rng() * total;
  for (const item of options) {
    roll -= item.w;
    if (roll <= 0) return item.id;
  }
  return options[options.length - 1].id;
}

export function packCityBlocks(mapData) {
  const grid = mapData.grid || [];
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const rng = createSeededRng(hashSeed(`${mapData.id || "city"}:${rows}x${cols}`));

  const occupied = Array.from({ length: rows }, () => Array(cols).fill(false));
  const placements = [];

  // 1. Apply manual structures from JSON if provided
  for (const st of mapData.structures || []) {
    const spec = PREFAB_REGISTRY[st.prefab];
    if (!spec) continue;
    const isVert = Boolean(st.vertical);
    const spanR = st.spanR || (isVert ? spec.spanC : spec.spanR);
    const spanC = st.spanC || (isVert ? spec.spanR : spec.spanC);
    if (!canFit(grid, occupied, st.r, st.c, spanR, spanC, false)) continue;

    markOccupied(occupied, st.r, st.c, spanR, spanC);
    const rot =
      typeof st.rot === "number"
        ? (st.rot * Math.PI) / 180
        : chooseFacingRotation(grid, st.r, st.c, spanR, spanC, rng);

    placements.push({
      prefab: st.prefab,
      r: st.r,
      c: st.c,
      spanR,
      spanC,
      rot,
      seed: Math.floor(rng() * 1e9),
    });
  }

  // 2. Pack interior 2x2 large buildings & mini parks
  for (let r = 1; r < rows - 2; r++) {
    for (let c = 1; c < cols - 2; c++) {
      if (!canFit(grid, occupied, r, c, 2, 2, true)) continue;
      if (rng() > 0.72) continue;

      const prefab = pickWeighted(
        [
          { id: "apartment_2x2", w: 38 },
          { id: "villa_2x2", w: 37 },
          { id: "park_2x2", w: 25 },
        ],
        rng
      );
      markOccupied(occupied, r, c, 2, 2);
      placements.push({
        prefab,
        r,
        c,
        spanR: 2,
        spanC: 2,
        rot: chooseFacingRotation(grid, r, c, 2, 2, rng),
        seed: Math.floor(rng() * 1e9),
      });
    }
  }

  // 3. Pack interior 1x2 and 2x1 row houses & minimarts
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] !== 3 || occupied[r][c]) continue;
      const fitH = canFit(grid, occupied, r, c, 1, 2, true);
      const fitV = canFit(grid, occupied, r, c, 2, 1, true);
      if (!fitH && !fitV) continue;
      if (rng() > 0.65) continue;

      const useVert = fitV && (!fitH || rng() < 0.45);
      const spanR = useVert ? 2 : 1;
      const spanC = useVert ? 1 : 2;
      const prefab = pickWeighted(
        [
          { id: "townhouse_1x2", w: 68 },
          { id: "minimart_1x2", w: 32 },
        ],
        rng
      );

      markOccupied(occupied, r, c, spanR, spanC);
      placements.push({
        prefab,
        r,
        c,
        spanR,
        spanC,
        rot: chooseFacingRotation(grid, r, c, spanR, spanC, rng),
        seed: Math.floor(rng() * 1e9),
      });
    }
  }

  // 4. Fill remaining 1x1 cells (cell === 3 only; skip cell === 6 outside map)
  const isEdgeLot = (r, c) => {
    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) return true;
    return (
      grid[r - 1][c] === 6 ||
      grid[r + 1][c] === 6 ||
      grid[r][c - 1] === 6 ||
      grid[r][c + 1] === 6
    );
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 3 || occupied[r][c]) continue;
      const isBorder = isEdgeLot(r, c);

      const prefab = isBorder
        ? pickWeighted(
            [
              { id: "pine_tall", w: 36 },
              { id: "oak_wide", w: 28 },
              { id: "tree_small", w: 18 },
              { id: "bush_cluster", w: 14 },
              { id: "house_1x1", w: 4 },
            ],
            rng
          )
        : pickWeighted(
            [
              { id: "house_1x1", w: 36 },
              { id: "modern_1x1", w: 30 },
              { id: "pine_tall", w: 11 },
              { id: "oak_wide", w: 11 },
              { id: "tree_small", w: 7 },
              { id: "bush_cluster", w: 5 },
            ],
            rng
          );

      markOccupied(occupied, r, c, 1, 1);
      placements.push({
        prefab,
        r,
        c,
        spanR: 1,
        spanC: 1,
        rot: chooseFacingRotation(grid, r, c, 1, 1, rng),
        seed: Math.floor(rng() * 1e9),
      });
    }
  }

  return placements;
}

export function createPrefabMesh(placement) {
  const spec = PREFAB_REGISTRY[placement.prefab];
  if (!spec) return null;
  const rng = createSeededRng(placement.seed || 1);
  const mesh = spec.create(rng);
  mesh.rotation.y = placement.rot || 0;
  return mesh;
}
