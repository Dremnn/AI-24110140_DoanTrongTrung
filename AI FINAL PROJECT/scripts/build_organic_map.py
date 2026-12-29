"""
Generates the organic, non-rectangular 32x28 residential_city.json map
with cell code 6 = OUTSIDE (hills in NW/SW, winding river in East/SE).
Run: python scripts/build_organic_map.py
"""
from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from core.grid_map import ALLEY, BUILDING, CHARGER, DEPOT, MAIN_ROAD, OUTSIDE, RESTRICTED, GridMap

ROWS = 32
COLS = 28

# Inclusive (c_start, c_end) land span per row for an organic silhouette
# with North-Central peninsula, West bulge, East riverfront overlook, South peninsula,
# NW/SW hill cutouts, and NE/SE winding river cutout.
ROW_SPANS: list[tuple[int, int]] = [
    (11, 16),  # r=0  outer tip of North peninsula
    (9, 18),   # r=1
    (8, 19),   # r=2
    (8, 19),   # r=3
    (8, 19),   # r=4
    (7, 19),   # r=5
    (5, 19),   # r=6
    (4, 20),   # r=7  West shoulder widening
    (2, 21),   # r=8
    (1, 21),   # r=9
    (1, 22),   # r=10 River curves out east
    (1, 22),   # r=11
    (1, 23),   # r=12
    (1, 24),   # r=13
    (1, 25),   # r=14 Riverfront overlook bulge
    (1, 25),   # r=15
    (1, 24),   # r=16
    (2, 22),   # r=17 River curves back west
    (2, 21),   # r=18
    (3, 21),   # r=19
    (4, 20),   # r=20
    (4, 20),   # r=21
    (6, 20),   # r=22
    (9, 19),   # r=23 South peninsula begins (SW meadow cutout)
    (9, 19),   # r=24
    (9, 19),   # r=25
    (9, 19),   # r=26
    (10, 19),  # r=27
    (10, 18),  # r=28
    (11, 18),  # r=29
    (11, 17),  # r=30
    (12, 16),  # r=31 outer tip of South peninsula
]

PREFAB_SPANS = {
    "apartment_2x2": (2, 2),
    "luxury_apt_2x2": (2, 2),
    "villa_2x2": (2, 2),
    "park_2x2": (2, 2),
    "townhouse_1x2": (1, 2),
    "minimart_1x2": (1, 2),
}


def build_grid() -> list[list[int]]:
    grid = [[OUTSIDE for _ in range(COLS)] for _ in range(ROWS)]
    for r, (c0, c1) in enumerate(ROW_SPANS):
        for c in range(c0, c1 + 1):
            grid[r][c] = BUILDING

    def set_rect(r0: int, r1: int, c0: int, c1: int, val: int) -> None:
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                if 0 <= r < ROWS and 0 <= c < COLS and grid[r][c] != OUTSIDE:
                    grid[r][c] = val

    # Grand N-S Avenue (2 lanes wide) connecting North & South peninsulas
    set_rect(2, 29, 12, 13, MAIN_ROAD)
    # Grand E-W Avenue (2 lanes wide) connecting West entrance to Riverfront Overlook
    set_rect(14, 15, 2, 24, MAIN_ROAD)

    # North peninsula ring road
    set_rect(2, 2, 10, 17, MAIN_ROAD)
    set_rect(2, 9, 9, 9, MAIN_ROAD)
    set_rect(2, 9, 18, 18, MAIN_ROAD)
    set_rect(5, 5, 9, 18, MAIN_ROAD)

    # West & East collector avenues
    set_rect(9, 9, 2, 20, MAIN_ROAD)
    set_rect(20, 20, 5, 19, MAIN_ROAD)
    set_rect(9, 20, 5, 5, MAIN_ROAD)
    set_rect(9, 20, 19, 19, MAIN_ROAD)
    set_rect(9, 15, 2, 2, MAIN_ROAD)
    set_rect(14, 16, 23, 23, MAIN_ROAD)

    # South peninsula loop
    set_rect(20, 26, 10, 10, MAIN_ROAD)
    set_rect(20, 26, 18, 18, MAIN_ROAD)
    set_rect(25, 25, 10, 18, MAIN_ROAD)
    set_rect(25, 29, 12, 12, MAIN_ROAD)
    set_rect(25, 29, 17, 17, MAIN_ROAD)
    set_rect(29, 29, 12, 17, MAIN_ROAD)

    # Residential alleys & restricted zones (high AI cost, still walkable)
    set_rect(12, 12, 2, 5, ALLEY)
    set_rect(17, 17, 5, 12, ALLEY)
    set_rect(17, 17, 8, 9, RESTRICTED)
    set_rect(11, 11, 13, 19, ALLEY)
    set_rect(11, 11, 15, 16, RESTRICTED)
    set_rect(18, 18, 13, 19, ALLEY)
    set_rect(18, 18, 16, 17, RESTRICTED)
    set_rect(22, 22, 10, 18, ALLEY)
    set_rect(22, 22, 13, 15, RESTRICTED)
    set_rect(5, 5, 14, 15, RESTRICTED)

    # Depots & Chargers (thêm trạm sạc khu Nam [25, 10])
    grid[14][2] = DEPOT
    grid[29][17] = DEPOT
    grid[2][13] = CHARGER
    grid[15][24] = CHARGER
    grid[25][10] = CHARGER

    # Keep small outer tip rows cleanly as cell=3 buffer or outside
    return grid


