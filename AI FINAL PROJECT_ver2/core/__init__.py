"""Gói core: cấu trúc tìm kiếm chuẩn AIMA và mô hình hóa môi trường bài toán T6."""

from core.entities import DynamicAgent, Robot, TrashPoint
from core.grid_map import (
    ALLEY,
    BUILDING,
    CHARGER,
    DEFAULT_TILE_SPEC,
    DEPOT,
    DIRECTIONS,
    MAIN_ROAD,
    OUTSIDE,
    RESTRICTED,
    GridMap,
    list_maps,
)
from core.problem import CSPProblem, GameProblem, OptimizationProblem, SearchProblem
from core.structures import (
    Node,
    PriorityQueue,
    Queue,
    SearchResult,
    Stack,
    child_node,
    solution_actions,
    solution_path,
)
from core.trash_problems import (
    AvoidanceGame,
    MultiRobotCSP,
    TrashPathProblem,
    TrashRouteProblem,
)

__all__ = [
    "ALLEY",
    "AvoidanceGame",
    "BUILDING",
    "CHARGER",
    "CSPProblem",
    "DEFAULT_TILE_SPEC",
    "DEPOT",
    "DIRECTIONS",
    "DynamicAgent",
    "GameProblem",
    "GridMap",
    "MAIN_ROAD",
    "MultiRobotCSP",
    "Node",
    "OptimizationProblem",
    "OUTSIDE",
    "PriorityQueue",
    "Queue",
    "RESTRICTED",
    "Robot",
    "SearchProblem",
    "SearchResult",
    "Stack",
    "TrashPathProblem",
    "TrashPoint",
    "TrashRouteProblem",
    "child_node",
    "list_maps",
    "solution_actions",
    "solution_path",
]
