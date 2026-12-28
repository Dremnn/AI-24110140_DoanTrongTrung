"""
Nhóm 6 (Adversarial Search) — Minimax kết hợp cắt tỉa Alpha-Beta Pruning.
Vai trò trong T6: Mô phỏng tình huống robot tương tác với tác nhân gây cản trở
(xe cộ, người đi bộ có hành vi khó dự đoán) tại giao lộ / ngõ hẹp để chọn bước đi an toàn.
"""
from __future__ import annotations

import math
import time
from typing import Any, Iterable, Optional

from algorithms.informed.astar import astar
from core.grid_map import ACTION_DELTA, DIRECTIONS, GridMap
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


def _manhattan(a: tuple[int, int], b: tuple[int, int]) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def advance_agents(
    agents: list[dict[str, Any]],
    tick: int,
    grid_map: GridMap,
    blocked: set[tuple[int, int]],
    trash_positions: Optional[Iterable[tuple[int, int]]] = None,
) -> None:
    """
    Cập nhật vị trí cho các tác nhân động (xe ô tô & người đi bộ) theo cơ chế dùng chung:
    - Không đi xuyên qua rác chưa thu gom (trash_positions) hoặc vật cản.
    - Kiểm tra va chạm với mọi tác nhân động khác (xe-xe, xe-người, người-người),
      tránh chồng ô và tránh đổi chỗ đối đầu; nếu bị chắn sẽ né sang ô trống hợp lệ hoặc WAIT.
    """
    static_blocked = set(blocked)
    if trash_positions:
        static_blocked.update(tuple(p) for p in trash_positions)

    occupied: set[tuple[int, int]] = {tuple(ag["pos"]) for ag in agents}

    for ag in agents:
        patrol = ag.get("patrol") or []
        if len(patrol) <= 1:
            continue
        if ag["kind"] == "pedestrian" and tick % 2 != 0:
            continue

        cur_pos = tuple(ag["pos"])
        occupied.discard(cur_pos)

        nxt_idx = (int(ag["idx"]) + 1) % len(patrol)
        cand = tuple(patrol[nxt_idx])

        def is_free(cell: tuple[int, int]) -> bool:
            return (
                grid_map.is_walkable(cell[0], cell[1], extra_blocked=static_blocked)
                and cell not in occupied
            )

        if _manhattan(cur_pos, cand) <= 1 and is_free(cand):
            ag["prev_pos"] = cur_pos
            ag["idx"] = nxt_idx
            ag["pos"] = cand
            occupied.add(cand)
            continue

        after_idx = (nxt_idx + 1) % len(patrol)
        after_cand = tuple(patrol[after_idx])
        cand_is_static_blocked = not grid_map.is_walkable(
            cand[0], cand[1], extra_blocked=static_blocked
        )
        prev_pos = ag.get("prev_pos")

        free_neighbors = [
            (cur_pos[0] + dr, cur_pos[1] + dc)
            for _, dr, dc in DIRECTIONS
            if is_free((cur_pos[0] + dr, cur_pos[1] + dc))
        ]

        chosen: Optional[tuple[int, int]] = None
        new_idx = int(ag["idx"])

        if cand_is_static_blocked and after_cand in free_neighbors:
            chosen = after_cand
            new_idx = after_idx
        elif _manhattan(cur_pos, cand) > 1 and not cand_is_static_blocked:
            # Đang quay lại lộ trình patrol sau khi né
            closer = [adj for adj in free_neighbors if _manhattan(adj, cand) < _manhattan(cur_pos, cand)]
            if closer:
                chosen = min(closer, key=lambda adj: (_manhattan(adj, cand), adj == prev_pos))
        else:
            # Né sang ô trống lân cận nếu không làm đi lùi/dao động trên ngõ hẹp; ngược lại WAIT
            target = after_cand
            cur_d = _manhattan(cur_pos, target)
            bypass = [
                adj
                for adj in free_neighbors
                if adj != prev_pos and _manhattan(adj, target) <= cur_d
            ]
            if bypass:
                chosen = min(bypass, key=lambda adj: _manhattan(adj, target))

        if chosen is not None:
            ag["prev_pos"] = cur_pos
            ag["pos"] = chosen
            ag["idx"] = new_idx
            occupied.add(chosen)
        else:
            occupied.add(cur_pos)


_advance_agents = advance_agents


def run_adversarial_episode(
    grid_map: GridMap,
    start: tuple[int, int],
    goal: tuple[int, int],
    agents: Optional[list[dict[str, Any]]] = None,
    extra_blocked: Optional[set[tuple[int, int]]] = None,
    trash_positions: Optional[Iterable[tuple[int, int]]] = None,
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
    if trash_positions is None:
        active_trash = {tp.pos for tp in grid_map.trash_points}
    else:
        active_trash = {tuple(p) for p in trash_positions}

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

    game = AvoidanceGame(grid_map, goal_pos, extra_blocked=blocked, trash_positions=active_trash)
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
        advance_agents(sim_agents, tick, grid_map, blocked, trash_positions=active_trash)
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