def choose_structures(grid: list[list[int]]) -> list[dict]:
    occupied: set[tuple[int, int]] = set()
    structures: list[dict] = []

    def try_place(prefab: str, r: int, c: int) -> bool:
        sr, sc = PREFAB_SPANS[prefab]
        for rr in range(r, r + sr):
            for cc in range(c, c + sc):
                if not (0 <= rr < ROWS and 0 <= cc < COLS):
                    return False
                if grid[rr][cc] != BUILDING or (rr, cc) in occupied:
                    return False
        for rr in range(r, r + sr):
            for cc in range(c, c + sc):
                occupied.add((rr, cc))
        structures.append({"prefab": prefab, "r": r, "c": c})
        return True

    # Hand-picked curated landmarks across each district
    landmarks = [
        # North peninsula (townhouses, minimart, mini park)
        ("townhouse_1x2", 3, 10),
        ("minimart_1x2", 3, 14),
        ("townhouse_1x2", 3, 16),
        ("apartment_2x2", 6, 10),
        ("park_2x2", 6, 14),
        ("villa_2x2", 6, 16),
        # NW & West Urban District
        ("apartment_2x2", 10, 3),
        ("apartment_2x2", 10, 6),
        ("apartment_2x2", 10, 8),
        ("apartment_2x2", 10, 10),
        ("minimart_1x2", 12, 6),
        ("townhouse_1x2", 12, 8),
        ("minimart_1x2", 12, 10),
        ("townhouse_1x2", 16, 6),
        ("minimart_1x2", 16, 8),
        ("townhouse_1x2", 16, 10),
        ("apartment_2x2", 18, 6),
        ("apartment_2x2", 18, 8),
        ("villa_2x2", 18, 10),
        # Central-East Park & Riverside Villas
        ("park_2x2", 12, 14),
        ("park_2x2", 12, 16),
        ("villa_2x2", 10, 20),
        ("minimart_1x2", 12, 20),
        ("villa_2x2", 16, 14),
        ("villa_2x2", 16, 16),
        ("villa_2x2", 16, 20),
        # South Peninsula
        ("villa_2x2", 23, 14),
        ("park_2x2", 23, 16),
        ("townhouse_1x2", 21, 14),
        ("minimart_1x2", 21, 16),
        ("villa_2x2", 26, 13),
        ("villa_2x2", 26, 15),
    ]
    for prefab, r, c in landmarks:
        try_place(prefab, r, c)

    return structures


