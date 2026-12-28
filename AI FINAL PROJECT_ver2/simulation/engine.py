"""
Bộ điều phối mô phỏng bài toán T6 (Hỗ trợ đầy đủ 9 thuật toán thuộc 6 nhóm):
- Nhóm 1 (Uninformed): BFS, UCS
- Nhóm 2 (Informed): Greedy BFS, A*
- Nhóm 3 (Local Search): Hill Climbing (2-opt), Simulated Annealing
- Nhóm 4 (CSP): Backtracking + MRV + Forward Checking (đa robot)
- Nhóm 5 (Complex Environment): Online Replanning + Fog of War
- Nhóm 6 (Adversarial): Minimax + Alpha-Beta Pruning
"""
from __future__ import annotations

from typing import Any, Iterable, Optional

from algorithms.adversarial import advance_agents, alpha_beta_search, run_adversarial_episode
from algorithms.complex_env import online_replan, sense_area
from algorithms.csp import backtracking_csp
from algorithms.informed import astar, greedy_bfs
from algorithms.local_search import hill_climbing, simulated_annealing
from algorithms.uninformed import bfs, ucs
from core.entities import Robot, TrashPoint
from core.grid_map import ACTION_DELTA, DIRECTIONS, OUTSIDE, GridMap
from core.structures import SearchResult
from core.trash_problems import AvoidanceGame, MultiRobotCSP, TrashPathProblem, TrashRouteProblem

DELTA_TO_ACTION = {delta: name for name, delta in ACTION_DELTA.items()}

PATHFINDING_SOLVERS = {
    "BFS": bfs,
    "UCS": ucs,
    "Greedy": greedy_bfs,
    "AStar": astar,
}

ALGORITHMS = PATHFINDING_SOLVERS

CANONICAL_NAMES: dict[str, str] = {
    "BFS": "BFS",
    "UCS": "UCS",
    "GREEDY": "Greedy",
    "GREEDYBFS": "Greedy",
    "ASTAR": "AStar",
    "A*": "AStar",
    "HILLCLIMBING": "HillClimbing",
    "HILL_CLIMBING": "HillClimbing",
    "SIMULATEDANNEALING": "SimulatedAnnealing",
    "SIMULATED_ANNEALING": "SimulatedAnnealing",
    "BACKTRACKINGCSP": "BacktrackingCSP",
    "BACKTRACKING_CSP": "BacktrackingCSP",
    "CSP": "BacktrackingCSP",
    "ONLINEREPLAN": "OnlineReplan",
    "ONLINE_REPLAN": "OnlineReplan",
    "ALPHABETA": "AlphaBeta",
    "ALPHA_BETA": "AlphaBeta",
    "AUTOPIPELINE": "AutoPipeline",
    "AUTO_PIPELINE": "AutoPipeline",
    "AUTO": "AutoPipeline",
    "FULLPIPELINE": "AutoPipeline",
}

ALGORITHM_CATALOG: list[dict[str, Any]] = [
    {
        "id": "AutoPipeline",
        "name": "Auto (Tích hợp 4 tầng)",
        "group": "Integrated Pipeline",
        "implemented": True,
        "mode": "mission",
        "color": "#10b981",
        "tip": "Kết hợp CSP + Simulated Annealing + Online A* + Alpha-Beta cùng lúc",
    },
    {
        "id": "BFS",
        "name": "BFS (Breadth-First Search)",
        "group": "Uninformed Search",
        "implemented": True,
        "mode": "both",
        "color": "#38bdf8",
        "tip": "Queue (FIFO) • Ít bước nhất, bỏ qua trọng số địa hình",
    },
    {
        "id": "UCS",
        "name": "UCS (Uniform-Cost Search)",
        "group": "Uninformed Search",
        "implemented": True,
        "mode": "both",
        "color": "#facc15",
        "tip": "PriorityQueue g(n) • Tổng chi phí & pin thấp nhất, né vùng hạn chế",
    },
    {
        "id": "Greedy",
        "name": "Greedy Best-First Search",
        "group": "Informed Search",
        "implemented": True,
        "mode": "both",
        "color": "#2dd4bf",
        "tip": "PriorityQueue h(n) • Mở rộng ít nút, đi nhanh về phía đích",
    },
    {
        "id": "AStar",
        "name": "A* Search",
        "group": "Informed Search",
        "implemented": True,
        "mode": "both",
        "color": "#60a5fa",
        "tip": "f(n)=g(n)+h(n) • Tối ưu chi phí và mở rộng ít nút hơn UCS",
    },
    {
        "id": "HillClimbing",
        "name": "Hill Climbing (2-opt)",
        "group": "Local Search",
        "implemented": True,
        "mode": "mission",
        "color": "#fb923c",
        "tip": "Tối ưu thứ tự thu gom rác bằng cải tiến cục bộ 2-opt",
    },
    {
        "id": "SimulatedAnnealing",
        "name": "Simulated Annealing",
        "group": "Local Search",
        "implemented": True,
        "mode": "mission",
        "color": "#f472b6",
        "tip": "Làm nguội mô phỏng • Thoát cực trị địa phương khi tối ưu lộ trình",
    },
    {
        "id": "BacktrackingCSP",
        "name": "Backtracking + MRV + Forward Checking",
        "group": "Constraint Satisfaction",
        "implemented": True,
        "mode": "mission",
        "color": "#a855f7",
        "tip": "Phân công điểm rác đa robot theo tải trọng, khoảng cách và cân bằng",
    },
    {
        "id": "OnlineReplan",
        "name": "Online Replanning (Fog of War)",
        "group": "Complex Environment Search",
        "implemented": True,
        "mode": "both",
        "color": "#34d399",
        "tip": "Cảm biến giới hạn + tự tái lập lộ trình khi gặp vật cản ẩn",
    },
    {
        "id": "AlphaBeta",
        "name": "Minimax + Alpha-Beta Pruning",
        "group": "Adversarial Search",
        "implemented": True,
        "mode": "both",
        "color": "#f87171",
        "tip": "Né tránh người đi bộ & phương tiện giao thông động theo thời gian thực",
    },
]


def _resolve_algorithm_id(algo_name: str) -> str:
    raw = str(algo_name or "BFS").strip().upper().replace(" ", "")
    if raw not in CANONICAL_NAMES:
        raise ValueError(f"Thuật toán không hợp lệ: {algo_name}. Hỗ trợ: {list(CANONICAL_NAMES.values())}")
    return CANONICAL_NAMES[raw]


def _parse_blocked(extra_blocked: Optional[Iterable[Iterable[int]]]) -> set[tuple[int, int]]:
    if not extra_blocked:
        return set()
    return {(int(p[0]), int(p[1])) for p in extra_blocked}


def _solve_to(
    grid_map: GridMap,
    solver_fn: Any,
    algo_key: str,
    src: tuple[int, int],
    goal_states: Iterable[tuple[int, int]],
    blocked: set[tuple[int, int]],
) -> SearchResult:
    goals = {tuple(g) for g in goal_states}
    if not goals:
        return SearchResult(algorithm=algo_key, found=False)
    if src in goals:
        return SearchResult(
            algorithm=algo_key,
            found=True,
            path=[src],
            actions=[],
            expanded=[[list(src), 0]],
            total_cost=0.0,
            battery_used=0.0,
            nodes_expanded=0,
            time_ms=0.0,
        )
    if not grid_map.is_walkable(src[0], src[1], extra_blocked=blocked):
        return SearchResult(algorithm=algo_key, found=False)
    problem = TrashPathProblem(
        grid_map=grid_map,
        initial_state=src,
        goal_states=goals,
        extra_blocked=blocked,
    )
    return solver_fn(problem)


