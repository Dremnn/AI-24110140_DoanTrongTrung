"""
Nhóm 2 (Informed Search) — Thuật toán A* Search (A-Star).
Vai trò trong T6: Tìm đường đi tối ưu theo f(n) = g(n) + h(n), cân bằng giữa
chi phí thực tế và khoảng cách ước lượng đến điểm rác / điểm tập kết.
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


def astar(problem: SearchProblem, trace: bool = False) -> SearchResult:
    """
    Tìm kiếm A* chuẩn AIMA:
    - Dùng PriorityQueue ưu tiên theo f(n) = g(n) + h(n).
    - Với heuristic Manhattan admissible (chi phí bước tối thiểu = 1),
      A* đảm bảo tìm được đường đi chi phí tối ưu và duyệt ít nút hơn UCS.
    """
    t0 = time.perf_counter()
    start_node = Node(problem.initial_state, path_cost=0.0, depth=0)
    frontier = PriorityQueue()
    best_g: dict[Any, float] = {start_node.state: 0.0}
    frontier.push(problem.heuristic(start_node.state), start_node)
    explored: set[Any] = set()
    expanded: list[list[Any]] = []

    if trace:
        print(f"[A*] Start={problem.initial_state}")

    while not frontier.is_empty():
        node = frontier.pop()
        if node is None or node.state in explored:
            continue

        explored.add(node.state)
        f_val = node.path_cost + problem.heuristic(node.state)
        expanded.append([list(node.state), round(f_val, 2)])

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
                print(f"[A*] GOAL={node.state}, steps={len(actions)}, cost={node.path_cost}")
            return SearchResult(
                algorithm="AStar",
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
            if child.state not in explored and child.path_cost < best_g.get(child.state, float("inf")):
                best_g[child.state] = child.path_cost
                frontier.push(child.path_cost + problem.heuristic(child.state), child)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return SearchResult(
        algorithm="AStar",
        found=False,
        path=[],
        actions=[],
        expanded=expanded,
        total_cost=0.0,
        battery_used=0.0,
        nodes_expanded=len(expanded),
        time_ms=elapsed_ms,
    )
