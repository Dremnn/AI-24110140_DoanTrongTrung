"""
Hiện thực các lớp Problem cụ thể cho bài toán T6 dựa trên GridMap và entities:
- TrashPathProblem(SearchProblem): tìm đường có trọng số trên lưới khu dân cư
- TrashRouteProblem(OptimizationProblem): tối ưu thứ tự thu gom + chèn Depot/Trạm sạc
- MultiRobotCSP(CSPProblem): phân công điểm rác cho nhiều robot theo ràng buộc
- AvoidanceGame(GameProblem): trò chơi hai tác nhân né vật cản động (Alpha-Beta)
"""
from __future__ import annotations

import heapq
import math
import random
from collections import deque
from typing import Any, Iterable, Optional

from core.entities import Robot, TrashPoint
from core.grid_map import ACTION_DELTA, DIRECTIONS, GridMap
from core.problem import CSPProblem, GameProblem, OptimizationProblem, SearchProblem


class TrashPathProblem(SearchProblem):
    """Bài toán tìm đường từ vị trí robot đến một hoặc tập vị trí đích trên GridMap."""

    def __init__(
        self,
        grid_map: GridMap,
        initial_state: tuple[int, int],
        goal_state: Optional[tuple[int, int]] = None,
        goal_states: Optional[Iterable[tuple[int, int]]] = None,
        extra_blocked: Optional[set[tuple[int, int]]] = None,
    ) -> None:
        if goal_states is not None:
            goals = {tuple(g) for g in goal_states}
        elif goal_state is not None:
            goals = {tuple(goal_state)}
        else:
            raise ValueError("Phải cung cấp goal_state hoặc goal_states.")

        super().__init__(initial_state=tuple(initial_state), goal_state=goal_state)
        self.grid_map = grid_map
        self.goal_states: set[tuple[int, int]] = goals
        self.extra_blocked: set[tuple[int, int]] = set(extra_blocked) if extra_blocked else set()

    def actions(self, state: tuple[int, int]) -> list[str]:
        r, c = state
        valid: list[str] = []
        for name, dr, dc in DIRECTIONS:
            nr, nc = r + dr, c + dc
            if self.grid_map.is_walkable(nr, nc, extra_blocked=self.extra_blocked):
                valid.append(name)
        return valid

    def result(self, state: tuple[int, int], action: str) -> tuple[int, int]:
        dr, dc = ACTION_DELTA[action]
        return (state[0] + dr, state[1] + dc)

    def is_goal(self, state: tuple[int, int]) -> bool:
        return state in self.goal_states

    def step_cost(
        self,
        state: tuple[int, int],
        action: str,
        next_state: Optional[tuple[int, int]] = None,
    ) -> float:
        nr, nc = next_state if next_state is not None else self.result(state, action)
        return self.grid_map.move_cost(nr, nc)

    def heuristic(self, state: tuple[int, int]) -> float:
        r, c = state
        if not self.goal_states:
            return 0.0
        return float(min(abs(r - gr) + abs(c - gc) for gr, gc in self.goal_states))

    def compute_battery_used(self, path: Iterable[tuple[int, int]]) -> float:
        return self.grid_map.path_battery_cost(path)