def _auto_hidden_obstacles(
    grid_map: GridMap,
    start_pos: tuple[int, int],
    goal_pos: Optional[tuple[int, int]],
    blocked: set[tuple[int, int]],
) -> list[tuple[int, int]]:
    """Dùng hidden_obstacles của map hoặc bổ sung 1 ô trên lộ trình A* (vẫn đảm bảo có đường vòng)."""
    specials = set(grid_map.depots) | set(grid_map.chargers) | {tp.pos for tp in grid_map.trash_points}
    specials.update(rb.start for rb in grid_map.robots)
    chosen = [
        p
        for p in grid_map.hidden_obstacles
        if p not in specials and p not in blocked
    ]

    target = goal_pos or (grid_map.trash_points[0].pos if grid_map.trash_points else start_pos)
    base = astar(TrashPathProblem(grid_map, start_pos, goal_state=target, extra_blocked=blocked))
    if not base.found or len(base.path) < 5:
        return chosen

    path_set = {tuple(p) for p in base.path}
    if any(p in path_set for p in chosen):
        return chosen

    for idx in (len(base.path) // 2, len(base.path) // 3):
        cand = tuple(base.path[idx])
        if cand in specials or cand in blocked or cand in chosen:
            continue
        test_blocked = blocked | set(chosen) | {cand}
        if astar(TrashPathProblem(grid_map, start_pos, goal_state=target, extra_blocked=test_blocked)).found:
            chosen.append(cand)
            break
    return chosen


def _auto_demo_agents(
    grid_map: GridMap,
    start_pos: tuple[int, int],
    goal_pos: Optional[tuple[int, int]],
    blocked: set[tuple[int, int]],
) -> Optional[list[dict[str, Any]]]:
    """Dùng dynamic_agents của map hoặc tạo 1-2 tác nhân tuần tra trên đường khi demo Alpha-Beta."""
    if grid_map.dynamic_agents:
        return None

    target = goal_pos or (grid_map.trash_points[0].pos if grid_map.trash_points else start_pos)
    base = astar(TrashPathProblem(grid_map, start_pos, goal_state=target, extra_blocked=blocked))
    if not base.found or len(base.path) < 4:
        return []

    agents: list[dict[str, Any]] = []
    # Đặt tác nhân tuần tra tại ngã tư rộng (ưu tiên deg >= 3 trên đường chính) đủ xa điểm xuất phát
    anchor = None
    for idx in range(max(2, len(base.path) // 2), len(base.path) - 1):
        r, c = base.path[idx]
        deg = sum(
            1 for _, dr, dc in DIRECTIONS if grid_map.is_walkable(r + dr, c + dc, extra_blocked=blocked)
        )
        if deg >= 3:
            anchor = (r, c)
            break
    if anchor is None:
        anchor = tuple(base.path[len(base.path) // 2])

    # Xây lộ trình tuần tra 3-4 ô dọc theo nhánh rộng nhất từ anchor
    patrol = [anchor]
    cur = anchor
    for _ in range(3):
        best_next = None
        for _, dr, dc in DIRECTIONS:
            nr, nc = cur[0] + dr, cur[1] + dc
            nxt = (nr, nc)
            if nxt not in patrol and grid_map.is_walkable(nr, nc, extra_blocked=blocked):
                if best_next is None or grid_map.cell_type(nr, nc) == 0:
                    best_next = nxt
        if best_next is None:
            break
        patrol.append(best_next)
        cur = best_next
    if len(patrol) >= 3:
        patrol = patrol + list(reversed(patrol[1:-1]))
    agents.append(
        {
            "id": "D1",
            "kind": "vehicle",
            "pos": patrol[-1],
            "patrol": patrol,
            "idx": len(patrol) - 1,
        }
    )
    return agents


def run_single_target(
    grid_map: GridMap,
    algo_name: str = "BFS",
    start: Optional[Iterable[int]] = None,
    goal: Optional[Iterable[int]] = None,
    target_id: Optional[str] = None,
    extra_blocked: Optional[Iterable[Iterable[int]]] = None,
) -> dict[str, Any]:
    """Chạy tìm đường từ vị trí xuất phát đến 1 điểm rác hoặc tọa độ đích cụ thể."""
    algo_id = _resolve_algorithm_id(algo_name)
    blocked = _parse_blocked(extra_blocked)

    if start is not None:
        start_pos = (int(start[0]), int(start[1]))  # type: ignore[index]
    elif grid_map.robots:
        start_pos = grid_map.robots[0].start
    else:
        raise ValueError("Bản đồ không có robot xuất phát.")

    resolved_target_id: Optional[str] = target_id
    if target_id:
        tp = grid_map.get_trash_by_id(target_id)
        if tp is None:
            raise ValueError(f"Không tìm thấy điểm rác '{target_id}'.")
        goal_pos = tp.pos
    elif goal is not None:
        goal_pos = (int(goal[0]), int(goal[1]))  # type: ignore[index]
    elif grid_map.trash_points:
        tp = grid_map.trash_points[0]
        goal_pos = tp.pos
        resolved_target_id = tp.id
    else:
        raise ValueError("Không có điểm đích để tìm đường.")

    if not grid_map.is_walkable(start_pos[0], start_pos[1], extra_blocked=blocked) or not grid_map.is_walkable(
        goal_pos[0], goal_pos[1], extra_blocked=blocked
    ):
        res = SearchResult(algorithm=algo_id, found=False)
        data = res.to_dict()
        data["start"] = [start_pos[0], start_pos[1]]
        data["goal"] = [goal_pos[0], goal_pos[1]]
        data["target_id"] = resolved_target_id
        return data

    if algo_id == "OnlineReplan":
        sensor_radius = grid_map.robots[0].sensor_radius if grid_map.robots else 3
        hidden_obs = _auto_hidden_obstacles(grid_map, start_pos, goal_pos, blocked)
        data = online_replan(
            grid_map=grid_map,
            start=start_pos,
            goal_states={goal_pos},
            sensor_radius=sensor_radius,
            hidden_obstacles=hidden_obs,
            extra_blocked=blocked,
        )
        data["start"] = [start_pos[0], start_pos[1]]
        data["goal"] = [goal_pos[0], goal_pos[1]]
        data["target_id"] = resolved_target_id
        return data

    if algo_id == "AlphaBeta":
        demo_agents = _auto_demo_agents(grid_map, start_pos, goal_pos, blocked)
        data = run_adversarial_episode(
            grid_map=grid_map,
            start=start_pos,
            goal=goal_pos,
            agents=demo_agents,
            extra_blocked=blocked,
            trash_positions={tp.pos for tp in grid_map.trash_points},
        )
        data["start"] = [start_pos[0], start_pos[1]]
        data["goal"] = [goal_pos[0], goal_pos[1]]
        data["target_id"] = resolved_target_id
        return data

    solver_fn = PATHFINDING_SOLVERS.get(algo_id, astar)
    problem = TrashPathProblem(
        grid_map=grid_map,
        initial_state=start_pos,
        goal_state=goal_pos,
        extra_blocked=blocked,
    )
    res = solver_fn(problem)
    data = res.to_dict()
    data["algorithm"] = algo_id
    data["start"] = [start_pos[0], start_pos[1]]
    data["goal"] = [goal_pos[0], goal_pos[1]]
    data["target_id"] = resolved_target_id
    return data


def _simulate_single_robot_mission(
    grid_map: GridMap,
    robot: Robot,
    trash_subset: list[TrashPoint],
    solver_fn: Any,
    algo_key: str,
    blocked: set[tuple[int, int]],
    fixed_order: Optional[list[str]] = None,
    initial_battery: Optional[float] = None,
    initial_load: Optional[float] = None,
) -> dict[str, Any]:
    """Thực thi trọn vẹn nhiệm vụ thu gom cho 1 robot theo thứ tự cố định hoặc chọn tham lam."""
    cur_pos = robot.start
    load = float(initial_load) if initial_load is not None else 0.0
    battery = float(initial_battery) if initial_battery is not None else float(robot.max_battery)
    remaining: list[TrashPoint] = list(trash_subset)
    trash_by_id = {tp.id: tp for tp in remaining}
    order_queue: list[str] = list(fixed_order) if fixed_order is not None else []
    collected_ids: list[str] = []
    unreachable_ids: list[str] = []

    legs: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = [
        {
            "step": 0,
            "pos": [cur_pos[0], cur_pos[1]],
            "action": "START",
            "event": f"{robot.name} xuất phát tại {list(cur_pos)}",
            "leg_index": 0,
            "purpose": "start",
            "target_id": None,
            "battery": round(battery, 2),
            "max_battery": robot.max_battery,
            "load": round(load, 2),
            "max_capacity": robot.max_capacity,
            "collected_ids": [],
            "cumulative_cost": 0.0,
            "cumulative_battery": 0.0,
        }
    ]

    cumulative_cost = 0.0
    cumulative_battery = 0.0
    total_nodes_expanded = 0
    total_time_ms = 0.0
    dump_trips = 0
    charge_trips = 0
    step_counter = 0
    safety_margin = 4.0
    mission_message = "Hoàn thành thu gom toàn bộ rác và quay về điểm tập kết."

    def record_leg(
        purpose: str,
        target_label: Optional[str],
        res: SearchResult,
        end_event: str,
        on_arrive: Any,
    ) -> None:
        nonlocal cur_pos, battery, load, cumulative_cost, cumulative_battery
        nonlocal total_nodes_expanded, total_time_ms, step_counter

        leg_idx = len(legs) + 1
        start_pt = res.path[0] if res.path else cur_pos
        end_pt = res.path[-1] if res.path else cur_pos
        legs.append(
            {
                "leg_index": leg_idx,
                "purpose": purpose,
                "target_id": target_label,
                "from": [start_pt[0], start_pt[1]],
                "to": [end_pt[0], end_pt[1]],
                "path": [[p[0], p[1]] for p in res.path],
                "actions": list(res.actions),
                "expanded": res.expanded,
                "steps": max(0, len(res.path) - 1),
                "cost": round(res.total_cost, 2),
                "battery_used": round(res.battery_used, 2),
                "nodes_expanded": res.nodes_expanded,
                "time_ms": round(res.time_ms, 4),
            }
        )
        total_nodes_expanded += res.nodes_expanded
        total_time_ms += res.time_ms

        if len(res.path) > 1:
            for idx in range(1, len(res.path)):
                nr, nc = res.path[idx]
                act = res.actions[idx - 1]
                m_cost = grid_map.move_cost(nr, nc)
                b_cost = grid_map.battery_cost(nr, nc)
                battery = max(0.0, battery - b_cost)
                cumulative_cost += m_cost
                cumulative_battery += b_cost
                step_counter += 1
                cur_pos = (nr, nc)

                is_last = idx == len(res.path) - 1
                if is_last:
                    on_arrive()

                timeline.append(
                    {
                        "step": step_counter,
                        "pos": [cur_pos[0], cur_pos[1]],
                        "action": act,
                        "event": end_event if is_last else "",
                        "leg_index": leg_idx,
                        "purpose": purpose,
                        "target_id": target_label,
                        "battery": round(battery, 2),
                        "max_battery": robot.max_battery,
                        "load": round(load, 2),
                        "max_capacity": robot.max_capacity,
                        "collected_ids": list(collected_ids),
                        "cumulative_cost": round(cumulative_cost, 2),
                        "cumulative_battery": round(cumulative_battery, 2),
                    }
                )
        else:
            on_arrive()
            timeline.append(
                {
                    "step": step_counter,
                    "pos": [cur_pos[0], cur_pos[1]],
                    "action": purpose.upper(),
                    "event": end_event,
                    "leg_index": leg_idx,
                    "purpose": purpose,
                    "target_id": target_label,
                    "battery": round(battery, 2),
                    "max_battery": robot.max_battery,
                    "load": round(load, 2),
                    "max_capacity": robot.max_capacity,
                    "collected_ids": list(collected_ids),
                    "cumulative_cost": round(cumulative_cost, 2),
                    "cumulative_battery": round(cumulative_battery, 2),
                }
            )

    def maybe_recharge_before(leg_res: SearchResult) -> bool:
        nonlocal charge_trips, battery
        if not grid_map.chargers or cur_pos in grid_map.chargers:
            return False

        dest = leg_res.path[-1]
        after_chg = _solve_to(grid_map, solver_fn, algo_key, dest, grid_map.chargers, blocked)
        after_bat = after_chg.battery_used if after_chg.found else 0.0
        needed = leg_res.battery_used + after_bat + safety_margin

        if needed > robot.max_battery:
            needed = min(robot.max_battery, leg_res.battery_used + 2.0)

        if battery >= needed:
            return False

        chg_res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, grid_map.chargers, blocked)
        if not chg_res.found or battery < chg_res.battery_used:
            return False

        def on_charge() -> None:
            nonlocal battery, charge_trips
            battery = float(robot.max_battery)
            charge_trips += 1

        record_leg(
            purpose="charge",
            target_label="CHARGER",
            res=chg_res,
            end_event=f"{robot.name} sạc đầy pin tại {list(chg_res.path[-1])}",
            on_arrive=on_charge,
        )
        return True

    def go_dump(purpose_name: str = "dump") -> bool:
        nonlocal dump_trips, load
        if not grid_map.depots:
            return False
        depot_res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, grid_map.depots, blocked)
        if not depot_res.found:
            return False
        if maybe_recharge_before(depot_res):
            depot_res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, grid_map.depots, blocked)
            if not depot_res.found:
                return False

        dumped_amount = round(load, 1)

        def on_dump() -> None:
            nonlocal load, dump_trips
            if load > 0:
                dump_trips += 1
            load = 0.0

        msg = (
            f"{robot.name} đổ {dumped_amount} kg tại Depot {list(depot_res.path[-1])}"
            if dumped_amount > 0
            else f"{robot.name} quay về Depot {list(depot_res.path[-1])}"
        )
        record_leg(
            purpose=purpose_name,
            target_label="DEPOT",
            res=depot_res,
            end_event=msg,
            on_arrive=on_dump,
        )
        return True

    max_iterations = max(len(remaining), len(order_queue)) * 4 + 10
    for _ in range(max_iterations):
        if fixed_order is not None:
            while order_queue and order_queue[0] not in trash_by_id:
                order_queue.pop(0)
            if not order_queue:
                break
            chosen_tp = trash_by_id[order_queue[0]]
            chosen_res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, {chosen_tp.pos}, blocked)
            if not chosen_res.found:
                unreachable_ids = list(order_queue)
                mission_message = f"Không thể tiếp cận các điểm rác bị chặn: {', '.join(unreachable_ids)}."
                break
        else:
            if not remaining:
                break
            candidates: list[tuple[TrashPoint, SearchResult]] = []
            for tp in remaining:
                res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, {tp.pos}, blocked)
                if res.found:
                    candidates.append((tp, res))

            if not candidates:
                unreachable_ids = [tp.id for tp in remaining]
                mission_message = f"Không thể tiếp cận các điểm rác bị chặn: {', '.join(unreachable_ids)}."
                break

            if algo_key == "BFS":
                chosen_tp, chosen_res = min(
                    candidates,
                    key=lambda item: (len(item[1].actions), -item[0].priority, item[0].id),
                )
            else:
                chosen_tp, chosen_res = min(
                    candidates,
                    key=lambda item: (item[1].total_cost, -item[0].priority, item[0].id),
                )

        if load + chosen_tp.weight > robot.max_capacity:
            if not go_dump("dump"):
                unreachable_ids = [tp.id for tp in remaining]
                mission_message = "Không thể tìm đường quay về Depot để đổ rác."
                break
            continue

        if maybe_recharge_before(chosen_res):
            continue

        if battery < chosen_res.battery_used:
            if grid_map.chargers and cur_pos not in grid_map.chargers:
                chg_res = _solve_to(grid_map, solver_fn, algo_key, cur_pos, grid_map.chargers, blocked)
                if chg_res.found and battery >= chg_res.battery_used:
                    def on_emergency_charge() -> None:
                        nonlocal battery, charge_trips
                        battery = float(robot.max_battery)
                        charge_trips += 1

                    record_leg(
                        purpose="charge",
                        target_label="CHARGER",
                        res=chg_res,
                        end_event=f"{robot.name} sạc khẩn cấp tại {list(chg_res.path[-1])}",
                        on_arrive=on_emergency_charge,
                    )
                    continue
            unreachable_ids = [tp.id for tp in remaining]
            mission_message = f"{robot.name} không đủ pin để đi tới {chosen_tp.id}."
            break

        def on_collect(tp: TrashPoint = chosen_tp) -> None:
            nonlocal load
            load += tp.weight
            collected_ids.append(tp.id)

        record_leg(
            purpose="collect",
            target_label=chosen_tp.id,
            res=chosen_res,
            end_event=f"{robot.name} thu gom {chosen_tp.id} ({chosen_tp.weight:.0f} kg)",
            on_arrive=on_collect,
        )
        if fixed_order is not None:
            order_queue.pop(0)
        remaining = [tp for tp in remaining if tp.id != chosen_tp.id]

    completed = len(unreachable_ids) == 0 and len(remaining) == 0
    if completed and grid_map.depots and (load > 0 or cur_pos not in grid_map.depots):
        if not go_dump("return"):
            completed = False
            mission_message = "Đã gom hết rác nhưng đường quay về Depot bị chặn."

    return {
        "algorithm": algo_key,
        "robot": robot.to_dict(),
        "completed": completed,
        "unreachable_ids": unreachable_ids,
        "message": mission_message,
        "legs": legs,
        "timeline": timeline,
        "summary": {
            "completed": completed,
            "total_steps": step_counter,
            "total_cost": round(cumulative_cost, 2),
            "total_battery_used": round(cumulative_battery, 2),
            "total_nodes_expanded": total_nodes_expanded,
            "total_time_ms": round(total_time_ms, 4),
            "dump_trips": dump_trips,
            "charge_trips": charge_trips,
            "trash_collected": len(collected_ids),
            "trash_total": len(trash_subset),
        },
    }


