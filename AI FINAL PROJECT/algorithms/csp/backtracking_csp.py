"""
Nhóm 4 (Constraint Satisfaction) — Backtracking + MRV + Forward Checking.
Vai trò trong T6: Phân công nhiệm vụ thu gom cho nhiều robot thỏa mãn đồng thời
các ràng buộc về dung tích chứa rác, mức pin, phạm vi hoạt động và cân bằng tải.
"""
from __future__ import annotations

import time
from typing import Any, Optional

from core.trash_problems import MultiRobotCSP


def backtracking_csp(csp: MultiRobotCSP) -> dict[str, Any]:
    """
    Giải bài toán phân công đa robot bằng Backtracking kết hợp:
    - MRV (Minimum Remaining Values): chọn điểm rác có ít robot khả dụng nhất trước.
    - Forward Checking: cắt tỉa sớm miền giá trị của các biến chưa gán để phát hiện ngõ cụt.
    """
    t0 = time.perf_counter()
    domains: dict[str, list[str]] = {var: list(csp.domains.get(var, [])) for var in csp.variables}
    nodes_visited = 0
    backtracks = 0

    if any(len(dom) == 0 for dom in domains.values()):
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "algorithm": "BacktrackingCSP",
            "solved": False,
            "assignment": {},
            "robot_tasks": {rb.id: [] for rb in csp.robots},
            "backtracks": 0,
            "nodes_visited": 0,
            "time_ms": round(elapsed_ms, 4),
        }

    def select_mrv_var(assignment: dict[str, str], cur_domains: dict[str, list[str]]) -> str:
        unassigned = [v for v in csp.variables if v not in assignment]
        return min(unassigned, key=lambda v: (len(cur_domains[v]), csp.variable_priority(v)))

    def forward_check(
        assignment: dict[str, str],
        cur_domains: dict[str, list[str]],
    ) -> Optional[dict[str, list[str]]]:
        next_domains: dict[str, list[str]] = {}
        for var in csp.variables:
            if var in assignment:
                next_domains[var] = [assignment[var]]
                continue
            valid = [val for val in cur_domains[var] if csp.is_consistent(var, val, assignment)]
            if not valid:
                return None
            next_domains[var] = valid
        return next_domains

    def backtrack(
        assignment: dict[str, str],
        cur_domains: dict[str, list[str]],
    ) -> Optional[dict[str, str]]:
        nonlocal nodes_visited, backtracks
        if len(assignment) == len(csp.variables):
            return dict(assignment)

        var = select_mrv_var(assignment, cur_domains)
        for val in cur_domains[var]:
            nodes_visited += 1
            if not csp.is_consistent(var, val, assignment):
                continue
            assignment[var] = val
            pruned = forward_check(assignment, cur_domains)
            if pruned is not None:
                res = backtrack(assignment, pruned)
                if res is not None:
                    return res
            del assignment[var]
            backtracks += 1
        return None

    solution = backtrack({}, domains)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    robot_tasks: dict[str, list[str]] = {rb.id: [] for rb in csp.robots}
    if solution is not None:
        for var in csp.variables:
            rid = solution[var]
            robot_tasks.setdefault(rid, []).append(var)

    return {
        "algorithm": "BacktrackingCSP",
        "solved": solution is not None,
        "assignment": solution or {},
        "robot_tasks": robot_tasks,
        "backtracks": backtracks,
        "nodes_visited": nodes_visited,
        "time_ms": round(elapsed_ms, 4),
    }
