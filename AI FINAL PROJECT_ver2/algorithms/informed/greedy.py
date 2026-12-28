"""
Nhóm 2 (Informed Search) — Thuật toán Greedy Best-First Search.
Vai trò trong T6: Tìm đường nhanh về phía vị trí có rác dựa trên hàm heuristic h(n),
phục vụ so sánh tốc độ mở rộng nút với A* và UCS.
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


def greedy_bfs(problem: SearchProblem, trace: bool = False) -> SearchResult:
    """
    Tìm kiếm tham lam theo thông tin heuristic h(n):
    - Dùng PriorityQueue sắp theo h(n) (ước lượng khoảng cách tới đích).
    - Mở rộng ít nút và rất nhanh nhưng không đảm bảo tổng chi phí tối ưu.
    """
    t0 = time.perf_counter()
    start_node = Node(problem.initial_state, path_cost=0.0, depth=0)
    frontier = PriorityQueue()
    frontier.push(problem.heuristic(start_node.state), start_node)
    explored: set[Any] = set()
    expanded: list[list[Any]] = []

    if trace:
        print(f"[Greedy] Start={problem.initial_state}")

    while not frontier.is_empty():
        node = frontier.pop()
        if node is None or node.state in explored:
            continue

        explored.add(node.state)
        h_val = problem.heuristic(node.state)
        expanded.append([list(node.state), round(h_val, 2)])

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
                print(f"[Greedy] GOAL={node.state}, steps={len(actions)}, cost={node.path_cost}")
            return SearchResult(
                algorithm="Greedy",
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
            if child.state not in explored and child not in frontier:
                frontier.push(problem.heuristic(child.state), child)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return SearchResult(
        algorithm="Greedy",
        found=False,
        path=[],
        actions=[],
        expanded=expanded,
        total_cost=0.0,
        battery_used=0.0,
        nodes_expanded=len(expanded),
        time_ms=elapsed_ms,
    )