def _run_csp_multi_robot_mission(
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
    trash_subset: Optional[list[TrashPoint]] = None,
    robots_override: Optional[list[Robot]] = None,
    initial_battery: Optional[float] = None,
    initial_load: float = 0.0,
) -> dict[str, Any]:
    """Phân công đa robot bằng Backtracking + MRV + Forward Checking và đồng bộ timeline."""
    robots = list(robots_override) if robots_override is not None else list(grid_map.robots)
    active_trash = list(trash_subset) if trash_subset is not None else list(grid_map.trash_points)
    csp = MultiRobotCSP(grid_map, robots=robots, trash_points=active_trash, extra_blocked=blocked)
    csp_res = backtracking_csp(csp)
    primary = robots[0]

    if not csp_res["solved"]:
        return {
            "algorithm": "BacktrackingCSP",
            "robot": primary.to_dict(),
            "completed": False,
            "unreachable_ids": [tp.id for tp in active_trash],
            "message": "CSP không tìm được phương án phân công thỏa mãn ràng buộc.",
            "csp_info": csp_res,
            "multi_paths": [],
            "legs": [],
            "timeline": [],
            "summary": {
                "completed": False,
                "total_steps": 0,
                "total_cost": 0.0,
                "total_battery_used": 0.0,
                "total_nodes_expanded": csp_res["nodes_visited"],
                "total_time_ms": csp_res["time_ms"],
                "dump_trips": 0,
                "charge_trips": 0,
                "trash_collected": 0,
                "trash_total": len(active_trash),
            },
        }

    trash_by_id = {tp.id: tp for tp in active_trash}
    per_robot_res: dict[str, dict[str, Any]] = {}
    multi_paths: list[dict[str, Any]] = []

    for idx_rb, rb in enumerate(robots):
        assigned_ids = csp_res["robot_tasks"].get(rb.id, [])
        subset = [trash_by_id[tid] for tid in assigned_ids if tid in trash_by_id]
        rb_bat = initial_battery if (idx_rb == 0 and initial_battery is not None) else None
        rb_load = initial_load if idx_rb == 0 else 0.0
        if subset:
            route_prob = TrashRouteProblem(grid_map, rb, trash_points=subset, extra_blocked=blocked)
            opt = hill_climbing(route_prob)
            sim = _simulate_single_robot_mission(
                grid_map=grid_map,
                robot=rb,
                trash_subset=subset,
                solver_fn=astar,
                algo_key="BacktrackingCSP",
                blocked=blocked,
                fixed_order=opt["best_order"],
                initial_battery=rb_bat,
                initial_load=rb_load,
            )
        else:
            sim = _simulate_single_robot_mission(
                grid_map=grid_map,
                robot=rb,
                trash_subset=[],
                solver_fn=astar,
                algo_key="BacktrackingCSP",
                blocked=blocked,
                initial_battery=rb_bat,
                initial_load=rb_load,
            )
        per_robot_res[rb.id] = sim

        combined_path: list[list[int]] = []
        for leg in sim["legs"]:
            for idx, pt in enumerate(leg["path"]):
                if not combined_path or idx > 0:
                    combined_path.append(pt)
        if combined_path:
            multi_paths.append({"robot_id": rb.id, "color": rb.color, "path": combined_path})

    # Đồng bộ timeline từng tick cho tất cả robot
    max_ticks = max(len(sim["timeline"]) for sim in per_robot_res.values())
    synced_timeline: list[dict[str, Any]] = []
    for tick in range(max_ticks):
        robots_state: dict[str, Any] = {}
        collected_union: set[str] = set()
        agg_cost = 0.0
        agg_bat = 0.0

        for rb in robots:
            tl = per_robot_res[rb.id]["timeline"]
            is_active_tick = tick < len(tl)
            frame = tl[tick] if is_active_tick else tl[-1]
            collected_union.update(frame["collected_ids"])
            agg_cost += frame["cumulative_cost"]
            agg_bat += frame["cumulative_battery"]
            robots_state[rb.id] = {
                "pos": frame["pos"],
                "battery": frame["battery"],
                "max_battery": rb.max_battery,
                "load": frame["load"],
                "max_capacity": rb.max_capacity,
                "event": frame["event"] if is_active_tick else "",
                "purpose": frame["purpose"] if is_active_tick else "idle",
            }

        p_frame = robots_state[primary.id]
        events = [st["event"] for st in robots_state.values() if st["event"]]
        synced_timeline.append(
            {
                "step": tick,
                "pos": p_frame["pos"],
                "action": "SYNC",
                "event": " | ".join(events) if tick > 0 else f"CSP phân công cho {len(robots)} robot",
                "purpose": p_frame["purpose"],
                "battery": p_frame["battery"],
                "max_battery": primary.max_battery,
                "load": p_frame["load"],
                "max_capacity": primary.max_capacity,
                "collected_ids": sorted(collected_union),
                "cumulative_cost": round(agg_cost, 2),
                "cumulative_battery": round(agg_bat, 2),
                "robots": robots_state,
            }
        )

    all_completed = all(sim["completed"] for sim in per_robot_res.values())
    total_steps = sum(sim["summary"]["total_steps"] for sim in per_robot_res.values())
    total_cost = sum(sim["summary"]["total_cost"] for sim in per_robot_res.values())
    total_bat = sum(sim["summary"]["total_battery_used"] for sim in per_robot_res.values())
    total_nodes = csp_res["nodes_visited"] + sum(
        sim["summary"]["total_nodes_expanded"] for sim in per_robot_res.values()
    )
    total_time = csp_res["time_ms"] + sum(sim["summary"]["total_time_ms"] for sim in per_robot_res.values())
    dump_trips = sum(sim["summary"]["dump_trips"] for sim in per_robot_res.values())
    charge_trips = sum(sim["summary"]["charge_trips"] for sim in per_robot_res.values())
    trash_collected = sum(sim["summary"]["trash_collected"] for sim in per_robot_res.values())

    return {
        "algorithm": "BacktrackingCSP",
        "robot": primary.to_dict(),
        "robots": [rb.to_dict() for rb in robots],
        "completed": all_completed,
        "unreachable_ids": [],
        "message": (
            f"CSP phân công {trash_collected}/{len(grid_map.trash_points)} điểm rác cho {len(robots)} robot."
        ),
        "csp_info": csp_res,
        "multi_paths": multi_paths,
        "legs": per_robot_res[primary.id]["legs"],
        "timeline": synced_timeline,
        "summary": {
            "completed": all_completed,
            "total_steps": total_steps,
            "total_cost": round(total_cost, 2),
            "total_battery_used": round(total_bat, 2),
            "total_nodes_expanded": total_nodes,
            "total_time_ms": round(total_time, 4),
            "dump_trips": dump_trips,
            "charge_trips": charge_trips,
            "trash_collected": trash_collected,
            "trash_total": len(grid_map.trash_points),
        },
    }


