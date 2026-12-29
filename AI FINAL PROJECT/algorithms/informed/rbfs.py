"""
Nhóm 2 (Informed Search) — Thuật toán RBFS (Recursive Best-First Search).
Vai trò trong T6: Tìm kiếm đệ quy theo f(n) = g(n) + h(n) với giới hạn f_limit,
giữ bộ nhớ tuyến tính theo độ sâu trong khi vẫn tìm được đường đi tối ưu.
"""
from __future__ import annotations

import math
import time
from typing import Any, Optional

from core.problem import SearchProblem
from core.structures import (
    Node,
    SearchResult,
    child_node,
    solution_actions,
    solution_path,
)


def rbfs(
    problem: SearchProblem,
    trace: bool = False,
    max_expansions: int = 50_000,
) -> SearchResult:
    """
    Tìm kiếm tốt nhất đệ quy (RBFS) chuẩn AIMA:
    - Lưu f_value cho mỗi nút con: max(child.path_cost + h(child), node_f).
    - Dùng f_limit = min(f_limit, alternative) để quay lui khi nhánh hiện tại vượt ngưỡng.
    - Tránh chu trình trên đường đi hiện tại (ancestors) để chạy an toàn trên đồ thị lưới 2D.
    """
    t0 = time.perf_counter()
    start_node = Node(problem.initial_state, path_cost=0.0, depth=0)
    start_f = problem.heuristic(start_node.state)
    expanded: list[list[Any]] = []
    ancestors: set[Any] = {start_node.state}

    if trace:
        print(f"[RBFS] Start={problem.initial_state}")

    def _rbfs_recursive(
        node: Node,
        node_f: float,
        f_limit: float,
    ) -> tuple[Optional[Node], float]:
        if problem.is_goal(node.state):
            return node, node_f

        if len(expanded) >= max_expansions:
            return None, math.inf

        expanded.append([list(node.state), round(node_f, 2)])

        successors: list[list[Any]] = []
        for action in problem.actions(node.state):
            child = child_node(problem, node, action)
            if child.state in ancestors:
                continue
            child_f = max(child.path_cost + problem.heuristic(child.state), node_f)
            successors.append([child_f, child])

        if not successors:
            return None, math.inf

        while True:
            successors.sort(key=lambda item: item[0])
            best_item = successors[0]
            best_f, best_node = best_item[0], best_item[1]

            if best_f > f_limit:
                return None, best_f

            alternative = successors[1][0] if len(successors) > 1 else math.inf
            ancestors.add(best_node.state)
            result_node, updated_f = _rbfs_recursive(
                best_node,
                best_f,
                min(f_limit, alternative),
            )
            ancestors.discard(best_node.state)
            best_item[0] = updated_f

            if result_node is not None:
                return result_node, updated_f
            if len(expanded) >= max_expansions:
                return None, math.inf

    goal_node, _ = _rbfs_recursive(start_node, start_f, math.inf)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    if goal_node is not None:
        path = solution_path(goal_node)
        actions = solution_actions(goal_node)
        battery_used = (
            problem.compute_battery_used(path)
            if hasattr(problem, "compute_battery_used")
            else float(len(actions))
        )
        if trace:
            print(f"[RBFS] GOAL={goal_node.state}, steps={len(actions)}, cost={goal_node.path_cost}")
        return SearchResult(
            algorithm="RBFS",
            found=True,
            path=path,
            actions=actions,
            expanded=expanded,
            total_cost=goal_node.path_cost,
            battery_used=battery_used,
            nodes_expanded=len(expanded),
            time_ms=elapsed_ms,
        )

    return SearchResult(
        algorithm="RBFS",
        found=False,
        path=[],
        actions=[],
        expanded=expanded,
        total_cost=0.0,
        battery_used=0.0,
        nodes_expanded=len(expanded),
        time_ms=elapsed_ms,
    )