class TrashRouteProblem(OptimizationProblem):
    """
    Bài toán tối ưu thứ tự ghé thăm các điểm thu gom rác (Nhóm 3: Local Search).
    Tự động tính ma trận chi phí ngắn nhất và chèn chuyến về Depot / Trạm sạc khi đánh giá.
    """

    def __init__(
        self,
        grid_map: GridMap,
        robot: Robot,
        trash_points: Optional[list[TrashPoint]] = None,
        extra_blocked: Optional[set[tuple[int, int]]] = None,
    ) -> None:
        self.grid_map = grid_map
        self.robot = robot
        self.extra_blocked: set[tuple[int, int]] = set(extra_blocked) if extra_blocked else set()
        candidates = list(trash_points) if trash_points is not None else list(grid_map.trash_points)

        self._dist_table: dict[tuple[int, int], dict[tuple[int, int], tuple[float, float]]] = {}
        key_points: list[tuple[int, int]] = [robot.start, *grid_map.depots, *grid_map.chargers]
        key_points.extend(tp.pos for tp in candidates)
        for pt in set(key_points):
            if grid_map.is_walkable(pt[0], pt[1], extra_blocked=self.extra_blocked):
                self._dist_table[pt] = self._dijkstra_from(pt)

        start_map = self._dist_table.get(robot.start, {})
        self.trash_points: list[TrashPoint] = [tp for tp in candidates if tp.pos in start_map]
        self.trash_by_id: dict[str, TrashPoint] = {tp.id: tp for tp in self.trash_points}

    def _dijkstra_from(self, src: tuple[int, int]) -> dict[tuple[int, int], tuple[float, float]]:
        best: dict[tuple[int, int], tuple[float, float]] = {src: (0.0, 0.0)}
        heap: list[tuple[float, float, tuple[int, int]]] = [(0.0, 0.0, src)]
        while heap:
            cost, bat, cur = heapq.heappop(heap)
            if cost > best[cur][0]:
                continue
            r, c = cur
            for _, dr, dc in DIRECTIONS:
                nr, nc = r + dr, c + dc
                if not self.grid_map.is_walkable(nr, nc, extra_blocked=self.extra_blocked):
                    continue
                nxt = (nr, nc)
                ncost = cost + self.grid_map.move_cost(nr, nc)
                nbat = bat + self.grid_map.battery_cost(nr, nc)
                if nxt not in best or ncost < best[nxt][0]:
                    best[nxt] = (ncost, nbat)
                    heapq.heappush(heap, (ncost, nbat, nxt))
        return best

    def pair_metrics(self, src: tuple[int, int], dst: tuple[int, int]) -> tuple[float, float]:
        return self._dist_table.get(src, {}).get(dst, (float("inf"), float("inf")))

    def nearest_target(
        self,
        src: tuple[int, int],
        targets: list[tuple[int, int]],
    ) -> tuple[Optional[tuple[int, int]], float, float]:
        best_pt: Optional[tuple[int, int]] = None
        best_cost = float("inf")
        best_bat = float("inf")
        for t in targets:
            c, b = self.pair_metrics(src, t)
            if c < best_cost:
                best_cost = c
                best_bat = b
                best_pt = t
        return best_pt, best_cost, best_bat

    def initial_state(self) -> tuple[str, ...]:
        return tuple(tp.id for tp in self.trash_points)

    def neighbors(self, state: tuple[str, ...]) -> list[tuple[str, ...]]:
        n = len(state)
        if n < 2:
            return []
        seen: set[tuple[str, ...]] = set()
        result: list[tuple[str, ...]] = []
        # 2-opt segment reversals
        for i in range(n - 1):
            for j in range(i + 1, n):
                cand = state[:i] + tuple(reversed(state[i : j + 1])) + state[j + 1 :]
                if cand != state and cand not in seen:
                    seen.add(cand)
                    result.append(cand)
        # Single pair swaps
        for i in range(n - 1):
            for j in range(i + 1, n):
                lst = list(state)
                lst[i], lst[j] = lst[j], lst[i]
                cand = tuple(lst)
                if cand != state and cand not in seen:
                    seen.add(cand)
                    result.append(cand)
        return result

    def random_neighbor(self, state: tuple[str, ...], rng: random.Random) -> tuple[str, ...]:
        n = len(state)
        if n < 2:
            return state
        i, j = sorted(rng.sample(range(n), 2))
        if rng.random() < 0.7:
            return state[:i] + tuple(reversed(state[i : j + 1])) + state[j + 1 :]
        lst = list(state)
        lst[i], lst[j] = lst[j], lst[i]
        return tuple(lst)

    def cost(self, state: tuple[str, ...]) -> float:
        cur = self.robot.start
        load = 0.0
        battery = float(self.robot.max_battery)
        total_cost = 0.0
        safety_margin = 4.0

        def move_to_charger() -> bool:
            nonlocal cur, battery, total_cost
            if not self.grid_map.chargers or cur in self.grid_map.chargers:
                return False
            chg_pt, c_cost, c_bat = self.nearest_target(cur, self.grid_map.chargers)
            if chg_pt is None or battery < c_bat:
                return False
            total_cost += c_cost
            cur = chg_pt
            battery = float(self.robot.max_battery)
            return True

        def move_to_depot() -> bool:
            nonlocal cur, load, battery, total_cost
            if not self.grid_map.depots:
                return False
            dep_pt, d_cost, d_bat = self.nearest_target(cur, self.grid_map.depots)
            if dep_pt is None:
                return False
            _, after_c, after_b = self.nearest_target(dep_pt, self.grid_map.chargers)
            needed = d_bat + (after_b if math.isfinite(after_b) else 0.0) + safety_margin
            if battery < min(self.robot.max_battery, needed):
                if move_to_charger():
                    dep_pt, d_cost, d_bat = self.nearest_target(cur, self.grid_map.depots)
            if dep_pt is None or not math.isfinite(d_cost):
                return False
            total_cost += d_cost
            battery = max(0.0, battery - d_bat)
            cur = dep_pt
            load = 0.0
            return True

        for tid in state:
            tp = self.trash_by_id[tid]
            if load + tp.weight > self.robot.max_capacity:
                if not move_to_depot():
                    return 1e9

            leg_cost, leg_bat = self.pair_metrics(cur, tp.pos)
            if not math.isfinite(leg_cost):
                return 1e9

            _, _, after_b = self.nearest_target(tp.pos, self.grid_map.chargers)
            needed = leg_bat + (after_b if math.isfinite(after_b) else 0.0) + safety_margin
            if needed > self.robot.max_battery:
                needed = min(self.robot.max_battery, leg_bat + 2.0)

            if battery < needed and cur not in self.grid_map.chargers:
                if move_to_charger():
                    leg_cost, leg_bat = self.pair_metrics(cur, tp.pos)

            if battery < leg_bat:
                return 1e9

            total_cost += leg_cost
            battery -= leg_bat
            cur = tp.pos
            load += tp.weight

        if self.grid_map.depots and (load > 0 or cur not in self.grid_map.depots):
            if not move_to_depot():
                return 1e9

        return round(total_cost, 3)


