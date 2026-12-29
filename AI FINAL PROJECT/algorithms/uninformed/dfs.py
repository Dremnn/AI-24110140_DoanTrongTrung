"""
Nhóm 1 (Uninformed Search) — Thuật toán DFS (Depth-First Search).
Vai trò trong T6: Tìm kiếm theo chiều sâu bằng ngăn xếp (Stack LIFO),
khám phá sâu từng nhánh đường trước khi quay lui.
"""
from __future__ import annotations

import time
from typing import Any

from core.problem import SearchProblem
from core.structures import (
    Node,
    SearchResult,
    Stack,
    child_node,
    solution_actions,
    solution_path,
)


def dfs(problem: SearchProblem, trace: bool = False) -> SearchResult:
    """
    Tìm kiếm theo chiều sâu (DFS) chuẩn AIMA:
    - Dùng Stack (LIFO) và tập explored để tránh lặp trạng thái.
    - Không đảm bảo đường đi ngắn nhất hay chi phí tối ưu nhưng tiết kiệm bộ nhớ hơn BFS.
    """
    t0 = time.perf_counter()
    start_node = Node(problem.initial_state, path_cost=0.0, depth=0)
    frontier = Stack()
    frontier.push(start_node)
    explored: set[Any] = set()
    expanded: list[list[Any]] = []

    if trace:
        print(f"[DFS] Start={problem.initial_state}")

    while not frontier.is_empty():
        node = frontier.pop()
        if node is None or node.state in explored:
            continue

        explored.add(node.state)
        expanded.append([list(node.state), node.depth])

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
                print(f"[DFS] GOAL={node.state}, steps={len(actions)}, cost={node.path_cost}")
            return SearchResult(
                algorithm="DFS",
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
                frontier.push(child)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return SearchResult(
        algorithm="DFS",
        found=False,
        path=[],
        actions=[],
        expanded=expanded,
        total_cost=0.0,
        battery_used=0.0,
        nodes_expanded=len(expanded),
        time_ms=elapsed_ms,
    )
