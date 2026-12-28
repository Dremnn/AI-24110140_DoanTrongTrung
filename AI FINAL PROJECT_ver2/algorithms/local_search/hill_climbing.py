"""
Nhóm 3 (Local Search) — Thuật toán Hill Climbing (Steepest-Descent 2-opt).
Vai trò trong T6: Tối ưu thứ tự ghé thăm các điểm thu gom rác nhằm giảm tổng
quãng đường, thời gian và năng lượng tiêu thụ.
"""
from __future__ import annotations

import time
from typing import Any

from core.trash_problems import TrashRouteProblem


def hill_climbing(problem: TrashRouteProblem, max_iterations: int = 200) -> dict[str, Any]:
    """
    Leo đồi tìm kiếm cực tiểu chi phí (Steepest-Descent Hill Climbing):
    - Duyệt toàn bộ lân cận 2-opt / swap ở mỗi bước và chọn lân cận tốt nhất.
    - Dừng khi không còn lân cận nào cải thiện được chi phí (cực trị địa phương).
    """
    t0 = time.perf_counter()
    current = problem.initial_state()
    current_cost = problem.cost(current)
    initial_cost = current_cost
    history: list[float] = [round(current_cost, 3)]

    iterations = 0
    for _ in range(max_iterations):
        neighbors = problem.neighbors(current)
        if not neighbors:
            break
        best_nbr = current
        best_nbr_cost = current_cost
        for nbr in neighbors:
            c = problem.cost(nbr)
            if c < best_nbr_cost:
                best_nbr = nbr
                best_nbr_cost = c

        if best_nbr_cost >= current_cost - 1e-6:
            break

        current = best_nbr
        current_cost = best_nbr_cost
        iterations += 1
        history.append(round(current_cost, 3))

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "algorithm": "HillClimbing",
        "best_order": list(current),
        "initial_cost": round(initial_cost, 3),
        "best_cost": round(current_cost, 3),
        "improvement": round(initial_cost - current_cost, 3),
        "iterations": iterations,
        "history": history,
        "time_ms": round(elapsed_ms, 4),
    }