class MultiRobotCSP(CSPProblem):
    """
    Bài toán phân công điểm thu gom rác cho nhiều robot (Nhóm 4: CSP).
    Ràng buộc: khả năng tiếp cận, tải trọng tối đa của robot, cân bằng khối lượng và số điểm giữa các robot.
    """

    def __init__(
        self,
        grid_map: GridMap,
        robots: Optional[list[Robot]] = None,
        trash_points: Optional[list[TrashPoint]] = None,
        extra_blocked: Optional[set[tuple[int, int]]] = None,
    ) -> None:
        self.grid_map = grid_map
        self.robots = list(robots) if robots is not None else list(grid_map.robots)
        self.trash_points = list(trash_points) if trash_points is not None else list(grid_map.trash_points)
        self.extra_blocked: set[tuple[int, int]] = set(extra_blocked) if extra_blocked else set()

        self.robot_by_id: dict[str, Robot] = {r.id: r for r in self.robots}
        self.trash_by_id: dict[str, TrashPoint] = {t.id: t for t in self.trash_points}

        dist_by_robot: dict[str, dict[tuple[int, int], float]] = {}
        for rb in self.robots:
            dist_by_robot[rb.id] = self._bfs_dist_map(rb.start)

        variables = [tp.id for tp in self.trash_points]
        domains: dict[str, list[str]] = {}
        for tp in self.trash_points:
            candidates: list[tuple[float, str]] = []
            for rb in self.robots:
                if rb.max_capacity < tp.weight:
                    continue
                d = dist_by_robot[rb.id].get(tp.pos)
                if d is not None:
                    candidates.append((d, rb.id))
            candidates.sort(key=lambda item: (item[0], item[1]))
            domains[tp.id] = [rid for _, rid in candidates]

        super().__init__(variables=variables, domains=domains)

        total_weight = sum(tp.weight for tp in self.trash_points)
        total_cap = max(1.0, sum(rb.max_capacity for rb in self.robots))
        max_single = max((tp.weight for tp in self.trash_points), default=0.0)
        self.max_tasks_per_robot = (
            len(variables)
            if len(self.robots) <= 1
            else math.ceil(len(variables) / len(self.robots)) + 1
        )
        self.max_weight_by_robot: dict[str, float] = {}
        for rb in self.robots:
            if len(self.robots) <= 1:
                self.max_weight_by_robot[rb.id] = total_weight + 1.0
            else:
                share = total_weight * (rb.max_capacity / total_cap)
                self.max_weight_by_robot[rb.id] = share + max_single * 1.1

    def _bfs_dist_map(self, start: tuple[int, int]) -> dict[tuple[int, int], float]:
        if not self.grid_map.is_walkable(start[0], start[1], extra_blocked=self.extra_blocked):
            return {}
        dist: dict[tuple[int, int], float] = {start: 0.0}
        q: deque[tuple[int, int]] = deque([start])
        while q:
            r, c = q.popleft()
            for _, dr, dc in DIRECTIONS:
                nr, nc = r + dr, c + dc
                nxt = (nr, nc)
                if nxt not in dist and self.grid_map.is_walkable(nr, nc, extra_blocked=self.extra_blocked):
                    dist[nxt] = dist[(r, c)] + 1.0
                    q.append(nxt)
        return dist

    def variable_priority(self, var: str) -> tuple[int, float, str]:
        tp = self.trash_by_id[var]
        return (-tp.priority, -tp.weight, tp.id)

    def is_consistent(self, var: str, value: str, assignment: dict[str, str]) -> bool:
        if len(self.robots) <= 1:
            return True
        tp_new = self.trash_by_id[var]
        cur_weight = tp_new.weight
        cur_count = 1
        for assigned_var, assigned_rb in assignment.items():
            if assigned_rb == value:
                cur_weight += self.trash_by_id[assigned_var].weight
                cur_count += 1
        if cur_count > self.max_tasks_per_robot:
            return False
        if cur_weight > self.max_weight_by_robot[value]:
            return False
        return True


