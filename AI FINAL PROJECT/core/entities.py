"""
Các thực thể trong mô phỏng T6:
- Robot: vị trí xuất phát, dung lượng thùng chứa rác, mức pin, tầm nhìn cảm biến
- TrashPoint: tọa độ, khối lượng rác, mức độ ưu tiên
- DynamicAgent: người đi bộ, phương tiện giao thông hoặc tác nhân cản trở
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class TrashPoint:
    """Điểm cần thu gom rác trên bản đồ khu dân cư."""

    id: str
    pos: tuple[int, int]
    weight: float
    priority: int = 1
    label: str = ""

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "TrashPoint":
        return cls(
            id=str(data["id"]),
            pos=(int(data["pos"][0]), int(data["pos"][1])),
            weight=float(data.get("weight", 10.0)),
            priority=int(data.get("priority", 1)),
            label=str(data.get("label", data["id"])),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "pos": [self.pos[0], self.pos[1]],
            "weight": self.weight,
            "priority": self.priority,
            "label": self.label,
        }


@dataclass
class Robot:
    """Robot tự động thu gom rác."""

    id: str
    name: str
    start: tuple[int, int]
    max_capacity: float = 50.0
    max_battery: float = 100.0
    sensor_radius: int = 3
    color: str = "#38bdf8"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Robot":
        return cls(
            id=str(data["id"]),
            name=str(data.get("name", data["id"])),
            start=(int(data["start"][0]), int(data["start"][1])),
            max_capacity=float(data.get("max_capacity", 50.0)),
            max_battery=float(data.get("max_battery", 100.0)),
            sensor_radius=int(data.get("sensor_radius", 3)),
            color=str(data.get("color", "#38bdf8")),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "start": [self.start[0], self.start[1]],
            "max_capacity": self.max_capacity,
            "max_battery": self.max_battery,
            "sensor_radius": self.sensor_radius,
            "color": self.color,
        }


@dataclass
class DynamicAgent:
    """Tác nhân di chuyển cản trở trong khu dân cư (người đi bộ / xe cộ)."""

    id: str
    kind: str  # "pedestrian" | "vehicle"
    pos: tuple[int, int]
    patrol: list[tuple[int, int]] = field(default_factory=list)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "DynamicAgent":
        return cls(
            id=str(data["id"]),
            kind=str(data.get("kind", "pedestrian")),
            pos=(int(data["pos"][0]), int(data["pos"][1])),
            patrol=[(int(p[0]), int(p[1])) for p in data.get("patrol", [])],
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "pos": [self.pos[0], self.pos[1]],
            "patrol": [[p[0], p[1]] for p in self.patrol],
        }
