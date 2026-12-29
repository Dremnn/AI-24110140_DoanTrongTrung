"""
Nhóm 6 (Adversarial Search) — Minimax kết hợp cắt tỉa Alpha-Beta Pruning.
Vai trò trong T6: Mô phỏng tình huống robot tương tác với tác nhân gây cản trở
(xe cộ, người đi bộ có hành vi khó dự đoán) tại giao lộ / ngõ hẹp để chọn bước đi an toàn.
"""
from __future__ import annotations

import math
from collections import deque
import time
from typing import Any, Optional

from algorithms.informed.astar import astar
from core.grid_map import ACTION_DELTA, GridMap
from core.trash_problems import AvoidanceGame, TrashPathProblem

DELTA_TO_ACTION = {delta: name for name, delta in ACTION_DELTA.items()}


def alpha_beta_search(
    game: AvoidanceGame,
    state: Any,
    max_depth: int = 3,
    visit_counts: Optional[dict[tuple[int, int], int]] = None,
) -> dict[str, Any]:
    """
    Tìm kiếm đối kháng Minimax + Alpha-Beta Pruning:
    - MAX (Robot) tối đa hóa điểm an toàn & tiến gần mục tiêu.
    - MIN (Tác nhân cản trở gần nhất) tối thiểu hóa điểm của Robot.
    """
    nodes_evaluated = 0
    pruned_branches = 0

    def ordered_max_actions(st: Any) -> list[str]:
        acts = game.actions(st, "MAX")
        moves = [a for a in acts if a != "WAIT"]
        moves.sort(key=lambda a: game.evaluate(game.result(st, a, "MAX")), reverse=True)
        if "WAIT" in acts:
            moves.append("WAIT")
        return moves

    def max_value(st: Any, depth: int, alpha: float, beta: float) -> float:
        nonlocal nodes_evaluated, pruned_branches
        if game.is_terminal(st, depth):
            nodes_evaluated += 1
            return game.evaluate(st)
        v = -math.inf
        acts = ordered_max_actions(st)
        for idx, act in enumerate(acts):
            v = max(v, min_value(game.result(st, act, "MAX"), depth - 1, alpha, beta))
            if v >= beta:
                pruned_branches += len(acts) - idx - 1
                return v
            alpha = max(alpha, v)
        return v

    def min_value(st: Any, depth: int, alpha: float, beta: float) -> float:
        nonlocal nodes_evaluated, pruned_branches
        if game.is_terminal(st, depth):
            nodes_evaluated += 1
            return game.evaluate(st)
        v = math.inf
        acts = game.actions(st, "MIN")
        for idx, act in enumerate(acts):
            v = min(v, max_value(game.result(st, act, "MIN"), depth - 1, alpha, beta))
            if v <= alpha:
                pruned_branches += len(acts) - idx - 1
                return v
            beta = min(beta, v)
        return v

    best_action = "WAIT"
    best_val = -math.inf
    alpha = -math.inf
    beta = math.inf
    for act in ordered_max_actions(state):
        next_st = game.result(state, act, "MAX")
        val = min_value(next_st, max_depth - 1, alpha, beta)
        if visit_counts is not None:
            vc = visit_counts.get(next_st[0], 0)
            if act == "WAIT":
                val -= 6.0 * vc
            else:
                val -= 14.0 * vc
        if val > best_val:
            best_val = val
            best_action = act
        alpha = max(alpha, best_val)

    return {
        "action": best_action,
        "value": round(best_val, 3),
        "nodes_evaluated": nodes_evaluated,
        "pruned_branches": pruned_branches,
    }


