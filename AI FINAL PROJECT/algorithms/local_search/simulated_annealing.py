"""
Nhóm 3 (Local Search) — Thuật toán Simulated Annealing (Tôi luyện mô phỏng).
Vai trò trong T6: Tối ưu thứ tự thu gom toàn cục bằng cách chấp nhận xác suất bước xấu
khi nhiệt độ còn cao, giúp thoát cực trị địa phương so với Hill Climbing.
"""
from __future__ import annotations

import math
import random
import time
from typing import Any

from core.trash_problems import TrashRouteProblem


def simulated_annealing(
    problem: TrashRouteProblem,
    initial_temp: float = 40.0,
    cooling_rate: float = 0.994,
    min_temp: float = 0.15,
    max_iterations: int = 1200,
    seed: int = 42,
) -> dict[str, Any]:
    """
    Tôi luyện mô phỏng (Simulated Annealing):
    - Sinh ngẫu nhiên lân cận 2-opt/swap, chấp nhận bước xấu với xác suất exp(-delta / T).
    - Lưu lại nghiệm tốt nhất toàn cục (best_order) và tinh chỉnh cục bộ cuối kỳ.
    """
    t0 = time.perf_counter()
    rng = random.Random(seed)
    current = problem.initial_state()
    current_cost = problem.cost(current)
    initial_cost = current_cost

    best = current
    best_cost = current_cost
    history: list[float] = [round(best_cost, 3)]

    temp = float(initial_temp)
    iterations = 0

    while temp > min_temp and iterations < max_iterations:
        iterations += 1
        nbr = problem.random_neighbor(current, rng)
        nbr_cost = problem.cost(nbr)
        delta = nbr_cost - current_cost

        if delta < 0 or rng.random() < math.exp(-delta / max(temp, 1e-9)):
            current = nbr
            current_cost = nbr_cost
            if current_cost < best_cost:
                best = current
                best_cost = current_cost

        history.append(round(best_cost, 3))
        temp *= cooling_rate

    # Tinh chỉnh 2-opt cuối cùng từ nghiệm tốt nhất tìm được
    for _ in range(30):
        neighbors = problem.neighbors(best)
        if not neighbors:
            break
        improved = False
        for nbr in neighbors:
            c = problem.cost(nbr)
            if c < best_cost - 1e-6:
                best = nbr
                best_cost = c
                improved = True
        if not improved:
            break
        history.append(round(best_cost, 3))

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "algorithm": "SimulatedAnnealing",
        "best_order": list(best),
        "initial_cost": round(initial_cost, 3),
        "best_cost": round(best_cost, 3),
        "improvement": round(initial_cost - best_cost, 3),
        "iterations": iterations,
        "history": history,
        "time_ms": round(elapsed_ms, 4),
    }