def _run_online_mission(
    grid_map: GridMap,
    robot: Robot,
    blocked: set[tuple[int, int]],
    trash_subset: Optional[list[TrashPoint]] = None,
    initial_battery: Optional[float] = None,
    initial_load: float = 0.0,
) -> dict[str, Any]:
    """Chạy toàn bộ nhiệm vụ với cảm biến giới hạn (Fog of War) và tái lập lộ trình OnlineReplan."""
    cur_pos = robot.start
    load = float(initial_load)
    battery = float(initial_battery) if initial_battery is not None else float(robot.max_battery)
    remaining = list(trash_subset) if trash_subset is not None else list(grid_map.trash_points)
    collected_ids: list[str] = []
    unreachable_ids: list[str] = []

    hidden_obs = set(_auto_hidden_obstacles(grid_map, robot.start, None, blocked))
    discovered: set[tuple[int, int]] = set()
    known_blocked: set[tuple[int, int]] = set(blocked)

    legs: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    fog_frames: list[dict[str, Any]] = []
    revealed_obstacles: list[list[int]] = []
    total_replan_count = 0
    total_nodes = 0
    total_time = 0.0
    cumulative_cost = 0.0
    cumulative_battery = 0.0
    dump_trips = 0
    charge_trips = 0
    step_counter = 0

    def init_sense() -> None:
        init_rev, init_obs = sense_area(
            grid_map=grid_map,
            pos=cur_pos,
            sensor_radius=robot.sensor_radius,
            discovered=discovered,
            hidden_obstacles=hidden_obs,
            known_blocked=known_blocked,
            revealed_obstacles=revealed_obstacles,
        )
        timeline.append(
            {
                "step": 0,
                "pos": [cur_pos[0], cur_pos[1]],
                "action": "START",
                "event": f"{robot.name} bật cảm biến (R={robot.sensor_radius})",
                "leg_index": 0,
                "purpose": "start",
                "target_id": None,
                "battery": round(battery, 2),
                "max_battery": robot.max_battery,
                "load": round(load, 2),
                "max_capacity": robot.max_capacity,
                "collected_ids": [],
                "cumulative_cost": 0.0,
                "cumulative_battery": 0.0,
            }
        )
        fog_frames.append({"step": 0, "revealed": init_rev, "obstacles": init_obs, "replanned": False})

    init_sense()

    def execute_online_leg(
        purpose: str,
        target_label: Optional[str],
        goal_states: set[tuple[int, int]],
        end_event: str,
        on_arrive: Any,
    ) -> bool:
        nonlocal cur_pos, battery, cumulative_cost, cumulative_battery
        nonlocal total_replan_count, total_nodes, total_time, step_counter

        res = online_replan(
            grid_map=grid_map,
            start=cur_pos,
            goal_states=goal_states,
            sensor_radius=robot.sensor_radius,
            hidden_obstacles=hidden_obs,
            extra_blocked=blocked,
            initial_discovered=discovered,
            initial_known_blocked=known_blocked,
        )
        discovered.update(tuple(p) for p in res["discovered_cells"])
        known_blocked.update(tuple(p) for p in res["known_blocked"])
        total_replan_count += res["replan_count"]
        total_nodes += res["nodes_expanded"]
        total_time += res["time_ms"]
        for obs in res["newly_discovered_obstacles"]:
            if obs not in revealed_obstacles:
                revealed_obstacles.append(obs)

        if not res["found"]:
            return False

        leg_idx = len(legs) + 1
        path = [tuple(p) for p in res["path"]]
        legs.append(
            {
                "leg_index": leg_idx,
                "purpose": purpose,
                "target_id": target_label,
                "from": [path[0][0], path[0][1]],
                "to": [path[-1][0], path[-1][1]],
                "path": res["path"],
                "actions": res["actions"],
                "expanded": res["expanded"],
                "steps": res["steps"],
                "cost": res["total_cost"],
                "battery_used": res["battery_used"],
                "nodes_expanded": res["nodes_expanded"],
                "time_ms": res["time_ms"],
            }
        )

        leg_fog = res["fog_frames"]
        if len(path) > 1:
            for idx in range(1, len(path)):
                nr, nc = path[idx]
                act = res["actions"][idx - 1]
                m_cost = grid_map.move_cost(nr, nc)
                b_cost = grid_map.battery_cost(nr, nc)
                battery = max(0.0, battery - b_cost)
                cumulative_cost += m_cost
                cumulative_battery += b_cost
                step_counter += 1
                cur_pos = (nr, nc)
                is_last = idx == len(path) - 1
                if is_last:
                    on_arrive()
                timeline.append(
                    {
                        "step": step_counter,
                        "pos": [cur_pos[0], cur_pos[1]],
                        "action": act,
                        "event": end_event if is_last else "",
                        "leg_index": leg_idx,
                        "purpose": purpose,
                        "target_id": target_label,
                        "battery": round(battery, 2),
                        "max_battery": robot.max_battery,
                        "load": round(load, 2),
                        "max_capacity": robot.max_capacity,
                        "collected_ids": list(collected_ids),
                        "cumulative_cost": round(cumulative_cost, 2),
                        "cumulative_battery": round(cumulative_battery, 2),
                    }
                )
                ff = leg_fog[idx] if idx < len(leg_fog) else {"revealed": [], "obstacles": [], "replanned": False}
                fog_frames.append(
                    {
                        "step": step_counter,
                        "revealed": ff["revealed"],
                        "obstacles": ff["obstacles"],
                        "replanned": ff["replanned"],
                    }
                )
        else:
            on_arrive()
        return True

    for _ in range(len(remaining) * 4 + 10):
        if not remaining:
            break
        # Chọn điểm gần nhất theo bản đồ niềm tin hiện tại
        candidates: list[tuple[TrashPoint, SearchResult]] = []
        for tp in remaining:
            r = _solve_to(grid_map, astar, "OnlineReplan", cur_pos, {tp.pos}, known_blocked)
            if r.found:
                candidates.append((tp, r))
        if not candidates:
            unreachable_ids = [t.id for t in remaining]
            break

        chosen_tp, est_res = min(candidates, key=lambda item: (item[1].total_cost, -item[0].priority, item[0].id))

        if load + chosen_tp.weight > robot.max_capacity and grid_map.depots:
            def on_dump() -> None:
                nonlocal load, dump_trips
                if load > 0:
                    dump_trips += 1
                load = 0.0

            if not execute_online_leg(
                "dump", "DEPOT", set(grid_map.depots), f"{robot.name} đổ rác tại Depot", on_dump
            ):
                unreachable_ids = [t.id for t in remaining]
                break
            continue

        if grid_map.chargers and cur_pos not in grid_map.chargers and battery < est_res.battery_used + 22.0:
            def on_chg() -> None:
                nonlocal battery, charge_trips
                battery = float(robot.max_battery)
                charge_trips += 1

            if execute_online_leg(
                "charge", "CHARGER", set(grid_map.chargers), f"{robot.name} sạc pin đầy", on_chg
            ):
                continue

        def on_col(tp: TrashPoint = chosen_tp) -> None:
            nonlocal load
            load += tp.weight
            collected_ids.append(tp.id)

        ok = execute_online_leg(
            "collect",
            chosen_tp.id,
            {chosen_tp.pos},
            f"{robot.name} thu gom {chosen_tp.id}",
            on_col,
        )
        if not ok:
            unreachable_ids = [t.id for t in remaining]
            break
        remaining = [t for t in remaining if t.id != chosen_tp.id]

    completed = len(unreachable_ids) == 0 and len(remaining) == 0
    if completed and grid_map.depots and (load > 0 or cur_pos not in grid_map.depots):
        def on_ret() -> None:
            nonlocal load, dump_trips
            if load > 0:
                dump_trips += 1
            load = 0.0

        if not execute_online_leg("return", "DEPOT", set(grid_map.depots), f"{robot.name} về Depot", on_ret):
            completed = False

    return {
        "algorithm": "OnlineReplan",
        "robot": robot.to_dict(),
        "completed": completed,
        "unreachable_ids": unreachable_ids,
        "message": (
            f"OnlineReplan hoàn thành với {total_replan_count} lần tái lập lộ trình."
            if completed
            else "Đường đi bị chặn hoàn toàn."
        ),
        "replan_count": total_replan_count,
        "revealed_obstacles": revealed_obstacles,
        "fog_frames": fog_frames,
        "legs": legs,
        "timeline": timeline,
        "summary": {
            "completed": completed,
            "total_steps": step_counter,
            "total_cost": round(cumulative_cost, 2),
            "total_battery_used": round(cumulative_battery, 2),
            "total_nodes_expanded": total_nodes,
            "total_time_ms": round(total_time, 4),
            "dump_trips": dump_trips,
            "charge_trips": charge_trips,
            "trash_collected": len(collected_ids),
            "trash_total": len(grid_map.trash_points),
        },
    }


