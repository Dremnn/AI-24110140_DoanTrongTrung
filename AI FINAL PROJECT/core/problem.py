"""
Các lớp nền (base classes) chuẩn AIMA cho 6 nhóm thuật toán:
- SearchProblem: bài toán tìm đường (Uninformed, Informed, Complex Env)
- OptimizationProblem: bài toán tối ưu thứ tự (Local Search)
- CSPProblem: bài toán thỏa mãn ràng buộc (Constraint Satisfaction)
- GameProblem: bài toán đối kháng hai tác nhân (Adversarial Search)
"""
from __future__ import annotations

from typing import Any, Iterable, Optional


class SearchProblem:
    """Lớp trừu tượng chuẩn AIMA cho các bài toán tìm kiếm không gian trạng thái."""

    def __init__(self, initial_state: Any, goal_state: Any = None) -> None:
        self.initial_state = initial_state
        self.goal_state = goal_state

    def actions(self, state: Any) -> Iterable[str]:
        raise NotImplementedError

    def result(self, state: Any, action: str) -> Any:
        raise NotImplementedError

    def is_goal(self, state: Any) -> bool:
        return state == self.goal_state

    def step_cost(self, state: Any, action: str, next_state: Any = None) -> float:
        return 1.0

    def heuristic(self, state: Any) -> float:
        return 0.0


class OptimizationProblem:
    """Lớp nền cho nhóm Local Search (Hill Climbing, Simulated Annealing)."""

    def initial_state(self) -> Any:
        raise NotImplementedError

    def neighbors(self, state: Any) -> Iterable[Any]:
        raise NotImplementedError

    def cost(self, state: Any) -> float:
        raise NotImplementedError


class CSPProblem:
    """Lớp nền cho nhóm Constraint Satisfaction (Backtracking + MRV + Forward Checking)."""

    def __init__(self, variables: list[Any], domains: dict[Any, list[Any]]) -> None:
        self.variables = variables
        self.domains = domains

    def is_consistent(self, var: Any, value: Any, assignment: dict[Any, Any]) -> bool:
        raise NotImplementedError


class GameProblem:
    """Lớp nền cho nhóm Adversarial Search (Minimax + Alpha-Beta Pruning)."""

    def actions(self, state: Any, player: str) -> Iterable[str]:
        raise NotImplementedError

    def result(self, state: Any, action: str, player: str) -> Any:
        raise NotImplementedError

    def is_terminal(self, state: Any, depth: int) -> bool:
        raise NotImplementedError

    def evaluate(self, state: Any) -> float:
        raise NotImplementedError
