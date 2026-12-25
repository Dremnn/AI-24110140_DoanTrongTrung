"""
Nhóm 1 (Uninformed Search) — Thuật toán UCS (Uniform-Cost Search).
Vai trò trong T6: Tìm đường đi có tổng chi phí di chuyển và tiêu thụ pin thấp nhất
trên bản đồ có trọng số (khu vực hạn chế, đường xấu) mà không dùng heuristic.
"""
from __future__ import annotations

import time
from typing import Any

from core.problem import SearchProblem
from core.structures import (
    Node,
    PriorityQueue,
    SearchResult,
    child_node,
    solution_actions,
    solution_path,
)


def ucs(problem: SearchProblem, trace: bool = False) -> SearchResult:
    """
    Tìm kiếm chi phí đồng nhất (UCS) chuẩn AIMA:
    - Dùng PriorityQueue ưu tiên nút có path_cost g(n) nhỏ nhất.
    - Luôn tìm ra đường đi có TỔNG CHI PHÍ THẤP NHẤT (biết né vùng hạn chế).
    """
    t0 = time.perf_counter()
    start_node = Node(problem.initial_state, path_cost=0.0, depth=0)
    frontier = PriorityQueue()
    frontier.push(0.0, start_node)
    explored: set[Any] = set()
    expanded: list[list[Any]] = []

    if trace:
        print(f"[UCS] Start={problem.initial_state}")

    while not frontier.is_empty():
        node = frontier.pop()
        if node is None or node.state in explored:
            continue

        explored.add(node.state)
        expanded.append([list(node.state), round(node.path_cost, 2)])

        if problem.is_goal(node.state):
            path = solution_path(node)
            actions = solution_actions(node)
            battery_used = (
                problem.compute_battery_used(path)
                if hasattr(problem, "compute_battery_used")
                else float(len(actions))
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            if trace:
                print(f"[UCS] GOAL={node.state}, steps={len(actions)}, cost={node.path_cost}")
            return SearchResult(
                algorithm="UCS",
                found=True,
                path=path,
                actions=actions,
                expanded=expanded,
                total_cost=node.path_cost,
                battery_used=battery_used,
                nodes_expanded=len(expanded),
                time_ms=elapsed_ms,
            )

        for action in problem.actions(node.state):
            child = child_node(problem, node, action)
            if child.state not in explored:
                prev_cost = frontier.get_cost(child.state)
                if prev_cost is None or child.path_cost < prev_cost:
                    frontier.push(child.path_cost, child)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return SearchResult(
        algorithm="UCS",
        found=False,
        path=[],
        actions=[],
        expanded=expanded,
        total_cost=0.0,
        battery_used=0.0,
        nodes_expanded=len(expanded),
        time_ms=elapsed_ms,
    )