def _run_adversarial_mission(
    grid_map: GridMap,
    robot: Robot,
    blocked: set[tuple[int, int]],
    trash_subset: Optional[list[TrashPoint]] = None,
    initial_battery: Optional[float] = None,
    initial_load: float = 0.0,
) -> dict[str, Any]:
    """Chạy toàn bộ nhiệm vụ kết hợp né tác nhân động bằng Alpha-Beta Pruning."""
    cur_pos = robot.start
    load = float(initial_load)
    battery = float(initial_battery) if initial_battery is not None else float(robot.max_battery)
    remaining = list(trash_subset) if trash_subset is not None else list(grid_map.trash_points)
    collected_ids: list[str] = []
    unreachable_ids: list[str] = []

    agents_state = _auto_demo_agents(grid_map, robot.start, None, blocked)
    if agents_state is None:
        agents_state = [
            {
                "id": ag.id,
                "kind": ag.kind,
                "pos": ag.pos,
                "patrol": list(ag.patrol) if ag.patrol else [ag.pos],
                "idx": 0,
            }
            for ag in grid_map.dynamic_agents
        ]

    initial_agents = [
        {"id": a["id"], "kind": a["kind"], "pos": [a["pos"][0], a["pos"][1]]}
        for a in agents_state
    ]
    agent_frames: list[list[Any]] = [
        [[a["id"], a["kind"], [a["pos"][0], a["pos"][1]]] for a in agents_state]
    ]

    legs: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = [
        {
            "step": 0,
            "pos": [cur_pos[0], cur_pos[1]],
            "action": "START",
            "event": f"{robot.name} kích hoạt né tác nhân Alpha-Beta",
            "leg_index": 0,
            "purpose": "start",
            "target_id": None,
            "battery": round(battery, 2),
            "max_battery": robot.max_battery,
            "load": 0.0,
            "max_capacity": robot.max_capacity,
            "collected_ids": [],
            "cumulative_cost": 0.0,
            "cumulative_battery": 0.0,
        }
    ]

    cumulative_cost = 0.0
    cumulative_battery = 0.0
    total_nodes = 0
    total_time = 0.0
    total_ab_calls = 0
    total_pruned = 0
    total_collisions = 0
    dump_trips = 0
    charge_trips = 0
    step_counter = 0

    def run_leg(
        purpose: str,
        target_label: Optional[str],
        goal_pos: tuple[int, int],
        end_event: str,
        on_arrive: Any,
    ) -> bool:
        nonlocal cur_pos, battery, cumulative_cost, cumulative_battery, agents_state
        nonlocal total_nodes, total_time, total_ab_calls, total_pruned, total_collisions, step_counter

        ep = run_adversarial_episode(
            grid_map=grid_map,
            start=cur_pos,
            goal=goal_pos,
            agents=agents_state,
            extra_blocked=blocked,
            trash_positions={tp.pos for tp in remaining},
        )
        agents_state = ep["final_agents"]
        total_nodes += ep["nodes_expanded"]
        total_time += ep["time_ms"]
        total_ab_calls += ep["alpha_beta_calls"]
        total_pruned += ep["pruned_branches"]
        total_collisions += ep["collisions"]

        if not ep["found"]:
            return False

        leg_idx = len(legs) + 1
        path = [tuple(p) for p in ep["path"]]
        legs.append(
            {
                "leg_index": leg_idx,
                "purpose": purpose,
                "target_id": target_label,
                "from": [path[0][0], path[0][1]],
                "to": [path[-1][0], path[-1][1]],
                "path": ep["path"],
                "actions": ep["actions"],
                "expanded": ep["expanded"],
                "steps": ep["steps"],
                "cost": ep["total_cost"],
                "battery_used": ep["battery_used"],
                "nodes_expanded": ep["nodes_expanded"],
                "time_ms": ep["time_ms"],
            }
        )

        ep_agents = ep["agent_frames"]
        if len(path) > 1:
            for idx in range(1, len(path)):
                nr, nc = path[idx]
                act = ep["actions"][idx - 1]
                if (nr, nc) != cur_pos:
                    m_cost = grid_map.move_cost(nr, nc)
                    b_cost = grid_map.battery_cost(nr, nc)
                else:
                    m_cost = 0.5
                    b_cost = 0.2
                battery = max(0.0, battery - b_cost)
                cumulative_cost += m_cost
                cumulative_battery += b_cost
                step_counter += 1
                cur_pos = (nr, nc)
                is_last = idx == len(path) - 1
                if is_last:
                    on_arrive()
                timeline.append(
                    {
                        "step": step_counter,
                        "pos": [cur_pos[0], cur_pos[1]],
                        "action": act,
                        "event": end_event if is_last else "",
                        "leg_index": leg_idx,
                        "purpose": purpose,
                        "target_id": target_label,
                        "battery": round(battery, 2),
                        "max_battery": robot.max_battery,
                        "load": round(load, 2),
                        "max_capacity": robot.max_capacity,
                        "collected_ids": list(collected_ids),
                        "cumulative_cost": round(cumulative_cost, 2),
                        "cumulative_battery": round(cumulative_battery, 2),
                    }
                )
                agent_frames.append(ep_agents[idx] if idx < len(ep_agents) else ep_agents[-1])
        else:
            on_arrive()
        return True

    for _ in range(len(remaining) * 4 + 10):
        if not remaining:
            break
        candidates = []
        for tp in remaining:
            r = _solve_to(grid_map, astar, "AlphaBeta", cur_pos, {tp.pos}, blocked)
            if r.found:
                candidates.append((tp, r))
        if not candidates:
            unreachable_ids = [t.id for t in remaining]
            break

        chosen_tp, est_res = min(candidates, key=lambda item: (item[1].total_cost, -item[0].priority, item[0].id))

        if load + chosen_tp.weight > robot.max_capacity and grid_map.depots:
            nearest_dep = min(
                grid_map.depots,
                key=lambda d: _solve_to(grid_map, astar, "AlphaBeta", cur_pos, {d}, blocked).total_cost,
            )

            def on_dump() -> None:
                nonlocal load, dump_trips
                if load > 0:
                    dump_trips += 1
                load = 0.0

            if not run_leg("dump", "DEPOT", nearest_dep, f"{robot.name} đổ rác tại Depot", on_dump):
                unreachable_ids = [t.id for t in remaining]
                break
            continue

        if grid_map.chargers and cur_pos not in grid_map.chargers and battery < est_res.battery_used + 22.0:
            nearest_chg = min(
                grid_map.chargers,
                key=lambda c: _solve_to(grid_map, astar, "AlphaBeta", cur_pos, {c}, blocked).total_cost,
            )

            def on_chg() -> None:
                nonlocal battery, charge_trips
                battery = float(robot.max_battery)
                charge_trips += 1

            if run_leg("charge", "CHARGER", nearest_chg, f"{robot.name} sạc pin đầy", on_chg):
                continue

        def on_col(tp: TrashPoint = chosen_tp) -> None:
            nonlocal load
            load += tp.weight
            collected_ids.append(tp.id)

        if not run_leg("collect", chosen_tp.id, chosen_tp.pos, f"{robot.name} thu gom {chosen_tp.id}", on_col):
            unreachable_ids = [t.id for t in remaining]
            break
        remaining = [t for t in remaining if t.id != chosen_tp.id]

    completed = len(unreachable_ids) == 0 and len(remaining) == 0
    if completed and grid_map.depots and (load > 0 or cur_pos not in grid_map.depots):
        nearest_dep = min(
            grid_map.depots,
            key=lambda d: _solve_to(grid_map, astar, "AlphaBeta", cur_pos, {d}, blocked).total_cost,
        )

        def on_ret() -> None:
            nonlocal load, dump_trips
            if load > 0:
                dump_trips += 1
            load = 0.0

        if not run_leg("return", "DEPOT", nearest_dep, f"{robot.name} về Depot", on_ret):
            completed = False

    return {
        "algorithm": "AlphaBeta",
        "robot": robot.to_dict(),
        "completed": completed,
        "unreachable_ids": unreachable_ids,
        "message": (
            f"Alpha-Beta hoàn tất (gọi {total_ab_calls} lần, cắt tỉa {total_pruned} nhánh, va chạm={total_collisions})."
            if completed
            else "Không thể hoàn thành lộ trình."
        ),
        "initial_agents": initial_agents,
        "agent_frames": agent_frames,
        "alpha_beta_calls": total_ab_calls,
        "pruned_branches": total_pruned,
        "collisions": total_collisions,
        "legs": legs,
        "timeline": timeline,
        "summary": {
            "completed": completed,
            "total_steps": step_counter,
            "total_cost": round(cumulative_cost, 2),
            "total_battery_used": round(cumulative_battery, 2),
            "total_nodes_expanded": total_nodes,
            "total_time_ms": round(total_time, 4),
            "dump_trips": dump_trips,
            "charge_trips": charge_trips,
            "trash_collected": len(collected_ids),
            "trash_total": len(grid_map.trash_points),
        },
    }