def main() -> None:
    grid = build_grid()
    structures = choose_structures(grid)

    depots = [[14, 2], [29, 17]]
    chargers = [[2, 13], [15, 24], [25, 10]]

    robots = [
        {
            "id": "R1",
            "name": "EcoBot-01",
            "start": [14, 2],
            "max_capacity": 65,
            "max_battery": 190,
            "sensor_radius": 3,
            "color": "#38bdf8",
        },
        {
            "id": "R2",
            "name": "EcoBot-02",
            "start": [29, 17],
            "max_capacity": 80,
            "max_battery": 200,
            "sensor_radius": 3,
            "color": "#a855f7",
        },
    ]

    trash_points = [
        {"id": "T1", "pos": [5, 10], "weight": 20, "priority": 2, "label": "Bán đảo Bắc - Tây"},
        {"id": "T2", "pos": [5, 16], "weight": 25, "priority": 3, "label": "Bán đảo Bắc - Đông"},
        {"id": "T3", "pos": [9, 6], "weight": 20, "priority": 1, "label": "Khu Chung cư Tây Bắc"},
        {"id": "T4", "pos": [12, 3], "weight": 20, "priority": 2, "label": "Hẻm Tây"},
        {"id": "T5", "pos": [14, 9], "weight": 15, "priority": 1, "label": "Đại lộ Tây"},
        {"id": "T6", "pos": [15, 21], "weight": 20, "priority": 2, "label": "Bờ sông Đông"},
        {"id": "T7", "pos": [17, 10], "weight": 25, "priority": 3, "label": "Khu Nhà phố Tây Nam"},
        {"id": "T8", "pos": [20, 15], "weight": 20, "priority": 2, "label": "Giao lộ Công viên Nam"},
        {"id": "T9", "pos": [25, 11], "weight": 25, "priority": 3, "label": "Bán đảo Nam - Tây"},
        {"id": "T10", "pos": [25, 17], "weight": 20, "priority": 1, "label": "Bán đảo Nam - Đông"},
        {"id": "T11", "pos": [2, 17], "weight": 20, "priority": 2, "label": "Cực Bắc - Đông"},
        {"id": "T12", "pos": [11, 19], "weight": 15, "priority": 1, "label": "Hẻm Công viên Đông"},
        {"id": "T13", "pos": [18, 15], "weight": 20, "priority": 3, "label": "Khu Biệt thự Trung tâm"},
        {"id": "T14", "pos": [29, 13], "weight": 25, "priority": 2, "label": "Cực Nam - Tây"},
    ]

    # Hidden obstacles on multi-route avenues (never cutting off a peninsula)
    hidden_obstacles = [
        [14, 16],
        [9, 14],
        [20, 9],
        [18, 12],
        [5, 13],
        [25, 14],
    ]

    # Closed-loop circuits (every consecutive step including wrap-around is Manhattan distance 1 & walkable!)
    # V1: Clockwise West-Central Ring Loop (14,5)->(14,19)->(20,19)->(20,5)->(15,5)
    v1_loop = (
        [[14, c] for c in range(5, 20)]
        + [[r, 19] for r in range(15, 21)]
        + [[20, c] for c in range(18, 4, -1)]
        + [[r, 5] for r in range(19, 14, -1)]
    )
    # V2: North-South Grand Loop (North ring -> central avenue -> South peninsula -> return)
    v2_loop = (
        [[5, c] for c in range(12, 19)]
        + [[r, 18] for r in range(6, 10)]
        + [[9, c] for c in range(17, 12, -1)]
        + [[r, 13] for r in range(10, 26)]
        + [[25, c] for c in range(14, 19)]
        + [[r, 18] for r in range(24, 19, -1)]
        + [[20, c] for c in range(17, 11, -1)]
        + [[r, 12] for r in range(19, 5, -1)]
    )

    # V3: North Peninsula Loop (2,9)->(2,18)->(5,18)->(5,9)->(3,9)
    v3_loop = (
        [[2, c] for c in range(9, 19)]
        + [[r, 18] for r in range(3, 6)]
        + [[5, c] for c in range(17, 8, -1)]
        + [[r, 9] for r in range(4, 2, -1)]
    )
    # V4: South Peninsula Loop (25,12)->(25,17)->(29,17)->(29,12)->(26,12)
    v4_loop = (
        [[25, c] for c in range(12, 18)]
        + [[r, 17] for r in range(26, 30)]
        + [[29, c] for c in range(16, 11, -1)]
        + [[r, 12] for r in range(28, 25, -1)]
    )

    # P1: Vòng quanh khối Công viên & Biệt thự Đông-Trung tâm (r=11..14, c=13..19) - vỉa hè liên tục 4 mặt
    p1_loop = (
        [[11, c] for c in range(13, 20)]
        + [[r, 19] for r in range(12, 15)]
        + [[14, c] for c in range(18, 12, -1)]
        + [[r, 13] for r in range(13, 11, -1)]
    )
    # P2: Vòng quanh cụm Nhà phố & Tạp hóa Tây (r=15..17, c=5..12) - vỉa hè liên tục 4 mặt
    p2_loop = (
        [[15, c] for c in range(5, 13)]
        + [[r, 12] for r in range(16, 18)]
        + [[17, c] for c in range(11, 4, -1)]
        + [[16, 5]]
    )
    # P3: Vòng quanh cụm Công viên & Biệt thự Nam-Đông (r=22..25, c=13..18) - vỉa hè liên tục 4 mặt
    p3_loop = (
        [[22, c] for c in range(13, 19)]
        + [[r, 18] for r in range(23, 26)]
        + [[25, c] for c in range(17, 12, -1)]
        + [[r, 13] for r in range(24, 22, -1)]
    )

    dynamic_agents = [
        {
            "id": "V1",
            "kind": "vehicle",
            "pos": v1_loop[0],
            "patrol": v1_loop,
        },
        {
            "id": "V2",
            "kind": "vehicle",
            "pos": v2_loop[0],
            "patrol": v2_loop,
        },
        {
            "id": "V3",
            "kind": "vehicle",
            "pos": v3_loop[0],
            "patrol": v3_loop,
        },
        {
            "id": "V4",
            "kind": "vehicle",
            "pos": v4_loop[0],
            "patrol": v4_loop,
        },
        {
            "id": "P1",
            "kind": "pedestrian",
            "pos": p1_loop[0],
            "patrol": p1_loop,
        },
        {
            "id": "P2",
            "kind": "pedestrian",
            "pos": p2_loop[0],
            "patrol": p2_loop,
        },
        {
            "id": "P3",
            "kind": "pedestrian",
            "pos": p3_loop[0],
            "patrol": p3_loop,
        },
    ]

    data = {
        "id": "residential_city",
        "name": "Khu đô thị Ven Sông (32×28)",
        "description": "Bản đồ khu đô thị không vuông 32×28 có viền lồi lõm tự nhiên (mã ô 6 = ngoài bản đồ), bán đảo Bắc/Nam, mũi ngắm sông phía Đông và đồi xanh Tây Bắc/Tây Nam.",
        "grid": grid,
        "depots": depots,
        "chargers": chargers,
        "robots": robots,
        "trash_points": trash_points,
        "structures": structures,
        "hidden_obstacles": hidden_obstacles,
        "dynamic_agents": dynamic_agents,
    }

    gm = GridMap.from_dict(data)
    # Validate connectivity from Depot 1 even with all hidden obstacles blocked
    blocked = {tuple(p) for p in hidden_obstacles}
    start = tuple(depots[0])
    seen = {start}
    q = deque([start])
    while q:
        r, c = q.popleft()
        for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            nr, nc = r + dr, c + dc
            if (nr, nc) not in seen and gm.is_walkable(nr, nc, extra_blocked=blocked):
                seen.add((nr, nc))
                q.append((nr, nc))

    for label, pts in [
        ("depots", depots),
        ("chargers", chargers),
        ("trash", [t["pos"] for t in trash_points]),
    ]:
        for p in pts:
            assert tuple(p) in seen, f"Unreachable {label} {p} with hidden obstacles!"

    for ob in hidden_obstacles:
        assert gm.is_walkable(*ob), f"Hidden obstacle not walkable: {ob}"

    for ag in dynamic_agents:
        patrol = ag["patrol"]
        for p in patrol:
            assert gm.is_walkable(*p), f"Agent {ag['id']} patrol non-walkable: {p}"
        for i in range(len(patrol)):
            a = patrol[i]
            b = patrol[(i + 1) % len(patrol)]
            dist = abs(a[0] - b[0]) + abs(a[1] - b[1])
            assert dist == 1, f"Agent {ag['id']} loop discontinuity at {i}: {a} -> {b} (dist={dist})"

    outside_cnt = sum(cell == OUTSIDE for row in grid for cell in row)
    walk_cnt = sum(cell in (0, 1, 2, 4, 5) for row in grid for cell in row)
    print(f"Generated 32x28 map: outside={outside_cnt}, walkable={walk_cnt}, structures={len(structures)}")

    out_path = BASE_DIR / "maps" / "residential_city.json"
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