def _bfs_detour(
    start: tuple[int, int],
    patrol: list[Any],
    from_idx: int,
    direction: int,
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
) -> Optional[tuple[list[tuple[int, int]], int]]:
    """Tìm đường vòng ngắn nhất qua BFS để xe/tác nhân né rào chắn quay lại tuyến tuần tra."""
    n = len(patrol)
    if n < 2:
        return None
    goals: dict[tuple[int, int], int] = {}
    max_lookahead = max(2, min(n // 2, 6))
    for offset in range(2, max_lookahead + 1):
        idx = (from_idx + offset * direction) % n
        pt = tuple(patrol[idx])
        if grid_map.is_walkable(pt[0], pt[1], extra_blocked=blocked) and pt not in goals:
            goals[pt] = idx
            if len(goals) >= 3:
                break
    if not goals:
        return None

    q: deque[tuple[int, int]] = deque([start])
    parent: dict[tuple[int, int], Optional[tuple[int, int]]] = {start: None}
    while q:
        r, c = q.popleft()
        cur = (r, c)
        if cur != start and cur in goals:
            path: list[tuple[int, int]] = []
            node: Optional[tuple[int, int]] = cur
            while node is not None:
                path.append(node)
                node = parent[node]
            path.reverse()
            if len(path) >= 2:
                return path, goals[cur]
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nxt = (r + dr, c + dc)
            if nxt not in parent and grid_map.is_walkable(nxt[0], nxt[1], extra_blocked=blocked):
                parent[nxt] = cur
                q.append(nxt)
    return None


def next_agent_patrol_step(
    ag: dict[str, Any],
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
    mutate: bool = True,
) -> Optional[tuple[tuple[int, int], int, bool]]:
    """
    Tính ô kế tiếp cho tác nhân động; tự động tìm đường vòng hoặc quay đầu nếu gặp rào chắn.
    Trả về (cand_pos, next_idx, used_detour) hoặc None nếu bị cô lập hoàn toàn.
    """
    patrol = ag.get("patrol") or []
    n = len(patrol)
    if n <= 1:
        return None

    detour: list[tuple[int, int]] = ag.get("detour") or []
    if detour:
        if all(grid_map.is_walkable(p[0], p[1], extra_blocked=blocked) for p in detour):
            cand = tuple(detour[0])
            target_idx = int(ag.get("detour_target_idx", ag["idx"]))
            return cand, target_idx, True
        if mutate:
            ag["detour"] = []

    direction = int(ag.get("dir", 1))
    nxt_idx = (ag["idx"] + direction) % n
    cand = tuple(patrol[nxt_idx])
    if grid_map.is_walkable(cand[0], cand[1], extra_blocked=blocked):
        return cand, nxt_idx, False

    cur_pos = tuple(ag["pos"])
    det = _bfs_detour(cur_pos, patrol, ag["idx"], direction, grid_map, blocked)
    if det is not None:
        path, target_idx = det
        if mutate:
            ag["detour"] = path[1:]
            ag["detour_target_idx"] = target_idx
        return path[1], target_idx, True

    rev_dir = -direction
    rev_idx = (ag["idx"] + rev_dir) % n
    rev_cand = tuple(patrol[rev_idx])
    if grid_map.is_walkable(rev_cand[0], rev_cand[1], extra_blocked=blocked):
        if mutate:
            ag["dir"] = rev_dir
        return rev_cand, rev_idx, False
    return None


def commit_agent_patrol_step(
    ag: dict[str, Any],
    cand: tuple[int, int],
    next_idx: int,
    used_detour: bool,
) -> None:
    if used_detour:
        detour: list[tuple[int, int]] = ag.get("detour") or []
        if detour:
            detour.pop(0)
        if not detour:
            ag["idx"] = next_idx
            ag["detour"] = []
    else:
        ag["idx"] = next_idx
    ag["pos"] = cand


def _advance_agents(
    agents: list[dict[str, Any]],
    tick: int,
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
) -> None:
    vehicle_map = {tuple(a["pos"]): a for a in agents if a["kind"] == "vehicle"}
    ped_positions = {tuple(a["pos"]) for a in agents if a["kind"] == "pedestrian"}
    claimed_vehicles: set[tuple[int, int]] = set()
    for ag in agents:
        patrol = ag.get("patrol") or []
        if len(patrol) <= 1:
            continue
        if ag["kind"] == "pedestrian" and tick % 2 != 0:
            continue
        step = next_agent_patrol_step(ag, grid_map, blocked)
        if step is None:
            continue
        cand, next_idx, used_detour = step
        if ag["kind"] == "vehicle":
            if cand in ped_positions or cand in claimed_vehicles:
                continue
            other = vehicle_map.get(cand)
            if other is not None and other is not ag:
                o_step = next_agent_patrol_step(other, grid_map, blocked, mutate=False)
                o_cand = o_step[0] if o_step is not None else tuple(other["pos"])
                if o_cand != tuple(ag["pos"]):
                    continue
            claimed_vehicles.add(cand)
        elif ag["kind"] == "pedestrian":
            ped_positions.discard(tuple(ag["pos"]))
            ped_positions.add(cand)
        commit_agent_patrol_step(ag, cand, next_idx, used_detour)


def run_adversarial_episode(
    grid_map: GridMap,
    start: tuple[int, int],
    goal: tuple[int, int],
    agents: Optional[list[dict[str, Any]]] = None,
    extra_blocked: Optional[set[tuple[int, int]]] = None,
    max_depth: int = 3,
    threat_radius: int = 3,
    max_steps: int = 240,
) -> dict[str, Any]:
    """
    Mô phỏng Robot di chuyển tới mục tiêu trong môi trường có người đi bộ / xe cộ:
    - Khi áp sát tác nhân động (<= threat_radius), kích hoạt Alpha-Beta Pruning chọn bước né.
    - Khi đường thoáng, đi theo lộ trình A*.
    """
    t0 = time.perf_counter()
    cur = tuple(start)
    goal_pos = tuple(goal)
    blocked = set(extra_blocked or ())

    sim_agents: list[dict[str, Any]] = []
    if agents is not None:
        for ag in agents:
            sim_agents.append(
                {
                    "id": str(ag["id"]),
                    "kind": str(ag.get("kind", "pedestrian")),
                    "pos": tuple(ag["pos"]),
                    "patrol": [tuple(p) for p in ag.get("patrol", [ag["pos"]])],
                    "idx": int(ag.get("idx", 0)),
                }
            )
    else:
        for ag in grid_map.dynamic_agents:
            sim_agents.append(
                {
                    "id": ag.id,
                    "kind": ag.kind,
                    "pos": ag.pos,
                    "patrol": list(ag.patrol) if ag.patrol else [ag.pos],
                    "idx": 0,
                }
            )

    initial_agents = [
        {"id": a["id"], "kind": a["kind"], "pos": [a["pos"][0], a["pos"][1]]}
        for a in sim_agents
    ]

    if cur == goal_pos:
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "algorithm": "AlphaBeta",
            "found": True,
            "path": [list(cur)],
            "actions": [],
            "agent_frames": [[[a["id"], a["kind"], list(a["pos"])] for a in sim_agents]],
            "initial_agents": initial_agents,
            "final_agents": sim_agents,
            "alpha_beta_calls": 0,
            "pruned_branches": 0,
            "collisions": 0,
            "expanded": [[list(cur), 0]],
            "steps": 0,
            "total_cost": 0.0,
            "battery_used": 0.0,
            "nodes_expanded": 0,
            "time_ms": round(elapsed_ms, 4),
        }

    game = AvoidanceGame(grid_map, goal_pos, extra_blocked=blocked)
    path: list[tuple[int, int]] = [cur]
    actions: list[str] = []
    agent_frames: list[list[Any]] = [
        [[a["id"], a["kind"], [a["pos"][0], a["pos"][1]]] for a in sim_agents]
    ]
    expanded_trace: list[list[Any]] = [[list(cur), 0]]

    alpha_beta_calls = 0
    pruned_branches = 0
    collisions = 0
    nodes_expanded = 0
    found = False
    cached_astar_path: list[tuple[int, int]] = []
    visit_counts: dict[tuple[int, int], int] = {cur: 1}

    for tick in range(1, max_steps + 1):
        if cur == goal_pos:
            found = True
            break

        min_dist = min(
            (abs(cur[0] - a["pos"][0]) + abs(cur[1] - a["pos"][1]) for a in sim_agents),
            default=99,
        )

        if min_dist <= threat_radius and sim_agents:
            if visit_counts.get(cur, 0) >= 4:
                # Nếu kẹt lặp tại ngõ hẹp do tác nhân chắn lối, tìm đường vòng qua khu nhà né vị trí tác nhân
                detour_blocked = blocked | {a["pos"] for a in sim_agents if a["pos"] != goal_pos}
                detour = astar(TrashPathProblem(grid_map, cur, goal_state=goal_pos, extra_blocked=detour_blocked))
                if detour.found and len(detour.path) >= 2:
                    cached_astar_path = list(detour.path)
                    next_pos = cached_astar_path[1]
                    cached_astar_path = cached_astar_path[1:]
                    delta = (next_pos[0] - cur[0], next_pos[1] - cur[1])
                    act = DELTA_TO_ACTION.get(delta, "WAIT")
                else:
                    act = "WAIT"
                    next_pos = cur
            else:
                agents_tuple = tuple(a["pos"] for a in sim_agents)
                ab = alpha_beta_search(
                    game,
                    (cur, agents_tuple),
                    max_depth=max_depth,
                    visit_counts=visit_counts,
                )
                act = ab["action"]
                alpha_beta_calls += 1
                pruned_branches += ab["pruned_branches"]
                nodes_expanded += ab["nodes_evaluated"]
                cached_astar_path = []
                if act == "WAIT":
                    next_pos = cur
                else:
                    dr, dc = ACTION_DELTA[act]
                    next_pos = (cur[0] + dr, cur[1] + dc)
        else:
            if len(cached_astar_path) < 2 or cached_astar_path[0] != cur:
                res = astar(TrashPathProblem(grid_map, cur, goal_state=goal_pos, extra_blocked=blocked))
                nodes_expanded += res.nodes_expanded
                if not res.found or len(res.path) < 2:
                    break
                cached_astar_path = list(res.path)
            next_pos = cached_astar_path[1]
            cached_astar_path = cached_astar_path[1:]
            delta = (next_pos[0] - cur[0], next_pos[1] - cur[1])
            act = DELTA_TO_ACTION.get(delta, "WAIT")

        old_agent_positions = {a["pos"] for a in sim_agents}
        _advance_agents(sim_agents, tick, grid_map, blocked)
        new_agent_positions = {a["pos"] for a in sim_agents}

        # Nếu nước đi dự kiến va chạm trực tiếp với bước tuần tra tiếp theo của tác nhân -> chủ động nhường hoặc tránh sang ô trống
        if next_pos in new_agent_positions or (next_pos in old_agent_positions and cur in new_agent_positions):
            if cur not in new_agent_positions and cur not in old_agent_positions:
                next_pos = cur
                act = "WAIT"
            else:
                evaded = False
                evade_candidates: list[tuple[int, int, str, tuple[int, int]]] = []
                for d_name, dr, dc in (
                    ("UP", -1, 0),
                    ("RIGHT", 0, 1),
                    ("DOWN", 1, 0),
                    ("LEFT", 0, -1),
                ):
                    cand = (cur[0] + dr, cur[1] + dc)
                    if (
                        grid_map.is_walkable(cand[0], cand[1], extra_blocked=blocked)
                        and cand not in new_agent_positions
                        and not (cand in old_agent_positions and cur in new_agent_positions)
                    ):
                        evade_candidates.append(
                            (visit_counts.get(cand, 0), game._goal_dist.get(cand, 999), d_name, cand)
                        )
                if evade_candidates:
                    evade_candidates.sort(key=lambda item: (item[0], item[1]))
                    _, _, d_name, cand = evade_candidates[0]
                    next_pos = cand
                    act = d_name
                    evaded = True
                if not evaded:
                    collisions += 1

        cur = next_pos
        visit_counts[cur] = visit_counts.get(cur, 0) + 1
        path.append(cur)
        actions.append(act)
        expanded_trace.append([list(cur), tick])
        agent_frames.append([[a["id"], a["kind"], [a["pos"][0], a["pos"][1]]] for a in sim_agents])

        if cur == goal_pos:
            found = True
            break

    total_cost = 0.0
    battery_used = 0.0
    if found:
        for i in range(1, len(path)):
            if path[i] != path[i - 1]:
                total_cost += grid_map.move_cost(path[i][0], path[i][1])
                battery_used += grid_map.battery_cost(path[i][0], path[i][1])
            else:
                total_cost += 0.5
                battery_used += 0.2

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "algorithm": "AlphaBeta",
        "found": found,
        "path": [list(p) for p in path] if found else [],
        "actions": actions if found else [],
        "agent_frames": agent_frames,
        "initial_agents": initial_agents,
        "final_agents": sim_agents,
        "alpha_beta_calls": alpha_beta_calls,
        "pruned_branches": pruned_branches,
        "collisions": collisions,
        "expanded": expanded_trace,
        "steps": max(0, len(path) - 1) if found else 0,
        "total_cost": round(total_cost, 3),
        "battery_used": round(battery_used, 3),
        "nodes_expanded": nodes_expanded,
        "time_ms": round(elapsed_ms, 4),
    }