def _run_auto_pipeline_mission(
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
    max_ticks: int = 450,
    trash_subset: Optional[list[TrashPoint]] = None,
    robots_override: Optional[list[Robot]] = None,
    initial_battery: Optional[float] = None,
    initial_load: float = 0.0,
) -> dict[str, Any]:
    """
    Chế độ tích hợp 4 tầng hoàn chỉnh cho đề tài T6:
    1. CSP (Backtracking + MRV + Forward Checking): chia điểm rác cho các robot.
    2. Local Search (Simulated Annealing): tối ưu thứ tự thu gom cho từng robot.
    3. Complex Environment (Online A* + Fog of War): cảm biến dùng chung & tái lập lộ trình khi phát hiện vật cản ẩn.
    4. Adversarial (Minimax + Alpha-Beta Pruning): né tránh phương tiện/người đi bộ động theo thời gian thực.
    """
    robots = list(robots_override) if robots_override is not None else list(grid_map.robots)
    primary = robots[0]
    active_trash = list(trash_subset) if trash_subset is not None else list(grid_map.trash_points)
    trash_by_id = {tp.id: tp for tp in active_trash}

    # Layer 1: CSP assignment
    csp = MultiRobotCSP(grid_map, robots=robots, trash_points=active_trash, extra_blocked=blocked)
    csp_res = backtracking_csp(csp)
    if not csp_res["solved"]:
        return {
            "algorithm": "AutoPipeline",
            "robot": primary.to_dict(),
            "robots": [r.to_dict() for r in robots],
            "completed": False,
            "unreachable_ids": [tp.id for tp in active_trash],
            "message": "CSP không tìm được phương án phân công hợp lệ.",
            "csp_info": csp_res,
            "optimizations": {},
            "multi_paths": [],
            "fog_frames": [],
            "revealed_obstacles": [],
            "replan_count": 0,
            "initial_agents": [],
            "agent_frames": [],
            "alpha_beta_calls": 0,
            "pruned_branches": 0,
            "collisions": 0,
            "legs": [],
            "timeline": [],
            "summary": {
                "completed": False,
                "total_steps": 0,
                "total_cost": 0.0,
                "total_battery_used": 0.0,
                "total_nodes_expanded": csp_res["nodes_visited"],
                "total_time_ms": csp_res["time_ms"],
                "dump_trips": 0,
                "charge_trips": 0,
                "trash_collected": 0,
                "trash_total": len(active_trash),
            },
        }

    # Layer 2: Simulated Annealing per robot
    optimizations: dict[str, Any] = {}
    robot_states: dict[str, dict[str, Any]] = {}
    total_nodes = int(csp_res["nodes_visited"])
    total_time = float(csp_res["time_ms"])

    for idx_rb, rb in enumerate(robots):
        assigned_ids = csp_res["robot_tasks"].get(rb.id, [])
        subset = [trash_by_id[tid] for tid in assigned_ids if tid in trash_by_id]
        if subset:
            rp = TrashRouteProblem(grid_map, rb, trash_points=subset, extra_blocked=blocked)
            opt = simulated_annealing(rp, max_iterations=500, seed=42)
            optimizations[rb.id] = opt
            order = list(opt["best_order"])
            total_time += float(opt["time_ms"])
        else:
            order = []

        rb_load = float(initial_load) if idx_rb == 0 else 0.0
        rb_bat = float(initial_battery) if (idx_rb == 0 and initial_battery is not None) else float(rb.max_battery)
        robot_states[rb.id] = {
            "robot": rb,
            "pos": rb.start,
            "load": rb_load,
            "battery": rb_bat,
            "order": order,
            "purpose": "idle",
            "goal": None,
            "target_id": None,
            "path": [],
            "visit_counts": {},
            "done": False,
            "dump_trips": 0,
            "charge_trips": 0,
            "cost": 0.0,
            "bat_used": 0.0,
            "steps": 0,
            "traversed": [list(rb.start)],
            "event": "",
        }

    # Shared Fog of War memory (Layer 3)
    specials = set(grid_map.depots) | set(grid_map.chargers) | {tp.pos for tp in grid_map.trash_points}
    specials.update(rb.start for rb in robots)
    hidden_obs = {p for p in grid_map.hidden_obstacles if p not in specials and p not in blocked}
    discovered: set[tuple[int, int]] = set()
    known_blocked: set[tuple[int, int]] = set(blocked)
    revealed_obstacles: list[list[int]] = []
    replan_count = 0

    # Moving agents (Layer 4)
    sim_agents: list[dict[str, Any]] = [
        {
            "id": ag.id,
            "kind": ag.kind,
            "pos": ag.pos,
            "patrol": list(ag.patrol) if ag.patrol else [ag.pos],
            "idx": 0,
        }
        for ag in grid_map.dynamic_agents
    ]
    initial_agents = [{"id": a["id"], "kind": a["kind"], "pos": [a["pos"][0], a["pos"][1]]} for a in sim_agents]
    agent_frames: list[list[Any]] = [[[a["id"], a["kind"], [a["pos"][0], a["pos"][1]]] for a in sim_agents]]

    alpha_beta_calls = 0
    pruned_branches = 0
    collisions = 0
    collected_ids: set[str] = set()
    fog_frames: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []

    def sense_all() -> tuple[list[list[int]], list[list[int]]]:
        new_cells: list[list[int]] = []
        new_obs: list[list[int]] = []
        for st in robot_states.values():
            rev, obs = sense_area(
                grid_map=grid_map,
                pos=st["pos"],
                sensor_radius=st["robot"].sensor_radius,
                discovered=discovered,
                hidden_obstacles=hidden_obs,
                known_blocked=known_blocked,
                revealed_obstacles=revealed_obstacles,
            )
            new_cells.extend(rev)
            new_obs.extend(obs)
        return new_cells, new_obs

    def plan_path(src: tuple[int, int], goals: Iterable[tuple[int, int]], extra: Optional[set[tuple[int, int]]] = None) -> list[tuple[int, int]]:
        nonlocal total_nodes, total_time
        obs = extra if extra is not None else known_blocked
        res = _solve_to(grid_map, astar, "AutoPipeline", src, goals, obs)
        total_nodes += res.nodes_expanded
        total_time += res.time_ms
        return list(res.path) if res.found else []

    def choose_next_goal(st: dict[str, Any]) -> None:
        rb: Robot = st["robot"]
        if not st["order"]:
            if grid_map.depots and (st["load"] > 0 or st["pos"] not in grid_map.depots):
                path = plan_path(st["pos"], grid_map.depots)
                if path:
                    st["purpose"] = "return"
                    st["target_id"] = "DEPOT"
                    st["goal"] = path[-1]
                    st["path"] = path
                    st["visit_counts"] = {st["pos"]: 1}
                    return
            st["done"] = True
            st["purpose"] = "done"
            st["goal"] = None
            st["path"] = []
            return

        next_tp = trash_by_id[st["order"][0]]
        if st["load"] + next_tp.weight > rb.max_capacity and grid_map.depots:
            path = plan_path(st["pos"], grid_map.depots)
            if path:
                st["purpose"] = "dump"
                st["target_id"] = "DEPOT"
                st["goal"] = path[-1]
                st["path"] = path
                st["visit_counts"] = {st["pos"]: 1}
                return

        leg_res = _solve_to(grid_map, astar, "AutoPipeline", st["pos"], {next_tp.pos}, known_blocked)
        total_nodes_add = leg_res.nodes_expanded
        if leg_res.found and grid_map.chargers and st["pos"] not in grid_map.chargers:
            after = _solve_to(grid_map, astar, "AutoPipeline", next_tp.pos, grid_map.chargers, known_blocked)
            needed = leg_res.battery_used + (after.battery_used if after.found else 0.0) + 4.0
            if needed > rb.max_battery:
                needed = min(rb.max_battery, leg_res.battery_used + 2.0)
            if st["battery"] < needed:
                c_path = plan_path(st["pos"], grid_map.chargers)
                if c_path and st["battery"] >= grid_map.path_battery_cost(c_path):
                    st["purpose"] = "charge"
                    st["target_id"] = "CHARGER"
                    st["goal"] = c_path[-1]
                    st["path"] = c_path
                    st["visit_counts"] = {st["pos"]: 1}
                    return

        if leg_res.found:
            st["purpose"] = "collect"
            st["target_id"] = next_tp.id
            st["goal"] = next_tp.pos
            st["path"] = list(leg_res.path)
            st["visit_counts"] = {st["pos"]: 1}
        else:
            st["done"] = True
            st["purpose"] = "blocked"
            st["goal"] = None
            st["path"] = []
        nonlocal total_nodes
        total_nodes += total_nodes_add

    def handle_arrival(st: dict[str, Any]) -> None:
        rb: Robot = st["robot"]
        if st["purpose"] == "collect" and st["target_id"] in trash_by_id:
            tp = trash_by_id[st["target_id"]]
            st["load"] += tp.weight
            collected_ids.add(tp.id)
            if st["order"] and st["order"][0] == tp.id:
                st["order"].pop(0)
            st["event"] = f"{rb.name} thu gom {tp.id} ({tp.weight:.0f} kg)"
        elif st["purpose"] in ("dump", "return"):
            amt = round(st["load"], 1)
            if st["load"] > 0:
                st["dump_trips"] += 1
            st["load"] = 0.0
            st["event"] = f"{rb.name} đổ {amt} kg tại Depot" if amt > 0 else f"{rb.name} về Depot"
        elif st["purpose"] == "charge":
            st["battery"] = float(rb.max_battery)
            st["charge_trips"] += 1
            st["event"] = f"{rb.name} sạc đầy pin (100%)"
        st["goal"] = None
        st["path"] = []

    init_cells, init_obs = sense_all()
    fog_frames.append({"step": 0, "revealed": init_cells, "obstacles": init_obs, "replanned": False})

    for st in robot_states.values():
        choose_next_goal(st)

    def snapshot_tick(tick: int) -> dict[str, Any]:
        robots_snap: dict[str, Any] = {}
        agg_cost = 0.0
        agg_bat = 0.0
        for rid, st in robot_states.items():
            rb: Robot = st["robot"]
            agg_cost += st["cost"]
            agg_bat += st["bat_used"]
            robots_snap[rid] = {
                "pos": [st["pos"][0], st["pos"][1]],
                "battery": round(st["battery"], 2),
                "max_battery": rb.max_battery,
                "load": round(st["load"], 2),
                "max_capacity": rb.max_capacity,
                "event": st["event"],
                "purpose": st["purpose"],
            }
        p = robots_snap[primary.id]
        ev_list = [v["event"] for v in robots_snap.values() if v["event"]]
        return {
            "step": tick,
            "pos": p["pos"],
            "action": "AUTO",
            "event": " | ".join(ev_list) if tick > 0 else f"Auto 4 tầng khởi chạy ({len(robots)} robot)",
            "purpose": p["purpose"],
            "battery": p["battery"],
            "max_battery": primary.max_battery,
            "load": p["load"],
            "max_capacity": primary.max_capacity,
            "collected_ids": sorted(collected_ids),
            "cumulative_cost": round(agg_cost, 2),
            "cumulative_battery": round(agg_bat, 2),
            "robots": robots_snap,
        }

    timeline.append(snapshot_tick(0))

    for tick in range(1, max_ticks + 1):
        if all(st["done"] for st in robot_states.values()):
            break

        for st in robot_states.values():
            st["event"] = ""

        # Compute intended next step for each active robot
        intended: dict[str, tuple[tuple[int, int], str]] = {}
        for rid, st in robot_states.items():
            if st["done"]:
                intended[rid] = (st["pos"], "WAIT")
                continue
            if st["goal"] is None:
                choose_next_goal(st)
                if st["done"]:
                    intended[rid] = (st["pos"], "WAIT")
                    continue

            cur = st["pos"]
            goal_pos = st["goal"]
            if cur == goal_pos:
                handle_arrival(st)
                choose_next_goal(st)
                intended[rid] = (cur, "WAIT")
                continue

            if len(st["path"]) < 2 or st["path"][0] != cur or any(p in known_blocked for p in st["path"][1:]):
                new_p = plan_path(cur, {goal_pos})
                if len(new_p) >= 2:
                    st["path"] = new_p
                    replan_count += 1
                else:
                    st["done"] = True
                    st["purpose"] = "blocked"
                    intended[rid] = (cur, "WAIT")
                    continue

            min_ag_dist = min(
                (abs(cur[0] - a["pos"][0]) + abs(cur[1] - a["pos"][1]) for a in sim_agents),
                default=99,
            )

            if min_ag_dist <= 3 and sim_agents:
                if st["visit_counts"].get(cur, 0) >= 4:
                    detour_obs = known_blocked | {a["pos"] for a in sim_agents if a["pos"] != goal_pos}
                    detour = plan_path(cur, {goal_pos}, extra=detour_obs)
                    if len(detour) >= 2:
                        st["path"] = detour
                        nxt = detour[1]
                        act = DELTA_TO_ACTION.get((nxt[0] - cur[0], nxt[1] - cur[1]), "WAIT")
                    else:
                        nxt, act = cur, "WAIT"
                else:
                    uncollected_trash = {
                        tp.pos for tid, tp in trash_by_id.items() if tid not in collected_ids
                    }
                    game = AvoidanceGame(
                        grid_map,
                        goal_pos,
                        extra_blocked=known_blocked,
                        trash_positions=uncollected_trash,
                    )
                    ab = alpha_beta_search(
                        game,
                        (cur, tuple(a["pos"] for a in sim_agents)),
                        max_depth=3,
                        visit_counts=st["visit_counts"],
                    )
                    alpha_beta_calls += 1
                    pruned_branches += ab["pruned_branches"]
                    total_nodes += ab["nodes_evaluated"]
                    act = ab["action"]
                    if act == "WAIT":
                        nxt = cur
                    else:
                        dr, dc = ACTION_DELTA[act]
                        nxt = (cur[0] + dr, cur[1] + dc)
                    st["path"] = []
            else:
                nxt = st["path"][1]
                act = DELTA_TO_ACTION.get((nxt[0] - cur[0], nxt[1] - cur[1]), "WAIT")

            intended[rid] = (nxt, act)

        # Advance dynamic agents (shared vehicle + pedestrian collision & trash avoidance)
        uncollected_trash = {tp.pos for tid, tp in trash_by_id.items() if tid not in collected_ids}
        old_agent_pos = {a["pos"] for a in sim_agents}
        advance_agents(
            sim_agents,
            tick,
            grid_map,
            known_blocked,
            trash_positions=uncollected_trash,
        )
        new_agent_pos = {a["pos"] for a in sim_agents}

        # Apply robot moves with anti-collision yield/sidestep
        for rid, st in robot_states.items():
            if st["done"]:
                continue
            cur = st["pos"]
            nxt, act = intended[rid]

            if nxt in new_agent_pos or (nxt in old_agent_pos and cur in new_agent_pos):
                if cur not in new_agent_pos and cur not in old_agent_pos:
                    nxt, act = cur, "WAIT"
                else:
                    evaded = False
                    cands: list[tuple[int, int, str, tuple[int, int]]] = []
                    for d_name, dr, dc in DIRECTIONS:
                        cp = (cur[0] + dr, cur[1] + dc)
                        if (
                            grid_map.is_walkable(cp[0], cp[1], extra_blocked=known_blocked)
                            and cp not in new_agent_pos
                            and not (cp in old_agent_pos and cur in new_agent_pos)
                        ):
                            g = st["goal"]
                            dist_g = abs(cp[0] - g[0]) + abs(cp[1] - g[1]) if g else 0
                            cands.append((st["visit_counts"].get(cp, 0), dist_g, d_name, cp))
                    if cands:
                        cands.sort(key=lambda item: (item[0], item[1]))
                        _, _, act, nxt = cands[0]
                        evaded = True
                    if not evaded:
                        collisions += 1

            if nxt != cur:
                m_cost = grid_map.move_cost(nxt[0], nxt[1])
                b_cost = grid_map.battery_cost(nxt[0], nxt[1])
                st["battery"] = max(0.0, st["battery"] - b_cost)
                st["cost"] += m_cost
                st["bat_used"] += b_cost
                st["steps"] += 1
                if st["path"] and len(st["path"]) >= 2 and st["path"][1] == nxt:
                    st["path"] = st["path"][1:]
                else:
                    st["path"] = []
            else:
                st["cost"] += 0.3
                st["bat_used"] += 0.1
                st["battery"] = max(0.0, st["battery"] - 0.1)

            st["pos"] = nxt
            st["traversed"].append([nxt[0], nxt[1]])
            st["visit_counts"][nxt] = st["visit_counts"].get(nxt, 0) + 1

            if st["goal"] is not None and st["pos"] == st["goal"]:
                handle_arrival(st)
                choose_next_goal(st)

        # Shared Fog of War sensing after movement
        new_cells, new_obs = sense_all()
        replanned_tick = False
        if new_obs:
            for st in robot_states.values():
                if not st["done"] and st["goal"] and any(p in known_blocked for p in st["path"][1:]):
                    st["path"] = plan_path(st["pos"], {st["goal"]})
                    replan_count += 1
                    replanned_tick = True

        fog_frames.append(
            {"step": tick, "revealed": new_cells, "obstacles": new_obs, "replanned": replanned_tick}
        )
        agent_frames.append([[a["id"], a["kind"], [a["pos"][0], a["pos"][1]]] for a in sim_agents])
        timeline.append(snapshot_tick(tick))

    completed = len(collected_ids) == len(grid_map.trash_points) and all(
        st["done"] and st["purpose"] != "blocked" for st in robot_states.values()
    )
    multi_paths = [
        {"robot_id": rid, "color": st["robot"].color, "path": st["traversed"]}
        for rid, st in robot_states.items()
    ]
    total_steps = sum(st["steps"] for st in robot_states.values())
    total_cost = sum(st["cost"] for st in robot_states.values())
    total_bat = sum(st["bat_used"] for st in robot_states.values())
    dump_trips = sum(st["dump_trips"] for st in robot_states.values())
    charge_trips = sum(st["charge_trips"] for st in robot_states.values())

    return {
        "algorithm": "AutoPipeline",
        "robot": primary.to_dict(),
        "robots": [r.to_dict() for r in robots],
        "completed": completed,
        "unreachable_ids": [tp.id for tp in grid_map.trash_points if tp.id not in collected_ids],
        "message": (
            f"Auto 4 tầng hoàn tất: {len(collected_ids)}/{len(grid_map.trash_points)} điểm, "
            f"{replan_count} replan, {collisions} va chạm."
        ),
        "csp_info": csp_res,
        "optimizations": optimizations,
        "multi_paths": multi_paths,
        "fog_frames": fog_frames,
        "revealed_obstacles": revealed_obstacles,
        "replan_count": replan_count,
        "initial_agents": initial_agents,
        "agent_frames": agent_frames,
        "alpha_beta_calls": alpha_beta_calls,
        "pruned_branches": pruned_branches,
        "collisions": collisions,
        "legs": [],
        "timeline": timeline,
        "summary": {
            "completed": completed,
            "total_steps": total_steps,
            "total_cost": round(total_cost, 2),
            "total_battery_used": round(total_bat, 2),
            "total_nodes_expanded": total_nodes,
            "total_time_ms": round(total_time, 4),
            "dump_trips": dump_trips,
            "charge_trips": charge_trips,
            "trash_collected": len(collected_ids),
            "trash_total": len(grid_map.trash_points),
        },
    }


