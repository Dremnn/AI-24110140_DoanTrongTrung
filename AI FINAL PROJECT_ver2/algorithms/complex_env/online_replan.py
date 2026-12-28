"""
Nhóm 5 (Complex Environment Search) — Online Replanning (Sensor-based A* & Fog of War).
Vai trò trong T6: Robot chỉ quan sát được môi trường trong bán kính cảm biến (sensor_radius),
tự động cập nhật bản đồ niềm tin và tái lập lộ trình khi phát hiện vật cản ẩn hoặc đường bị chặn.
"""
from __future__ import annotations

import time
from typing import Any, Iterable, Optional

from algorithms.informed.astar import astar
from core.grid_map import ACTION_DELTA, OUTSIDE, GridMap
from core.trash_problems import TrashPathProblem

DELTA_TO_ACTION = {delta: name for name, delta in ACTION_DELTA.items()}


def sense_area(
    grid_map: GridMap,
    pos: tuple[int, int],
    sensor_radius: int,
    discovered: set[tuple[int, int]],
    hidden_obstacles: set[tuple[int, int]],
    known_blocked: set[tuple[int, int]],
    revealed_obstacles: Optional[list[list[int]]] = None,
) -> tuple[list[list[int]], list[list[int]]]:
    """Quét vùng cảm biến quanh `pos`, cập nhật `discovered` và `known_blocked`."""
    pr, pc = pos
    new_cells: list[list[int]] = []
    new_obs: list[list[int]] = []
    for rr in range(max(0, pr - sensor_radius), min(grid_map.rows, pr + sensor_radius + 1)):
        for cc in range(max(0, pc - sensor_radius), min(grid_map.cols, pc + sensor_radius + 1)):
            if grid_map.cell_type(rr, cc) == OUTSIDE:
                continue
            cell = (rr, cc)
            if cell not in discovered:
                discovered.add(cell)
                new_cells.append([rr, cc])
            if cell in hidden_obstacles and cell not in known_blocked:
                known_blocked.add(cell)
                new_obs.append([rr, cc])
                if revealed_obstacles is not None:
                    revealed_obstacles.append([rr, cc])
    return new_cells, new_obs


def online_replan(
    grid_map: GridMap,
    start: tuple[int, int],
    goal_states: Iterable[tuple[int, int]],
    sensor_radius: int = 3,
    hidden_obstacles: Optional[Iterable[tuple[int, int]]] = None,
    extra_blocked: Optional[set[tuple[int, int]]] = None,
    max_steps: int = 400,
    initial_discovered: Optional[set[tuple[int, int]]] = None,
    initial_known_blocked: Optional[set[tuple[int, int]]] = None,
) -> dict[str, Any]:
    """
    Tìm đường trực tuyến trong môi trường chưa biết hoàn toàn:
    - Robot giữ bản đồ niềm tin `known_blocked` (chỉ biết vật cản ẩn khi đi vào tầm cảm biến).
    - Mỗi khi đường dự kiến bị chắn bởi vật cản mới phát hiện, gọi A* tái lập lộ trình ngay.
    """
    t0 = time.perf_counter()
    cur = tuple(start)
    goals = {tuple(g) for g in goal_states}

    hidden_set = {tuple(p) for p in (hidden_obstacles or [])} - {cur} - goals
    known_blocked: set[tuple[int, int]] = set(extra_blocked or ()) | set(initial_known_blocked or ())
    discovered: set[tuple[int, int]] = set(initial_discovered or ())

    newly_discovered_obstacles: list[list[int]] = []
    fog_frames: list[dict[str, Any]] = []
    total_nodes_expanded = 0
    replan_count = 0

    def sense(pos: tuple[int, int]) -> tuple[list[list[int]], list[list[int]]]:
        return sense_area(
            grid_map=grid_map,
            pos=pos,
            sensor_radius=sensor_radius,
            discovered=discovered,
            hidden_obstacles=hidden_set,
            known_blocked=known_blocked,
            revealed_obstacles=newly_discovered_obstacles,
        )

    init_cells, init_obs = sense(cur)
    fog_frames.append(
        {
            "step": 0,
            "pos": [cur[0], cur[1]],
            "revealed": init_cells,
            "obstacles": init_obs,
            "replanned": False,
        }
    )

    if cur in goals:
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "algorithm": "OnlineReplan",
            "found": True,
            "path": [list(cur)],
            "actions": [],
            "replan_count": 0,
            "newly_discovered_obstacles": newly_discovered_obstacles,
            "fog_frames": fog_frames,
            "discovered_cells": [list(c) for c in sorted(discovered)],
            "known_blocked": [list(b) for b in sorted(known_blocked)],
            "expanded": [[list(cur), 0]],
            "steps": 0,
            "total_cost": 0.0,
            "battery_used": 0.0,
            "nodes_expanded": 0,
            "time_ms": round(elapsed_ms, 4),
        }

    def plan_from(pos: tuple[int, int]) -> list[tuple[int, int]]:
        nonlocal total_nodes_expanded
        prob = TrashPathProblem(grid_map, pos, goal_states=goals, extra_blocked=known_blocked)
        res = astar(prob)
        total_nodes_expanded += res.nodes_expanded
        return res.path if res.found else []

    planned = plan_from(cur)
    actual_path: list[tuple[int, int]] = [cur]
    actions: list[str] = []
    expanded_trace: list[list[Any]] = [[list(cur), 0]]
    found = False

    for step_idx in range(1, max_steps + 1):
        if cur in goals:
            found = True
            break

        if len(planned) < 2 or any(p in known_blocked for p in planned[1:]):
            planned = plan_from(cur)
            replan_count += 1
            if len(planned) < 2:
                break

        nxt = planned[1]
        delta = (nxt[0] - cur[0], nxt[1] - cur[1])
        act = DELTA_TO_ACTION.get(delta, "UP")
        cur = nxt
        planned = planned[1:]
        actual_path.append(cur)
        actions.append(act)
        expanded_trace.append([list(cur), step_idx])

        new_cells, new_obs = sense(cur)
        replanned_here = False
        if cur in goals:
            found = True
            fog_frames.append(
                {
                    "step": step_idx,
                    "pos": [cur[0], cur[1]],
                    "revealed": new_cells,
                    "obstacles": new_obs,
                    "replanned": False,
                }
            )
            break

        if any(p in known_blocked for p in planned[1:]):
            planned = plan_from(cur)
            replan_count += 1
            replanned_here = True

        fog_frames.append(
            {
                "step": step_idx,
                "pos": [cur[0], cur[1]],
                "revealed": new_cells,
                "obstacles": new_obs,
                "replanned": replanned_here,
            }
        )

        if not planned:
            break

    if cur in goals:
        found = True

    total_cost = sum(grid_map.move_cost(r, c) for r, c in actual_path[1:]) if found else 0.0
    battery_used = grid_map.path_battery_cost(actual_path) if found else 0.0
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    return {
        "algorithm": "OnlineReplan",
        "found": found,
        "path": [list(p) for p in actual_path] if found else [],
        "actions": actions if found else [],
        "replan_count": replan_count,
        "newly_discovered_obstacles": newly_discovered_obstacles,
        "fog_frames": fog_frames,
        "discovered_cells": [list(c) for c in sorted(discovered)],
        "known_blocked": [list(b) for b in sorted(known_blocked)],
        "expanded": expanded_trace,
        "steps": max(0, len(actual_path) - 1) if found else 0,
        "total_cost": round(total_cost, 3),
        "battery_used": round(battery_used, 3),
        "nodes_expanded": total_nodes_expanded,
        "time_ms": round(elapsed_ms, 4),
    }
