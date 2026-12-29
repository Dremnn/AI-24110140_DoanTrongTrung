"""
Kiểm thử đơn vị và tích hợp cho hệ thống mô phỏng T6 trên bản đồ cố định residential_city.json:
- Toàn bộ 9 thuật toán thuộc 6 nhóm + chế độ tích hợp AutoPipeline (4 tầng)
- Kiểm tra không chồng lấp 42 công trình quy hoạch
- Tái lập lộ trình trực tiếp (replan_from_state & POST /api/sim/replan)
- Benchmark CSV/Markdown (simulation/benchmark.py)
- HTTP REST API & toàn bộ tài nguyên tĩnh web3d/
"""
from __future__ import annotations

import json
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))

from algorithms.csp import backtracking_csp
from algorithms.local_search import hill_climbing, simulated_annealing
from core.grid_map import GridMap
from core.trash_problems import MultiRobotCSP, TrashRouteProblem
from main import create_server
from simulation.benchmark import run_benchmarks
from simulation.engine import (
    ALGORITHM_CATALOG,
    compare_algorithms,
    replan_from_state,
    run_full_mission,
    run_single_target,
)

MAP_PATH = PROJECT_DIR / "maps" / "residential_city.json"
MAP_ID = "residential_city"
PREFAB_SPANS = {
    "apartment_2x2": (2, 2),
    "luxury_apt_2x2": (2, 2),
    "villa_2x2": (2, 2),
    "park_2x2": (2, 2),
    "townhouse_1x2": (1, 2),
    "minimart_1x2": (1, 2),
}


class TestFixedMapAndCore(unittest.TestCase):
    def test_single_flagship_map_valid_and_no_overlap(self) -> None:
        gm = GridMap.from_json(MAP_PATH)
        self.assertEqual(gm.rows, 32)
        self.assertEqual(gm.cols, 28)
        self.assertEqual(len(gm.robots), 2)
        self.assertEqual(len(gm.trash_points), 14)
        self.assertTrue(gm.hidden_obstacles)
        self.assertTrue(gm.dynamic_agents)

        outside_cells = [
            (r, c)
            for r in range(gm.rows)
            for c in range(gm.cols)
            if gm.cell_type(r, c) == 6
        ]
        self.assertGreater(len(outside_cells), 100, "Map must be non-rectangular with OUTSIDE=6 cells")
        for r, c in outside_cells:
            self.assertFalse(gm.is_walkable(r, c))
            self.assertEqual(gm.move_cost(r, c), float("inf"))
            self.assertEqual(gm.battery_cost(r, c), float("inf"))

        for pos in gm.depots + gm.chargers + gm.hidden_obstacles:
            self.assertTrue(gm.is_walkable(*pos), f"non-walkable {pos}")
        for rb in gm.robots:
            self.assertTrue(gm.is_walkable(*rb.start), f"robot start {rb.start}")
        for tp in gm.trash_points:
            self.assertTrue(gm.is_walkable(*tp.pos), f"trash {tp.id} at {tp.pos}")
        for ag in gm.dynamic_agents:
            self.assertTrue(gm.is_walkable(*ag.pos), f"agent {ag.id} at {ag.pos}")
            for p in ag.patrol:
                self.assertTrue(gm.is_walkable(*p), f"agent patrol {ag.id} at {p}")

        occupied: set[tuple[int, int]] = set()
        for st in gm.structures:
            sr, sc = PREFAB_SPANS[st["prefab"]]
            for rr in range(st["r"], st["r"] + sr):
                for cc in range(st["c"], st["c"] + sc):
                    self.assertEqual(gm.cell_type(rr, cc), 3, f"structure not on cell 3: {st}")
                    self.assertNotIn((rr, cc), occupied, f"overlap at {(rr, cc)}: {st}")
                    occupied.add((rr, cc))


class TestAllAlgorithmsAndPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.gm = GridMap.from_json(MAP_PATH)

    def _assert_valid_path(self, path: list[list[int]], allow_wait: bool = False) -> None:
        self.assertGreaterEqual(len(path), 1)
        for idx, (r, c) in enumerate(path):
            self.assertTrue(self.gm.is_walkable(r, c))
            if idx > 0:
                pr, pc = path[idx - 1]
                dist = abs(r - pr) + abs(c - pc)
                if allow_wait:
                    self.assertLessEqual(dist, 1)
                else:
                    self.assertEqual(dist, 1)

    def test_uninformed_and_informed(self) -> None:
        for tp in self.gm.trash_points:
            b = run_single_target(self.gm, "BFS", target_id=tp.id)
            d = run_single_target(self.gm, "DFS", target_id=tp.id)
            u = run_single_target(self.gm, "UCS", target_id=tp.id)
            g = run_single_target(self.gm, "Greedy", target_id=tp.id)
            a = run_single_target(self.gm, "AStar", target_id=tp.id)
            r = run_single_target(self.gm, "RBFS", target_id=tp.id)
            for res in (b, d, u, g, a, r):
                self.assertTrue(res["found"], f"{tp.id}/{res['algorithm']} failed")
                self._assert_valid_path(res["path"])

            self.assertLessEqual(b["steps"], u["steps"])
            self.assertLessEqual(b["steps"], d["steps"])
            self.assertEqual(a["total_cost"], u["total_cost"])
            self.assertEqual(r["total_cost"], a["total_cost"])
            self.assertLessEqual(a["total_cost"], b["total_cost"])
            self.assertLessEqual(u["total_cost"], g["total_cost"])

        b2 = run_single_target(self.gm, "BFS", target_id="T7")
        u2 = run_single_target(self.gm, "UCS", target_id="T7")
        a2 = run_single_target(self.gm, "AStar", target_id="T7")
        self.assertLess(b2["steps"], u2["steps"])
        self.assertLess(u2["total_cost"], b2["total_cost"])
        self.assertLessEqual(a2["nodes_expanded"], u2["nodes_expanded"])

    def test_local_search(self) -> None:
        prob = TrashRouteProblem(self.gm, self.gm.robots[0])
        expected_ids = sorted(tp.id for tp in self.gm.trash_points)
        for fn in (hill_climbing, simulated_annealing):
            opt = fn(prob)
            self.assertLessEqual(opt["best_cost"], opt["initial_cost"])
            self.assertEqual(sorted(opt["best_order"]), expected_ids)

        for algo in ("HillClimbing", "SimulatedAnnealing"):
            res = run_full_mission(self.gm, algo)
            self.assertTrue(res["completed"])
            self.assertEqual(res["summary"]["trash_collected"], 14)

    def test_csp_multi_robot(self) -> None:
        csp = MultiRobotCSP(self.gm)
        csp_res = backtracking_csp(csp)
        self.assertTrue(csp_res["solved"])
        self.assertEqual(len(csp_res["assignment"]), 14)
        for rb in self.gm.robots:
            self.assertGreater(len(csp_res["robot_tasks"][rb.id]), 0)

        mission = run_full_mission(self.gm, "BacktrackingCSP")
        self.assertTrue(mission["completed"])
        self.assertEqual(mission["summary"]["trash_collected"], 14)

    def test_complex_env_online_replan(self) -> None:
        single = run_single_target(self.gm, "OnlineReplan", target_id="T2")
        self.assertTrue(single["found"])
        self._assert_valid_path(single["path"])
        self.assertGreaterEqual(single["replan_count"], 1)
        obs_set = {tuple(p) for p in single["newly_discovered_obstacles"]}
        for pt in single["path"]:
            self.assertNotIn(tuple(pt), obs_set)

        mission = run_full_mission(self.gm, "OnlineReplan")
        self.assertTrue(mission["completed"])
        self.assertEqual(mission["summary"]["trash_collected"], 14)

    def test_adversarial_alpha_beta(self) -> None:
        single = run_single_target(self.gm, "AlphaBeta", target_id="T2")
        self.assertTrue(single["found"])
        self._assert_valid_path(single["path"], allow_wait=True)
        self.assertEqual(single["collisions"], 0)

        mission = run_full_mission(self.gm, "AlphaBeta")
        self.assertTrue(mission["completed"])
        self.assertEqual(mission["collisions"], 0)
        self.assertGreaterEqual(mission["alpha_beta_calls"], 1)
        self.assertEqual(mission["summary"]["trash_collected"], 14)

    def test_auto_pipeline_four_layers(self) -> None:
        res = run_full_mission(self.gm, "AutoPipeline")
        self.assertTrue(res["completed"], res["message"])
        self.assertEqual(res["summary"]["trash_collected"], 14)
        self.assertEqual(res["collisions"], 0)
        self.assertGreaterEqual(res["replan_count"], 1)
        self.assertTrue(res["csp_info"]["solved"])
        self.assertEqual(len(res["multi_paths"]), 2)
        for rb in self.gm.robots:
            self.assertGreater(len(res["csp_info"]["robot_tasks"][rb.id]), 0)

    def test_live_replan_from_state(self) -> None:
        rp_single = replan_from_state(
            self.gm, "AStar", "single", [14, 6], 160.0, 0.0, target_id="T2", extra_blocked=[[14, 10]]
        )
        self.assertTrue(rp_single["found"])
        self.assertNotIn([14, 10], rp_single["path"])

        rp_mission = replan_from_state(
            self.gm,
            "AStar",
            "mission",
            [14, 6],
            160.0,
            20.0,
            remaining_trash_ids=["T2", "T3"],
            extra_blocked=[[14, 10]],
        )
        self.assertTrue(rp_mission["completed"])
        self.assertEqual(rp_mission["summary"]["trash_collected"], 2)

    def test_full_mission_invariants_for_pathfinders(self) -> None:
        for algo in ("BFS", "DFS", "UCS", "Greedy", "AStar", "RBFS"):
            res = run_full_mission(self.gm, algo)
            if algo != "DFS":
                self.assertTrue(res["completed"], f"{algo} failed to complete mission")
            else:
                self.assertGreaterEqual(res["summary"]["trash_collected"], 1)
            rb = self.gm.robots[0]
            for frame in res["timeline"]:
                self.assertGreaterEqual(frame["battery"], 0.0)
                self.assertLessEqual(frame["battery"], rb.max_battery)
                self.assertGreaterEqual(frame["load"], 0.0)
                self.assertLessEqual(frame["load"], rb.max_capacity)
            if res["completed"]:
                last_frame = res["timeline"][-1]
                self.assertEqual(last_frame["load"], 0.0)
                self.assertIn(tuple(last_frame["pos"]), self.gm.depots)

    def test_benchmark_export(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            report = run_benchmarks(map_path=MAP_PATH, output_dir=tmp)
            self.assertEqual(len(report["single_rows"]), 8)
            self.assertEqual(len(report["mission_rows"]), 12)
            for p in report["files"].values():
                self.assertTrue(Path(p).exists())
                self.assertGreater(Path(p).stat().st_size, 50)


class TestHTTPServerAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = create_server(0)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def _get(self, path: str) -> tuple[int, bytes]:
        with urllib.request.urlopen(f"{self.base_url}{path}", timeout=5) as resp:
            return resp.status, resp.read()

    def _post_json(self, path: str, payload: dict) -> tuple[int, dict]:
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))

    def test_static_and_rest_endpoints(self) -> None:
        for asset in (
            "/",
            "/style.css",
            "/app.js",
            "/map_packer.js",
            "/scene_city.js",
            "/scene_entities.js",
            "/scene_overlay.js",
            "/models/props.js",
            "/models/buildings.js",
            "/models/nature.js",
        ):
            status, body = self._get(asset)
            self.assertEqual(status, 200)
            self.assertGreater(len(body), 10)

        status, maps_raw = self._get("/api/maps")
        self.assertEqual(status, 200)
        maps_json = json.loads(maps_raw.decode("utf-8"))
        self.assertGreaterEqual(len(maps_json["maps"]), 1)
        self.assertIn(MAP_ID, [m["id"] for m in maps_json["maps"]])

        status, algos_raw = self._get("/api/algorithms")
        self.assertEqual(status, 200)
        algos = json.loads(algos_raw.decode("utf-8"))["algorithms"]
        self.assertEqual(len(algos), 12)
        self.assertTrue(all(a["implemented"] for a in algos))

        for item in ALGORITHM_CATALOG:
            aid = item["id"]
            if item["mode"] == "both":
                st, s_res = self._post_json(
                    "/api/solve/single",
                    {"map_id": MAP_ID, "algo": aid, "target_id": "T2"},
                )
                self.assertEqual(st, 200)
                self.assertTrue(s_res["found"], f"HTTP single failed for {aid}")

            st, m_res = self._post_json(
                "/api/solve/mission",
                {"map_id": MAP_ID, "algo": aid},
            )
            self.assertEqual(st, 200)
            if aid == "DFS":
                self.assertGreaterEqual(m_res["summary"]["trash_collected"], 1)
            else:
                self.assertTrue(m_res["completed"], f"HTTP mission failed for {aid}")

        st, rp_res = self._post_json(
            "/api/sim/replan",
            {
                "map_id": MAP_ID,
                "algo": "AStar",
                "mode": "single",
                "current_pos": [14, 6],
                "target_id": "T2",
                "extra_blocked": [[14, 10]],
            },
        )
        self.assertEqual(st, 200)
        self.assertTrue(rp_res["found"])

        status, cmp_res = self._post_json(
            "/api/compare",
            {"map_id": MAP_ID, "mode": "single", "target_id": "T2"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(cmp_res["results"]), 6)


if __name__ == "__main__":
    unittest.main()
