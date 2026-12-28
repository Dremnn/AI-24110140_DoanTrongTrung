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

from algorithms.adversarial import advance_agents, run_adversarial_episode
from algorithms.csp import backtracking_csp
from algorithms.local_search import hill_climbing, simulated_annealing
from core.grid_map import GridMap
from core.trash_problems import AvoidanceGame, MultiRobotCSP, TrashRouteProblem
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
        self.assertEqual(len(gm.trash_points), 10)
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
            u = run_single_target(self.gm, "UCS", target_id=tp.id)
            g = run_single_target(self.gm, "Greedy", target_id=tp.id)
            a = run_single_target(self.gm, "AStar", target_id=tp.id)
            for res in (b, u, g, a):
                self.assertTrue(res["found"], f"{tp.id}/{res['algorithm']} failed")
                self._assert_valid_path(res["path"])

            self.assertLessEqual(b["steps"], u["steps"])
            self.assertEqual(a["total_cost"], u["total_cost"])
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
            self.assertEqual(res["summary"]["trash_collected"], 10)

    def test_csp_multi_robot(self) -> None:
        csp = MultiRobotCSP(self.gm)
        csp_res = backtracking_csp(csp)
        self.assertTrue(csp_res["solved"])
        self.assertEqual(len(csp_res["assignment"]), 10)
        for rb in self.gm.robots:
            self.assertGreater(len(csp_res["robot_tasks"][rb.id]), 0)

        mission = run_full_mission(self.gm, "BacktrackingCSP")
        self.assertTrue(mission["completed"])
        self.assertEqual(mission["summary"]["trash_collected"], 10)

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
        self.assertEqual(mission["summary"]["trash_collected"], 10)

    def test_adversarial_alpha_beta(self) -> None:
        single = run_single_target(self.gm, "AlphaBeta", target_id="T2")
        self.assertTrue(single["found"])
        self._assert_valid_path(single["path"], allow_wait=True)
        self.assertEqual(single["collisions"], 0)

        mission = run_full_mission(self.gm, "AlphaBeta")
        self.assertTrue(mission["completed"])
        self.assertEqual(mission["collisions"], 0)
        self.assertGreaterEqual(mission["alpha_beta_calls"], 1)
        self.assertEqual(mission["summary"]["trash_collected"], 10)

        # Kiểm tra bất biến va chạm trên bản đồ flagship:
        # 1) Không 2 tác nhân động nào trùng ô trong cùng 1 frame
        # 2) Ở single-target, mọi điểm rác đều chưa thu gom nên không xe/người nào đi xuyên qua rác
        all_trash = {tp.pos for tp in self.gm.trash_points}
        for frame in single["agent_frames"]:
            positions = [tuple(item[2]) for item in frame]
            self.assertEqual(len(positions), len(set(positions)), f"Agent overlap in frame: {frame}")
            for pos in positions:
                self.assertNotIn(pos, all_trash, f"Agent stepped onto uncollected trash at {pos}")

        for frame in mission["agent_frames"]:
            positions = [tuple(item[2]) for item in frame]
            self.assertEqual(len(positions), len(set(positions)), f"Agent overlap in mission frame: {frame}")

    def test_dynamic_agent_collision_vehicle_pedestrian_trash(self) -> None:
        # Bản đồ 5x5 thông thoáng để kiểm tra va chạm xe-người-rác
        small_gm = GridMap(
            map_id="test_col",
            name="Test Collision",
            description="",
            grid=[[0] * 5 for _ in range(5)],
            depots=[(0, 0)],
            chargers=[(0, 4)],
            robots=[],
            trash_points=[],
        )
        trash_set = {(2, 2)}

        # 1) Xe và người đi bộ đều không đi xuyên qua rác; khi rác được dọn thì đi qua bình thường
        agents = [
            {
                "id": "V1",
                "kind": "vehicle",
                "pos": (2, 1),
                "patrol": [(2, 1), (2, 2), (2, 3), (2, 2)],
                "idx": 0,
            },
            {
                "id": "P1",
                "kind": "pedestrian",
                "pos": (1, 2),
                "patrol": [(1, 2), (2, 2), (3, 2), (2, 2)],
                "idx": 0,
            },
        ]
        for tick in range(1, 9):
            advance_agents(agents, tick, small_gm, set(), trash_positions=trash_set)
            positions = [tuple(a["pos"]) for a in agents]
            self.assertEqual(len(positions), len(set(positions)), "Vehicle and pedestrian overlapped")
            for pos in positions:
                self.assertNotIn(pos, trash_set, f"Dynamic agent stepped onto trash at tick {tick}")

        # Sau khi thu gom rác (trash_set rỗng), xe có thể đi qua (2, 2)
        corridor_gm = GridMap(
            map_id="test_corridor",
            name="Test Corridor",
            description="",
            grid=[
                [3, 3, 3, 3, 3],
                [0, 0, 0, 0, 0],
                [3, 3, 3, 3, 3],
            ],
            depots=[(1, 0)],
            chargers=[(1, 4)],
            robots=[],
            trash_points=[],
        )
        v_only = [
            {
                "id": "V_cor",
                "kind": "vehicle",
                "pos": (1, 1),
                "patrol": [(1, 1), (1, 2), (1, 3), (1, 2)],
                "idx": 0,
            }
        ]
        advance_agents(v_only, 1, corridor_gm, set(), trash_positions={(1, 2)})
        self.assertEqual(v_only[0]["pos"], (1, 1), "Vehicle must WAIT in 1-lane corridor blocked by trash")
        advance_agents(v_only, 2, corridor_gm, set(), trash_positions=set())
        self.assertEqual(v_only[0]["pos"], (1, 2), "Vehicle must resume after trash is collected")

        # 2) Hai xe đối đầu / giao nhau không đâm nhau và không đổi chỗ xuyên qua nhau
        head_on = [
            {"id": "V1", "kind": "vehicle", "pos": (1, 1), "patrol": [(1, 1), (1, 2), (1, 3)], "idx": 0},
            {"id": "V2", "kind": "vehicle", "pos": (1, 2), "patrol": [(1, 2), (1, 1), (1, 0)], "idx": 0},
        ]
        prev_pos = {a["id"]: a["pos"] for a in head_on}
        for tick in range(1, 7):
            advance_agents(head_on, tick, small_gm, set(), trash_positions=set())
            cur_pos = {a["id"]: a["pos"] for a in head_on}
            self.assertNotEqual(cur_pos["V1"], cur_pos["V2"])
            self.assertFalse(
                cur_pos["V1"] == prev_pos["V2"] and cur_pos["V2"] == prev_pos["V1"],
                "Vehicles swapped cells head-on",
            )
            prev_pos = cur_pos

        # 3) AvoidanceGame: MIN không được bước vào ô rác hay ô tác nhân khác; MAX vẫn tới được goal là rác
        game = AvoidanceGame(small_gm, goal_pos=(2, 2), trash_positions=trash_set)
        min_acts = game.actions(((4, 1), ((2, 1), (1, 1))), "MIN")
        self.assertNotIn("RIGHT", min_acts)  # (2, 2) là rác
        self.assertNotIn("UP", min_acts)     # (1, 1) có tác nhân khác
        max_acts = game.actions(((2, 1), ((0, 0),)), "MAX")
        self.assertIn("RIGHT", max_acts)     # Robot vẫn vào được ô đích (2, 2) dù là rác

        ep = run_adversarial_episode(
            small_gm,
            start=(0, 0),
            goal=(2, 2),
            agents=[
                {
                    "id": "V1",
                    "kind": "vehicle",
                    "pos": (2, 1),
                    "patrol": [(2, 1), (2, 2), (2, 3), (2, 2)],
                    "idx": 0,
                }
            ],
            trash_positions=trash_set,
        )
        self.assertTrue(ep["found"])
        self.assertEqual(ep["path"][-1], [2, 2])
        for frame in ep["agent_frames"]:
            for _, _, pos in frame:
                self.assertNotEqual(tuple(pos), (2, 2))

    def test_auto_pipeline_four_layers(self) -> None:
        res = run_full_mission(self.gm, "AutoPipeline")
        self.assertTrue(res["completed"], res["message"])
        self.assertEqual(res["summary"]["trash_collected"], 10)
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

        # Kiểm tra replan_from_state giữ đúng thuật toán gốc OnlineReplan & AlphaBeta ở cả single & mission
        rp_online_single = replan_from_state(
            self.gm, "OnlineReplan", "single", [14, 6], 160.0, 0.0, target_id="T2", extra_blocked=[[14, 10]]
        )
        self.assertEqual(rp_online_single["algorithm"], "OnlineReplan")
        self.assertTrue(rp_online_single["found"])
        self.assertIn("fog_frames", rp_online_single)

        rp_online_mission = replan_from_state(
            self.gm,
            "OnlineReplan",
            "mission",
            [14, 6],
            160.0,
            10.0,
            remaining_trash_ids=["T2", "T3"],
            extra_blocked=[[14, 10]],
        )
        self.assertEqual(rp_online_mission["algorithm"], "OnlineReplan")
        self.assertTrue(rp_online_mission["completed"])
        self.assertEqual(rp_online_mission["summary"]["trash_collected"], 2)
        self.assertIn("fog_frames", rp_online_mission)

        rp_ab_single = replan_from_state(
            self.gm, "AlphaBeta", "single", [14, 6], 160.0, 0.0, target_id="T2", extra_blocked=[[14, 10]]
        )
        self.assertEqual(rp_ab_single["algorithm"], "AlphaBeta")
        self.assertTrue(rp_ab_single["found"])
        self.assertIn("agent_frames", rp_ab_single)

        rp_ab_mission = replan_from_state(
            self.gm,
            "AlphaBeta",
            "mission",
            [14, 6],
            160.0,
            10.0,
            remaining_trash_ids=["T2", "T3"],
            extra_blocked=[[14, 10]],
        )
        self.assertEqual(rp_ab_mission["algorithm"], "AlphaBeta")
        self.assertTrue(rp_ab_mission["completed"])
        self.assertEqual(rp_ab_mission["summary"]["trash_collected"], 2)
        self.assertIn("agent_frames", rp_ab_mission)

    def test_blocked_and_unsolvable_edge_cases(self) -> None:
        # 1) Bị chặn hoàn toàn quanh điểm xuất phát -> found=False / completed=False
        rb0 = self.gm.robots[0]
        sr, sc = rb0.start
        surround = [[sr - 1, sc], [sr + 1, sc], [sr, sc - 1], [sr, sc + 1]]

        blocked_single = run_single_target(self.gm, "AStar", target_id="T2", extra_blocked=surround)
        self.assertFalse(blocked_single["found"])

        blocked_mission = run_full_mission(self.gm, "AStar", extra_blocked=surround)
        self.assertFalse(blocked_mission["completed"])

        # 2) CSP không giải được (chặn cả 2 robot) -> completed=False & csp_info["solved"] == False
        all_surround: list[list[int]] = []
        for rb in self.gm.robots:
            r, c = rb.start
            all_surround.extend([[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]])

        csp_fail = run_full_mission(self.gm, "BacktrackingCSP", extra_blocked=all_surround)
        self.assertFalse(csp_fail["completed"])
        self.assertFalse(csp_fail["csp_info"]["solved"])

        auto_fail = run_full_mission(self.gm, "AutoPipeline", extra_blocked=all_surround)
        self.assertFalse(auto_fail["completed"])
        self.assertFalse(auto_fail["csp_info"]["solved"])

    def test_full_mission_invariants_for_pathfinders(self) -> None:
        for algo in ("BFS", "UCS", "Greedy", "AStar"):
            res = run_full_mission(self.gm, algo)
            self.assertTrue(res["completed"])
            rb = self.gm.robots[0]
            for frame in res["timeline"]:
                self.assertGreaterEqual(frame["battery"], 0.0)
                self.assertLessEqual(frame["battery"], rb.max_battery)
                self.assertGreaterEqual(frame["load"], 0.0)
                self.assertLessEqual(frame["load"], rb.max_capacity)
            last_frame = res["timeline"][-1]
            self.assertEqual(last_frame["load"], 0.0)
            self.assertIn(tuple(last_frame["pos"]), self.gm.depots)

    def test_benchmark_export(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            report = run_benchmarks(map_path=MAP_PATH, output_dir=tmp)
            self.assertEqual(len(report["single_rows"]), 6)
            self.assertEqual(len(report["mission_rows"]), 10)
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
        self.assertEqual(len(maps_json["maps"]), 1)
        self.assertEqual(maps_json["maps"][0]["id"], MAP_ID)

        status, algos_raw = self._get("/api/algorithms")
        self.assertEqual(status, 200)
        algos = json.loads(algos_raw.decode("utf-8"))["algorithms"]
        self.assertEqual(len(algos), 10)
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
        self.assertEqual(len(cmp_res["results"]), 4)


if __name__ == "__main__":
    unittest.main()
