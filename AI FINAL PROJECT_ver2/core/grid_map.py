"""
Mô hình bản đồ lưới khu dân cư (GridMap):
- 0: Đường nhựa chính (move_cost=1, battery_cost=1)
- 1: Hẻm dân cư / vỉa hè (move_cost=2, battery_cost=1.5)
- 2: Khu vực hạn chế / đường xấu (move_cost=5, battery_cost=3)
- 3: Nhà dân / công viên / tường (không đi qua được)
- 4: Điểm tập kết rác / Depot (move_cost=1, battery_cost=1)
- 5: Trạm sạc pin / Charger (move_cost=1, battery_cost=0)
- 6: Ngoài bản đồ / Sông / Đồi (không đi qua được, không dựng ô đường/nhà)
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable, Optional

from core.entities import DynamicAgent, Robot, TrashPoint

MAIN_ROAD = 0
ALLEY = 1
RESTRICTED = 2
BUILDING = 3
DEPOT = 4
CHARGER = 5
OUTSIDE = 6

DIRECTIONS: tuple[tuple[str, int, int], ...] = (
    ("UP", -1, 0),
    ("RIGHT", 0, 1),
    ("DOWN", 1, 0),
    ("LEFT", 0, -1),
)

ACTION_DELTA: dict[str, tuple[int, int]] = {
    name: (dr, dc) for name, dr, dc in DIRECTIONS
}

DEFAULT_TILE_SPEC: dict[int, dict[str, Any]] = {
    MAIN_ROAD: {"name": "main_road", "label": "Đường chính", "walkable": True, "move_cost": 1.0, "battery_cost": 1.0},
    ALLEY: {"name": "alley", "label": "Hẻm dân cư", "walkable": True, "move_cost": 2.0, "battery_cost": 1.5},
    RESTRICTED: {"name": "restricted", "label": "Khu vực hạn chế", "walkable": True, "move_cost": 5.0, "battery_cost": 3.0},
    BUILDING: {"name": "building", "label": "Nhà dân / Công viên", "walkable": False, "move_cost": None, "battery_cost": None},
    DEPOT: {"name": "depot", "label": "Điểm tập kết rác", "walkable": True, "move_cost": 1.0, "battery_cost": 1.0},
    CHARGER: {"name": "charger", "label": "Trạm sạc pin", "walkable": True, "move_cost": 1.0, "battery_cost": 0.0},
    OUTSIDE: {"name": "outside", "label": "Ngoài bản đồ", "walkable": False, "move_cost": None, "battery_cost": None},
}


class GridMap:
    """Lưới bản đồ khu dân cư 2D kèm thông số trọng số và thực thể T6."""

    def __init__(
        self,
        map_id: str,
        name: str,
        description: str,
        grid: list[list[int]],
        depots: list[tuple[int, int]],
        chargers: list[tuple[int, int]],
        robots: list[Robot],
        trash_points: list[TrashPoint],
        dynamic_agents: Optional[list[DynamicAgent]] = None,
        hidden_obstacles: Optional[list[tuple[int, int]]] = None,
        structures: Optional[list[dict[str, Any]]] = None,
    ) -> None:
        self.map_id = map_id
        self.name = name
        self.description = description
        self.grid = grid
        self.rows = len(grid)
        self.cols = len(grid[0]) if self.rows > 0 else 0
        self.depots = depots
        self.chargers = chargers
        self.robots = robots
        self.trash_points = trash_points
        self.dynamic_agents = dynamic_agents or []
        self.hidden_obstacles = hidden_obstacles or []
        self.structures = structures or []

    @classmethod
    def from_json(cls, file_path: str | Path) -> "GridMap":
        path = Path(file_path)
        data = json.loads(path.read_text(encoding="utf-8"))
        return cls.from_dict(data, default_id=path.stem)

    @classmethod
    def from_dict(cls, data: dict[str, Any], default_id: str = "custom") -> "GridMap":
        grid = [[int(cell) for cell in row] for row in data["grid"]]
        depots = [(int(p[0]), int(p[1])) for p in data.get("depots", [])]
        chargers = [(int(p[0]), int(p[1])) for p in data.get("chargers", [])]
        robots = [Robot.from_dict(r) for r in data.get("robots", [])]
        trash_points = [TrashPoint.from_dict(t) for t in data.get("trash_points", [])]
        dynamic_agents = [DynamicAgent.from_dict(a) for a in data.get("dynamic_agents", [])]
        hidden_obstacles = [(int(p[0]), int(p[1])) for p in data.get("hidden_obstacles", [])]
        structures = list(data.get("structures", []))

        return cls(
            map_id=str(data.get("id", default_id)),
            name=str(data.get("name", default_id)),
            description=str(data.get("description", "")),
            grid=grid,
            depots=depots,
            chargers=chargers,
            robots=robots,
            trash_points=trash_points,
            dynamic_agents=dynamic_agents,
            hidden_obstacles=hidden_obstacles,
            structures=structures,
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.map_id,
            "name": self.name,
            "description": self.description,
            "rows": self.rows,
            "cols": self.cols,
            "grid": self.grid,
            "tile_spec": {str(k): v for k, v in DEFAULT_TILE_SPEC.items()},
            "depots": [[r, c] for r, c in self.depots],
            "chargers": [[r, c] for r, c in self.chargers],
            "robots": [r.to_dict() for r in self.robots],
            "trash_points": [t.to_dict() for t in self.trash_points],
            "dynamic_agents": [a.to_dict() for a in self.dynamic_agents],
            "hidden_obstacles": [[r, c] for r, c in self.hidden_obstacles],
            "structures": self.structures,
        }

    def in_bounds(self, r: int, c: int) -> bool:
        return 0 <= r < self.rows and 0 <= c < self.cols

    def cell_type(self, r: int, c: int) -> int:
        return self.grid[r][c]

    def is_walkable(
        self,
        r: int,
        c: int,
        extra_blocked: Optional[set[tuple[int, int]]] = None,
    ) -> bool:
        if not self.in_bounds(r, c):
            return False
        if extra_blocked and (r, c) in extra_blocked:
            return False
        spec = DEFAULT_TILE_SPEC.get(self.grid[r][c])
        return bool(spec and spec["walkable"])

    def move_cost(self, r: int, c: int) -> float:
        spec = DEFAULT_TILE_SPEC.get(self.grid[r][c])
        if not spec or spec["move_cost"] is None:
            return float("inf")
        return float(spec["move_cost"])

    def battery_cost(self, r: int, c: int) -> float:
        spec = DEFAULT_TILE_SPEC.get(self.grid[r][c])
        if not spec or spec["battery_cost"] is None:
            return float("inf")
        return float(spec["battery_cost"])

    def path_battery_cost(self, path: Iterable[tuple[int, int]]) -> float:
        coords = list(path)
        if len(coords) <= 1:
            return 0.0
        return sum(self.battery_cost(r, c) for r, c in coords[1:])

    def get_trash_by_id(self, trash_id: str) -> Optional[TrashPoint]:
        for tp in self.trash_points:
            if tp.id == trash_id:
                return tp
        return None

    def get_robot_by_id(self, robot_id: str) -> Optional[Robot]:
        for rb in self.robots:
            if rb.id == robot_id:
                return rb
        return None


def list_maps(maps_dir: str | Path) -> list[dict[str, Any]]:
    """Liệt kê thông tin tóm tắt tất cả bản đồ JSON trong thư mục maps/."""
    directory = Path(maps_dir)
    if not directory.exists():
        return []

    items: list[dict[str, Any]] = []
    for path in sorted(directory.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        grid = data.get("grid", [])
        rows = len(grid)
        cols = len(grid[0]) if rows > 0 else 0
        items.append(
            {
                "id": str(data.get("id", path.stem)),
                "name": str(data.get("name", path.stem)),
                "description": str(data.get("description", "")),
                "rows": rows,
                "cols": cols,
                "trash_count": len(data.get("trash_points", [])),
                "robot_count": len(data.get("robots", [])),
                "dynamic_agent_count": len(data.get("dynamic_agents", [])),
            }
        )
    return items
