"""
Kiểm thử đơn vị và tích hợp cho đủ 9 thuật toán thuộc 6 nhóm (đề tài T6),
4 bản đồ khu dân cư, chế độ Toàn map, và HTTP REST API.
Chạy từ thư mục gốc repo (d:\\UTE\\AI) hoặc thư mục dự án:
    python -m unittest discover -s "AI FINAL PROJECT/tests" -v
"""
from __future__ import annotations

import json
import sys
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
from simulation.engine import (
    ALGORITHM_CATALOG,
    compare_algorithms,
    run_full_mission,
    run_single_target,
)

MAPS_DIR = PROJECT_DIR / "maps"
MAP_IDS = ("neighborhood_small", "neighborhood_medium", "neighborhood_large", "neighborhood_dynamic")


class TestMapsAndCore(unittest.TestCase):
    def test_all_maps_valid_and_walkable_entities(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            self.assertGreater(gm.rows, 0)
            self.assertGreater(gm.cols, 0)
            self.assertTrue(gm.depots)
            self.assertTrue(gm.chargers)
            self.assertTrue(gm.robots)
            self.assertTrue(gm.trash_points)

            for pos in gm.depots + gm.chargers + gm.hidden_obstacles:
                self.assertTrue(gm.is_walkable(*pos), f"{map_id}: non-walkable {pos}")
            for rb in gm.robots:
                self.assertTrue(gm.is_walkable(*rb.start), f"{map_id}: robot start {rb.start}")
            for tp in gm.trash_points:
                self.assertTrue(gm.is_walkable(*tp.pos), f"{map_id}: trash {tp.id} at {tp.pos}")
            for ag in gm.dynamic_agents:
                self.assertTrue(gm.is_walkable(*ag.pos), f"{map_id}: agent {ag.id} at {ag.pos}")
                for p in ag.patrol:
                    self.assertTrue(gm.is_walkable(*p), f"{map_id}: agent patrol {ag.id} at {p}")
            for st in gm.structures:
                self.assertEqual(gm.cell_type(st["r"], st["c"]), 3, f"{map_id}: structure {st} not on cell 3")


class TestAllNineAlgorithms(unittest.TestCase):
    def _assert_valid_path(self, gm: GridMap, path: list[list[int]], allow_wait: bool = False) -> None:
        self.assertGreaterEqual(len(path), 1)
        for idx, (r, c) in enumerate(path):
            self.assertTrue(gm.is_walkable(r, c))
            if idx > 0:
                pr, pc = path[idx - 1]
                dist = abs(r - pr) + abs(c - pc)
                if allow_wait:
                    self.assertLessEqual(dist, 1)
                else:
                    self.assertEqual(dist, 1)

    def test_uninformed_and_informed_on_all_maps(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            for tp in gm.trash_points:
                b = run_single_target(gm, "BFS", target_id=tp.id)
                u = run_single_target(gm, "UCS", target_id=tp.id)
                g = run_single_target(gm, "Greedy", target_id=tp.id)
                a = run_single_target(gm, "AStar", target_id=tp.id)
                for res in (b, u, g, a):
                    self.assertTrue(res["found"], f"{map_id}/{tp.id}: {res['algorithm']} failed")
                    self._assert_valid_path(gm, res["path"])

                self.assertLessEqual(b["steps"], u["steps"])
                self.assertEqual(a["total_cost"], u["total_cost"])
                self.assertLessEqual(a["total_cost"], b["total_cost"])
                self.assertLessEqual(u["total_cost"], g["total_cost"])

            # T2 intentionally contrasts BFS vs UCS and A* vs UCS node expansions
            b2 = run_single_target(gm, "BFS", target_id="T2")
            u2 = run_single_target(gm, "UCS", target_id="T2")
            a2 = run_single_target(gm, "AStar", target_id="T2")
            self.assertLess(b2["steps"], u2["steps"])
            self.assertLess(u2["total_cost"], b2["total_cost"])
            self.assertLessEqual(a2["nodes_expanded"], u2["nodes_expanded"])

    def test_local_search_hill_climbing_and_simulated_annealing(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            prob = TrashRouteProblem(gm, gm.robots[0])
            expected_ids = sorted(tp.id for tp in gm.trash_points)

            hc = hill_climbing(prob)
            sa = simulated_annealing(prob)
            for opt in (hc, sa):
                self.assertLessEqual(opt["best_cost"], opt["initial_cost"])
                self.assertEqual(sorted(opt["best_order"]), expected_ids)

            for algo in ("HillClimbing", "SimulatedAnnealing"):
                res = run_full_mission(gm, algo)
                self.assertTrue(res["completed"], f"{map_id} {algo}: {res['message']}")
                self.assertEqual(res["summary"]["trash_collected"], res["summary"]["trash_total"])

    def test_csp_multi_robot_assignment_and_mission(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            csp = MultiRobotCSP(gm)
            csp_res = backtracking_csp(csp)
            self.assertTrue(csp_res["solved"], f"{map_id}: CSP failed")
            self.assertEqual(len(csp_res["assignment"]), len(gm.trash_points))

            if len(gm.robots) >= 2:
                for rb in gm.robots:
                    self.assertGreater(len(csp_res["robot_tasks"][rb.id]), 0, f"{map_id}: {rb.id} idle")

            mission = run_full_mission(gm, "BacktrackingCSP")
            self.assertTrue(mission["completed"], f"{map_id} CSP mission failed")
            self.assertEqual(mission["summary"]["trash_collected"], len(gm.trash_points))

    def test_complex_env_online_replan(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            single = run_single_target(gm, "OnlineReplan", target_id="T2")
            self.assertTrue(single["found"], f"{map_id}: OnlineReplan single failed")
            self._assert_valid_path(gm, single["path"])
            self.assertGreaterEqual(single["replan_count"], 1, f"{map_id}: expected replan >= 1")
            obs_set = {tuple(p) for p in single["newly_discovered_obstacles"]}
            for pt in single["path"]:
                self.assertNotIn(tuple(pt), obs_set)

            mission = run_full_mission(gm, "OnlineReplan")
            self.assertTrue(mission["completed"], f"{map_id}: OnlineReplan mission failed")
            self.assertEqual(mission["summary"]["trash_collected"], len(gm.trash_points))

    def test_adversarial_alpha_beta(self) -> None:
        for map_id in MAP_IDS:
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            single = run_single_target(gm, "AlphaBeta", target_id="T2")
            self.assertTrue(single["found"], f"{map_id}: AlphaBeta single failed")
            self._assert_valid_path(gm, single["path"], allow_wait=True)
            self.assertEqual(single["collisions"], 0)
            self.assertGreaterEqual(single["alpha_beta_calls"], 1)

            mission = run_full_mission(gm, "AlphaBeta")
            self.assertTrue(mission["completed"], f"{map_id}: AlphaBeta mission failed")
            self.assertEqual(mission["collisions"], 0)
            self.assertEqual(mission["summary"]["trash_collected"], len(gm.trash_points))

    def test_full_mission_invariants_for_pathfinders(self) -> None:
        for map_id in ("neighborhood_small", "neighborhood_medium", "neighborhood_large"):
            gm = GridMap.from_json(MAPS_DIR / f"{map_id}.json")
            for algo in ("BFS", "UCS", "Greedy", "AStar"):
                res = run_full_mission(gm, algo)
                self.assertTrue(res["completed"], f"{map_id} {algo}: {res['message']}")
                sm = res["summary"]
                self.assertEqual(sm["trash_collected"], sm["trash_total"])
                self.assertGreaterEqual(sm["dump_trips"], 1)
                self.assertGreaterEqual(sm["charge_trips"], 1)

                rb = gm.robots[0]
                for frame in res["timeline"]:
                    self.assertGreaterEqual(frame["battery"], 0.0)
                    self.assertLessEqual(frame["battery"], rb.max_battery)
                    self.assertGreaterEqual(frame["load"], 0.0)
                    self.assertLessEqual(frame["load"], rb.max_capacity)

                last_frame = res["timeline"][-1]
                self.assertEqual(last_frame["load"], 0.0)
                self.assertIn(tuple(last_frame["pos"]), gm.depots)

    def test_roadblock_reroute_and_unreachable(self) -> None:
        gm = GridMap.from_json(MAPS_DIR / "neighborhood_small.json")
        base = run_single_target(gm, "AStar", target_id="T1")
        self.assertTrue(base["found"])
        mid_cell = base["path"][len(base["path"]) // 2]
        rerouted = run_single_target(gm, "AStar", target_id="T1", extra_blocked=[mid_cell])
        self.assertTrue(rerouted["found"])
        self.assertNotIn(mid_cell, rerouted["path"])

        sealed = run_single_target(gm, "UCS", target_id="T1", extra_blocked=[[1, 4], [3, 4]])
        self.assertFalse(sealed["found"])

        mission_sealed = run_full_mission(gm, "BFS", extra_blocked=[[1, 4], [3, 4]])
        self.assertFalse(mission_sealed["completed"])
        self.assertIn("T1", mission_sealed["unreachable_ids"])

    def test_compare_endpoint_logic(self) -> None:
        gm = GridMap.from_json(MAPS_DIR / "neighborhood_small.json")
        cmp_single = compare_algorithms(gm, mode="single", target_id="T2")
        self.assertEqual(len(cmp_single["results"]), 4)
        cmp_mission = compare_algorithms(gm, mode="mission")
        self.assertEqual(len(cmp_mission["results"]), 6)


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

    def test_static_and_all_nine_algorithms_rest_endpoints(self) -> None:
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
        self.assertEqual(len(maps_json["maps"]), 4)

        status, algos_raw = self._get("/api/algorithms")
        self.assertEqual(status, 200)
        algos = json.loads(algos_raw.decode("utf-8"))["algorithms"]
        self.assertEqual(len(algos), 9)
        self.assertTrue(all(a["implemented"] for a in algos))

        for item in ALGORITHM_CATALOG:
            aid = item["id"]
            if item["mode"] == "both":
                st, s_res = self._post_json(
                    "/api/solve/single",
                    {"map_id": "neighborhood_small", "algo": aid, "target_id": "T2"},
                )
                self.assertEqual(st, 200)
                self.assertTrue(s_res["found"], f"HTTP single failed for {aid}")

            st, m_res = self._post_json(
                "/api/solve/mission",
                {"map_id": "neighborhood_medium", "algo": aid},
            )
            self.assertEqual(st, 200)
            self.assertTrue(m_res["completed"], f"HTTP mission failed for {aid}")

        status, cmp_res = self._post_json(
            "/api/compare",
            {"map_id": "neighborhood_small", "mode": "single", "target_id": "T2"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(cmp_res["results"]), 4)


if __name__ == "__main__":
    unittest.main()