def replan_from_state(
    grid_map: GridMap,
    algo_name: str = "AStar",
    mode: str = "single",
    current_pos: Optional[Iterable[int]] = None,
    battery: Optional[float] = None,
    load: Optional[float] = None,
    remaining_trash_ids: Optional[Iterable[str]] = None,
    target_id: Optional[str] = None,
    extra_blocked: Optional[Iterable[Iterable[int]]] = None,
) -> dict[str, Any]:
    """Tái lập lộ trình trực tiếp từ vị trí hiện tại khi người dùng đặt/xóa rào chắn giữa chừng."""
    algo_id = _resolve_algorithm_id(algo_name)
    blocked = _parse_blocked(extra_blocked)
    base_rb = grid_map.robots[0]
    cur = (int(current_pos[0]), int(current_pos[1])) if current_pos is not None else base_rb.start  # type: ignore[index]

    mode_key = str(mode or "single").strip().lower()
    if mode_key == "single":
        return run_single_target(
            grid_map=grid_map,
            algo_name=algo_id,
            start=cur,
            target_id=target_id,
            extra_blocked=blocked,
        )

    rem_ids = set(remaining_trash_ids) if remaining_trash_ids is not None else {tp.id for tp in grid_map.trash_points}
    trash_subset = [tp for tp in grid_map.trash_points if tp.id in rem_ids]
    temp_rb = Robot(
        id=base_rb.id,
        name=base_rb.name,
        start=cur,
        max_capacity=base_rb.max_capacity,
        max_battery=base_rb.max_battery,
        sensor_radius=base_rb.sensor_radius,
        color=base_rb.color,
    )
    init_bat = float(battery) if battery is not None else float(base_rb.max_battery)
    init_load = float(load) if load is not None else 0.0

    if algo_id in PATHFINDING_SOLVERS:
        return _simulate_single_robot_mission(
            grid_map=grid_map,
            robot=temp_rb,
            trash_subset=trash_subset,
            solver_fn=PATHFINDING_SOLVERS[algo_id],
            algo_key=algo_id,
            blocked=blocked,
            initial_battery=init_bat,
            initial_load=init_load,
        )

    if algo_id in ("HillClimbing", "SimulatedAnnealing"):
        route_prob = TrashRouteProblem(grid_map, temp_rb, trash_points=trash_subset, extra_blocked=blocked)
        opt = hill_climbing(route_prob) if algo_id == "HillClimbing" else simulated_annealing(route_prob)
        sim = _simulate_single_robot_mission(
            grid_map=grid_map,
            robot=temp_rb,
            trash_subset=trash_subset,
            solver_fn=astar,
            algo_key=algo_id,
            blocked=blocked,
            fixed_order=opt["best_order"],
            initial_battery=init_bat,
            initial_load=init_load,
        )
        sim["optimization"] = opt
        sim["message"] = (
            f"{algo_id} tối ưu thứ tự thu gom: chi phí dự kiến {opt['initial_cost']} → {opt['best_cost']}."
        )
        return sim

    if algo_id == "OnlineReplan":
        return _run_online_mission(
            grid_map=grid_map,
            robot=temp_rb,
            blocked=blocked,
            trash_subset=trash_subset,
            initial_battery=init_bat,
            initial_load=init_load,
        )

    if algo_id == "AlphaBeta":
        return _run_adversarial_mission(
            grid_map=grid_map,
            robot=temp_rb,
            blocked=blocked,
            trash_subset=trash_subset,
            initial_battery=init_bat,
            initial_load=init_load,
        )

    if algo_id in ("BacktrackingCSP", "AutoPipeline"):
        robots_ovr = [temp_rb, *grid_map.robots[1:]]
        if algo_id == "BacktrackingCSP":
            return _run_csp_multi_robot_mission(
                grid_map=grid_map,
                blocked=blocked,
                trash_subset=trash_subset,
                robots_override=robots_ovr,
                initial_battery=init_bat,
                initial_load=init_load,
            )
        return _run_auto_pipeline_mission(
            grid_map=grid_map,
            blocked=blocked,
            trash_subset=trash_subset,
            robots_override=robots_ovr,
            initial_battery=init_bat,
            initial_load=init_load,
        )

    solver_fn = PATHFINDING_SOLVERS.get(algo_id, astar)
    return _simulate_single_robot_mission(
        grid_map=grid_map,
        robot=temp_rb,
        trash_subset=trash_subset,
        solver_fn=solver_fn,
        algo_key=algo_id,
        blocked=blocked,
        initial_battery=init_bat,
        initial_load=init_load,
    )