class AvoidanceGame(GameProblem):
    """
    Bài toán trò chơi hai tác nhân (Nhóm 6: Adversarial Search).
    MAX = Robot tìm cách tiến về mục tiêu an toàn; MIN = Tác nhân cản trở gần nhất.
    """

    def __init__(
        self,
        grid_map: GridMap,
        goal_pos: tuple[int, int],
        extra_blocked: Optional[set[tuple[int, int]]] = None,
        trash_positions: Optional[set[tuple[int, int]]] = None,
    ) -> None:
        self.grid_map = grid_map
        self.goal_pos = tuple(goal_pos)
        self.extra_blocked: set[tuple[int, int]] = set(extra_blocked) if extra_blocked else set()
        self.trash_positions: set[tuple[int, int]] = set(trash_positions) if trash_positions else set()
        self._goal_dist = self._compute_goal_distances()

    def _compute_goal_distances(self) -> dict[tuple[int, int], int]:
        dist: dict[tuple[int, int], int] = {self.goal_pos: 0}
        q: deque[tuple[int, int]] = deque([self.goal_pos])
        while q:
            r, c = q.popleft()
            for _, dr, dc in DIRECTIONS:
                nr, nc = r + dr, c + dc
                nxt = (nr, nc)
                if nxt not in dist and self.grid_map.is_walkable(nr, nc, extra_blocked=self.extra_blocked):
                    dist[nxt] = dist[(r, c)] + 1
                    q.append(nxt)
        return dist

    def _nearest_agent_index(self, robot_pos: tuple[int, int], agents: tuple[tuple[int, int], ...]) -> int:
        if not agents:
            return -1
        return min(
            range(len(agents)),
            key=lambda i: abs(robot_pos[0] - agents[i][0]) + abs(robot_pos[1] - agents[i][1]),
        )

    def actions(self, state: Any, player: str) -> list[str]:
        robot_pos, agents = state
        if player == "MAX":
            r, c = robot_pos
            acts = [
                name
                for name, dr, dc in DIRECTIONS
                if self.grid_map.is_walkable(r + dr, c + dc, extra_blocked=self.extra_blocked)
            ]
            acts.append("WAIT")
            return acts

        idx = self._nearest_agent_index(robot_pos, agents)
        if idx < 0:
            return ["WAIT"]
        ar, ac = agents[idx]
        acts = [
            name
            for name, dr, dc in DIRECTIONS
            if self.grid_map.is_walkable(ar + dr, ac + dc, extra_blocked=self.extra_blocked)
            and (ar + dr, ac + dc) != robot_pos
            and (ar + dr, ac + dc) not in self.trash_positions
            and (ar + dr, ac + dc) not in agents
        ]
        acts.append("WAIT")
        return acts

    def result(self, state: Any, action: str, player: str) -> Any:
        robot_pos, agents = state
        if player == "MAX":
            if action == "WAIT":
                return (robot_pos, agents)
            dr, dc = ACTION_DELTA[action]
            return ((robot_pos[0] + dr, robot_pos[1] + dc), agents)

        idx = self._nearest_agent_index(robot_pos, agents)
        if idx < 0 or action == "WAIT":
            return (robot_pos, agents)
        dr, dc = ACTION_DELTA[action]
        ar, ac = agents[idx]
        new_agents = list(agents)
        new_agents[idx] = (ar + dr, ac + dc)
        return (robot_pos, tuple(new_agents))

    def is_terminal(self, state: Any, depth: int) -> bool:
        robot_pos, agents = state
        return depth <= 0 or robot_pos == self.goal_pos or robot_pos in agents

    def evaluate(self, state: Any) -> float:
        robot_pos, agents = state
        if robot_pos in agents:
            return -1000.0
        if robot_pos == self.goal_pos:
            return 500.0

        d_goal = self._goal_dist.get(robot_pos, 999)
        min_agent = min(
            (abs(robot_pos[0] - ar) + abs(robot_pos[1] - ac) for ar, ac in agents),
            default=99,
        )
        safety_penalty = -30.0 if min_agent == 1 else 0.0
        terrain_pen = 0.4 * self.grid_map.move_cost(robot_pos[0], robot_pos[1])
        return -20.0 * d_goal + safety_penalty - terrain_pen
