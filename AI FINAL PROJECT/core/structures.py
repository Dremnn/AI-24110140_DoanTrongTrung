"""
Cấu trúc dữ liệu tìm kiếm chuẩn AIMA:
- Node (state, parent, action, path_cost, depth)
- Queue, Stack, PriorityQueue (tối ưu O(1) lookup với set/dict phụ)
- SearchResult (path, actions, expanded, total_cost, battery_used, nodes_expanded, time_ms)
- Các hàm tiện ích: child_node, solution_path, solution_actions
"""
from __future__ import annotations

import heapq
import itertools
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Iterable, Optional


class Node:
    """Nút trên cây tìm kiếm không gian trạng thái (chuẩn AIMA)."""

    def __init__(
        self,
        state: Any,
        parent: Optional["Node"] = None,
        action: Optional[str] = None,
        path_cost: float = 0.0,
        depth: int = 0,
    ) -> None:
        self.state = state
        self.parent = parent
        self.action = action
        self.path_cost = float(path_cost)
        self.depth = int(depth)

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Node) and self.state == other.state

    def __hash__(self) -> int:
        return hash(self.state)

    def __lt__(self, other: "Node") -> bool:
        return self.path_cost < other.path_cost

    def __repr__(self) -> str:
        return f"Node(state={self.state!r}, cost={self.path_cost}, depth={self.depth})"


class Queue:
    """Hàng đợi FIFO cho BFS với tra cứu O(1)."""

    def __init__(self) -> None:
        self._queue: deque[Node] = deque()
        self._states: set[Any] = set()

    def enqueue(self, node: Node) -> None:
        self._queue.append(node)
        self._states.add(node.state)

    def dequeue(self) -> Optional[Node]:
        if self.is_empty():
            return None
        node = self._queue.popleft()
        self._states.discard(node.state)
        return node

    def is_empty(self) -> bool:
        return len(self._queue) == 0

    def __len__(self) -> int:
        return len(self._queue)

    def __contains__(self, item: object) -> bool:
        state = item.state if isinstance(item, Node) else item
        return state in self._states


class Stack:
    """Ngăn xếp LIFO cho DFS với tra cứu O(1)."""

    def __init__(self) -> None:
        self._stack: list[Node] = []
        self._states: set[Any] = set()

    def push(self, node: Node) -> None:
        self._stack.append(node)
        self._states.add(node.state)

    def pop(self) -> Optional[Node]:
        if self.is_empty():
            return None
        node = self._stack.pop()
        self._states.discard(node.state)
        return node

    def is_empty(self) -> bool:
        return len(self._stack) == 0

    def __len__(self) -> int:
        return len(self._stack)

    def __contains__(self, item: object) -> bool:
        state = item.state if isinstance(item, Node) else item
        return state in self._states


class PriorityQueue:
    """Hàng đợi ưu tiên (min-heap) hỗ trợ lazy deletion cho UCS / Greedy / A*."""

    def __init__(self) -> None:
        self._heap: list[tuple[float, int, Node]] = []
        self._counter = itertools.count()
        self._best_cost: dict[Any, float] = {}

    def push(self, priority: float, node: Node) -> None:
        prio = float(priority)
        prev = self._best_cost.get(node.state)
        if prev is not None and prio >= prev:
            return
        self._best_cost[node.state] = prio
        heapq.heappush(self._heap, (prio, next(self._counter), node))

    def pop(self) -> Optional[Node]:
        while self._heap:
            prio, _, node = heapq.heappop(self._heap)
            best = self._best_cost.get(node.state)
            if best is not None and prio == best:
                del self._best_cost[node.state]
                return node
        return None

    def is_empty(self) -> bool:
        return len(self._best_cost) == 0

    def get_cost(self, state: Any) -> Optional[float]:
        return self._best_cost.get(state)

    def __len__(self) -> int:
        return len(self._best_cost)

    def __contains__(self, item: object) -> bool:
        state = item.state if isinstance(item, Node) else item
        return state in self._best_cost


def child_node(problem: Any, parent: Node, action: str) -> Node:
    """Sinh nút con từ nút cha và hành động theo luật của problem."""
    new_state = problem.result(parent.state, action)
    cost = problem.step_cost(parent.state, action, new_state)
    return Node(
        state=new_state,
        parent=parent,
        action=action,
        path_cost=parent.path_cost + cost,
        depth=parent.depth + 1,
    )


def solution_path(node: Optional[Node]) -> list[Any]:
    """Truy vết chuỗi trạng thái từ nút gốc đến node."""
    path: list[Any] = []
    cur = node
    while cur is not None:
        path.append(cur.state)
        cur = cur.parent
    path.reverse()
    return path


def solution_actions(node: Optional[Node]) -> list[str]:
    """Truy vết chuỗi hành động từ nút gốc đến node."""
    actions: list[str] = []
    cur = node
    while cur is not None and cur.parent is not None:
        if cur.action is not None:
            actions.append(cur.action)
        cur = cur.parent
    actions.reverse()
    return actions


@dataclass
class SearchResult:
    """Kết quả chuẩn hóa trả về từ các thuật toán tìm đường."""

    algorithm: str
    found: bool
    path: list[tuple[int, int]] = field(default_factory=list)
    actions: list[str] = field(default_factory=list)
    expanded: list[list[Any]] = field(default_factory=list)
    total_cost: float = 0.0
    battery_used: float = 0.0
    nodes_expanded: int = 0
    time_ms: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "algorithm": self.algorithm,
            "found": self.found,
            "path": [list(p) for p in self.path],
            "actions": list(self.actions),
            "expanded": [[list(item[0]), item[1]] for item in self.expanded],
            "steps": max(0, len(self.path) - 1),
            "total_cost": round(float(self.total_cost), 3),
            "battery_used": round(float(self.battery_used), 3),
            "nodes_expanded": int(self.nodes_expanded),
            "time_ms": round(float(self.time_ms), 4),
        }