def run_full_mission(
    grid_map: GridMap,
    algo_name: str = "BFS",
    robot_id: Optional[str] = None,
    extra_blocked: Optional[Iterable[Iterable[int]]] = None,
) -> dict[str, Any]:
    """Mô phỏng toàn bộ nhiệm vụ thu gom rác theo thuật toán được chọn."""
    algo_id = _resolve_algorithm_id(algo_name)
    blocked = _parse_blocked(extra_blocked)

    robot: Optional[Robot] = (
        grid_map.get_robot_by_id(robot_id) if robot_id else (grid_map.robots[0] if grid_map.robots else None)
    )
    if robot is None:
        raise ValueError("Không tìm thấy robot phù hợp trong bản đồ.")

    if algo_id in PATHFINDING_SOLVERS:
        return _simulate_single_robot_mission(
            grid_map=grid_map,
            robot=robot,
            trash_subset=list(grid_map.trash_points),
            solver_fn=PATHFINDING_SOLVERS[algo_id],
            algo_key=algo_id,
            blocked=blocked,
        )

    if algo_id in ("HillClimbing", "SimulatedAnnealing"):
        route_prob = TrashRouteProblem(grid_map, robot, extra_blocked=blocked)
        opt = hill_climbing(route_prob) if algo_id == "HillClimbing" else simulated_annealing(route_prob)
        sim = _simulate_single_robot_mission(
            grid_map=grid_map,
            robot=robot,
            trash_subset=list(grid_map.trash_points),
            solver_fn=astar,
            algo_key=algo_id,
            blocked=blocked,
            fixed_order=opt["best_order"],
        )
        sim["optimization"] = opt
        sim["message"] = (
            f"{algo_id} tối ưu thứ tự thu gom: chi phí dự kiến {opt['initial_cost']} → {opt['best_cost']}."
        )
        return sim

    if algo_id == "BacktrackingCSP":
        return _run_csp_multi_robot_mission(grid_map, blocked)

    if algo_id == "OnlineReplan":
        return _run_online_mission(grid_map, robot, blocked)

    if algo_id == "AlphaBeta":
        return _run_adversarial_mission(grid_map, robot, blocked)

    if algo_id == "AutoPipeline":
        return _run_auto_pipeline_mission(grid_map, blocked)

    raise ValueError(f"Thuật toán chưa được hỗ trợ: {algo_id}")


def compare_algorithms(
    grid_map: GridMap,
    mode: str = "single",
    algos: Optional[Iterable[str]] = None,
    target_id: Optional[str] = None,
    start: Optional[Iterable[int]] = None,
    goal: Optional[Iterable[int]] = None,
    robot_id: Optional[str] = None,
    extra_blocked: Optional[Iterable[Iterable[int]]] = None,
) -> dict[str, Any]:
    """Chạy đối chiếu nhiều thuật toán trên cùng bản đồ và cùng kịch bản."""
    mode_key = str(mode or "single").strip().lower()
    if algos is None:
        algo_list = (
            ["BFS", "UCS", "Greedy", "AStar"]
            if mode_key == "single"
            else ["BFS", "UCS", "Greedy", "AStar", "HillClimbing", "SimulatedAnnealing"]
        )
    else:
        algo_list = list(algos)

    results: list[dict[str, Any]] = []
    for algo in algo_list:
        if mode_key == "mission":
            res = run_full_mission(
                grid_map=grid_map,
                algo_name=algo,
                robot_id=robot_id,
                extra_blocked=extra_blocked,
            )
            sm = res["summary"]
            results.append(
                {
                    "algorithm": res["algorithm"],
                    "found": res["completed"],
                    "steps": sm["total_steps"],
                    "total_cost": sm["total_cost"],
                    "battery_used": sm["total_battery_used"],
                    "nodes_expanded": sm["total_nodes_expanded"],
                    "time_ms": sm["total_time_ms"],
                    "dump_trips": sm["dump_trips"],
                    "charge_trips": sm["charge_trips"],
                    "trash_collected": sm["trash_collected"],
                    "trash_total": sm["trash_total"],
                }
            )
        else:
            res = run_single_target(
                grid_map=grid_map,
                algo_name=algo,
                start=start,
                goal=goal,
                target_id=target_id,
                extra_blocked=extra_blocked,
            )
            results.append(
                {
                    "algorithm": res["algorithm"],
                    "found": res["found"],
                    "steps": res["steps"],
                    "total_cost": res["total_cost"],
                    "battery_used": res["battery_used"],
                    "nodes_expanded": res["nodes_expanded"],
                    "time_ms": res["time_ms"],
                    "dump_trips": 0,
                    "charge_trips": 0,
                }
            )

    return {
        "mode": mode_key,
        "map_id": grid_map.map_id,
        "target_id": target_id,
        "results": results,
    }
