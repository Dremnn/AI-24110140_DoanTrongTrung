"""
VACUUM WORLD (2 phòng A, B) — Thuật toán tìm kiếm không gian trạng thái:
- BFS, DFS, DLS, IDS, UCS, Greedy BFS, A*, RBFS
- Hill Climbing, Simulated Annealing, Local Beam Search
- AND-OR Search, Sensorless BFS, Partial Obs DFS

Quy định chi phí bước đi (Action Costs):
- Hút bụi (Suck): cost = 2
- Sang trái (Left) / Sang phải (Right): cost = 1
"""
import heapq
import math
import random
import time
from collections import deque

ACTION_ORDERS = {
    "suck_first": ("Suck", "Left", "Right"),
    "move_first": ("Left", "Right", "Suck"),
}

ACTION_COSTS = {
    "Suck": 2,
    "Left": 1,
    "Right": 1,
}

ACTION_VI = {
    "Suck": "Hút bụi (Suck)",
    "Left": "Sang trái (Left)",
    "Right": "Sang phải (Right)",
}


def goal_test(state):
    """Đích: cả 2 phòng đều sạch (bụi_A = 0 và bụi_B = 0)."""
    return state[1] == 0 and state[2] == 0


def get_next_state(state, action):
    """Hàm chuyển trạng thái Result(s, a)."""
    pos, dust_a, dust_b = state
    if action == "Left":
        return (0, dust_a, dust_b)
    if action == "Right":
        return (1, dust_a, dust_b)
    if pos == 0:
        return (0, 0, dust_b)
    return (1, dust_a, 0)


def calculate_cost(actions):
    """Tính tổng chi phí theo chuỗi hành động."""
    return sum(ACTION_COSTS.get(a, 1) for a in actions)


def reconstruct(parent, goal_state, expanded, found, t0):
    """Truy vết chuỗi trạng thái và hành động từ đích ngược về ban đầu."""
    path, actions = [], []
    if found and goal_state is not None:
        cur = goal_state
        while cur is not None:
            path.append(cur)
            info = parent[cur]
            if info is None:
                break
            actions.append(info[1])
            cur = info[0]
        path.reverse()
        actions.reverse()
    total_cost = calculate_cost(actions)
    return {
        "expanded": expanded,
        "path": path,
        "actions": actions,
        "total_cost": total_cost,
        "found": found,
        "time": time.time() - t0,
    }


def bfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """BFS: Hàng đợi Queue -> tìm chuỗi hành động có SỐ BƯỚC ÍT NHẤT."""
    t0 = time.time()
    parent = {start: None}
    queue = deque([(start, 0)])
    expanded = []

    while queue:
        state, depth = queue.popleft()
        expanded.append((state, depth))
        if goal_test(state):
            return reconstruct(parent, state, expanded, True, t0)

        for act in actions_order:
            nxt = get_next_state(state, act)
            if nxt not in parent:
                parent[nxt] = (state, act)
                queue.append((nxt, depth + 1))

    return reconstruct(parent, None, expanded, False, t0)


def dfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """DFS: Ngăn xếp Stack -> đi sâu theo nhánh hành động ưu tiên."""
    t0 = time.time()
    parent = {}
    stack = [(start, 0, None)]
    expanded = []

    while stack:
        state, depth, p_info = stack.pop()
        if state in parent:
            continue
        parent[state] = p_info
        expanded.append((state, depth))
        if goal_test(state):
            return reconstruct(parent, state, expanded, True, t0)

        for act in reversed(actions_order):
            nxt = get_next_state(state, act)
            if nxt not in parent:
                stack.append((nxt, depth + 1, (state, act)))

    return reconstruct(parent, None, expanded, False, t0)


def _dls_pass(start, limit, actions_order):
    """Một lượt tìm kiếm giới hạn độ sâu; trả về (found, goal_state, parent, expanded)."""
    best_depth = {start: 0}
    parent = {start: None}
    stack = [(start, 0)]
    expanded = []

    while stack:
        state, depth = stack.pop()
        if best_depth.get(state, 10 ** 9) < depth:
            continue
        expanded.append((state, depth))
        if goal_test(state):
            return True, state, parent, expanded
        if depth >= limit:
            continue

        for act in reversed(actions_order):
            nxt = get_next_state(state, act)
            nd = depth + 1
            if nxt not in best_depth or best_depth[nxt] > nd:
                best_depth[nxt] = nd
                parent[nxt] = (state, act)
                stack.append((nxt, nd))

    return False, None, parent, expanded


def dls(start, limit=2, actions_order=ACTION_ORDERS["suck_first"]):
    """DLS (Depth-Limited Search): Tìm kiếm theo chiều sâu với giới hạn độ sâu (mặc định lim = 2)."""
    t0 = time.time()
    found, goal_state, parent, expanded = _dls_pass(start, limit, actions_order)
    return reconstruct(parent, goal_state, expanded, found, t0)


def ids(start, max_depth=10, actions_order=ACTION_ORDERS["suck_first"]):
    """IDS (Iterative Deepening Search): Lặp sâu dần từ 0..max_depth."""
    t0 = time.time()
    all_expanded = []
    for limit in range(max_depth + 1):
        found, goal_state, parent, iter_exp = _dls_pass(start, limit, actions_order)
        all_expanded.extend(iter_exp)
        if found:
            return reconstruct(parent, goal_state, all_expanded, True, t0)
    return reconstruct({start: None}, None, all_expanded, False, t0)


def heuristic(state):
    """Heuristic ước lượng chi phí tối thiểu còn lại (Suck=2, L/R=1)."""
    pos, dust_a, dust_b = state
    dirty = dust_a + dust_b
    if dirty == 0:
        return 0
    other_dirty = dust_b if pos == 0 else dust_a
    return dirty * ACTION_COSTS["Suck"] + (1 if other_dirty else 0)


def greedy_bfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """Greedy Best-First Search: Mở rộng nút có heuristic h(n) nhỏ nhất."""
    t0 = time.time()
    counter = 0
    pq = [(heuristic(start), counter, start)]
    parent = {start: None}
    expanded = []

    while pq:
        h_val, _, s = heapq.heappop(pq)
        expanded.append((s, h_val))
        if goal_test(s):
            return reconstruct(parent, s, expanded, True, t0)

        for act in actions_order:
            nxt = get_next_state(s, act)
            if nxt not in parent:
                parent[nxt] = (s, act)
                counter += 1
                heapq.heappush(pq, (heuristic(nxt), counter, nxt))

    return reconstruct(parent, None, expanded, False, t0)


def astar(start, actions_order=ACTION_ORDERS["suck_first"]):
    """A* Search: Mở rộng nút có f(n) = g(n) + h(n) nhỏ nhất."""
    t0 = time.time()
    counter = 0
    h0 = heuristic(start)
    pq = [(h0, h0, counter, start)]
    cost_so_far = {start: 0}
    parent = {start: None}
    expanded = []

    while pq:
        f_val, h_val, _, s = heapq.heappop(pq)
        g_val = f_val - h_val
        if g_val > cost_so_far.get(s, float("inf")):
            continue

        expanded.append((s, f_val))
        if goal_test(s):
            return reconstruct(parent, s, expanded, True, t0)

        for act in actions_order:
            step_cost = ACTION_COSTS[act]
            nxt = get_next_state(s, act)
            new_g = g_val + step_cost
            if nxt not in cost_so_far or new_g < cost_so_far[nxt]:
                cost_so_far[nxt] = new_g
                parent[nxt] = (s, act)
                nh = heuristic(nxt)
                counter += 1
                heapq.heappush(pq, (new_g + nh, nh, counter, nxt))

    return reconstruct(parent, None, expanded, False, t0)


def ucs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """UCS (Uniform Cost Search): Luôn mở rộng nút có tổng chi phí g(n) nhỏ nhất."""
    t0 = time.time()
    counter = 0
    pq = [(0, counter, start)]
    cost_so_far = {start: 0}
    parent = {start: None}
    expanded = []

    while pq:
        current_cost, _, s = heapq.heappop(pq)
        if current_cost > cost_so_far.get(s, float("inf")):
            continue

        expanded.append((s, current_cost))
        if goal_test(s):
            return reconstruct(parent, s, expanded, True, t0)

        for act in actions_order:
            step_cost = ACTION_COSTS[act]
            nxt = get_next_state(s, act)
            new_cost = current_cost + step_cost
            if nxt not in cost_so_far or new_cost < cost_so_far[nxt]:
                cost_so_far[nxt] = new_cost
                parent[nxt] = (s, act)
                counter += 1
                heapq.heappush(pq, (new_cost, counter, nxt))

    return reconstruct(parent, None, expanded, False, t0)


def _fmt_vac_state(s):
    return f"({'A' if s[0] == 0 else 'B'},{'D' if s[1] else 'C'},{'D' if s[2] else 'C'})"


def _reconstruct_vac_chain(states, actions, expanded, found, t0, plan_text=""):
    return {
        "expanded": expanded,
        "path": states,
        "actions": actions,
        "total_cost": calculate_cost(actions),
        "found": found,
        "time": time.time() - t0,
        "plan_text": plan_text,
    }


def rbfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """RBFS (Recursive Best-First Search) cho Vacuum World."""
    t0 = time.time()
    expanded = []
    INF = 10 ** 9

    def search(state, g, f_limit, path_set, path_states, path_actions):
        f_cur = g + heuristic(state)
        expanded.append((state, f_cur))
        if goal_test(state):
            return (list(path_states), list(path_actions)), f_cur

        succs = []
        for act in actions_order:
            nxt = get_next_state(state, act)
            if nxt in path_set:
                continue
            ng = g + ACTION_COSTS[act]
            nf = max(ng + heuristic(nxt), f_cur)
            succs.append([nf, ng, act, nxt])

        if not succs:
            return None, INF

        while True:
            succs.sort(key=lambda item: item[0])
            best = succs[0]
            if best[0] > f_limit:
                return None, best[0]
            alt = succs[1][0] if len(succs) > 1 else INF
            nf, ng, act, nxt = best
            path_set.add(nxt)
            path_states.append(nxt)
            path_actions.append(act)
            res, new_f = search(nxt, ng, min(f_limit, alt), path_set, path_states, path_actions)
            path_states.pop()
            path_actions.pop()
            path_set.remove(nxt)
            best[0] = new_f
            if res is not None:
                return res, new_f

    res, _ = search(start, 0, INF, {start}, [start], [])
    if res is not None:
        return _reconstruct_vac_chain(res[0], res[1], expanded, True, t0)
    return _reconstruct_vac_chain([start], [], expanded, False, t0)


def hill_climbing(start, actions_order=ACTION_ORDERS["suck_first"]):
    """Hill Climbing cho Vacuum World: tối thiểu hóa heuristic(s)."""
    t0 = time.time()
    cur = start
    cur_h = heuristic(cur)
    states = [cur]
    actions = []
    expanded = [(cur, cur_h)]

    for _ in range(20):
        if goal_test(cur):
            return _reconstruct_vac_chain(states, actions, expanded, True, t0)
        best_act = None
        best_nxt = None
        best_h = cur_h
        for act in actions_order:
            nxt = get_next_state(cur, act)
            nh = heuristic(nxt)
            if nh < best_h:
                best_h = nh
                best_act = act
                best_nxt = nxt
        if best_nxt is None:
            break
        cur = best_nxt
        cur_h = best_h
        states.append(cur)
        actions.append(best_act)
        expanded.append((cur, cur_h))

    return _reconstruct_vac_chain(states, actions, expanded, goal_test(cur), t0)


def simulated_annealing(start, t0_temp=3.0, alpha=0.9, max_steps=120, actions_order=ACTION_ORDERS["suck_first"]):
    """Simulated Annealing: Value(state) = số phòng sạch (0..2), schedule T = T * alpha, p = exp(delta/T)."""
    t0 = time.time()
    cur = start
    cur_val = 2 - cur[1] - cur[2]
    states = [cur]
    actions = []
    expanded = [(cur, cur_val)]
    temp = float(t0_temp)

    for _ in range(max_steps):
        if goal_test(cur):
            return _reconstruct_vac_chain(states, actions, expanded, True, t0)
        if temp < 1e-4:
            break
        act = random.choice(actions_order)
        nxt = get_next_state(cur, act)
        nxt_val = 2 - nxt[1] - nxt[2]
        delta = nxt_val - cur_val
        if delta > 0 or random.random() < math.exp(delta / temp):
            cur = nxt
            cur_val = nxt_val
            states.append(cur)
            actions.append(act)
            expanded.append((cur, cur_val))
        temp *= alpha

    return _reconstruct_vac_chain(states, actions, expanded, goal_test(cur), t0)


def local_beam_search(start, k=2, max_iters=30, actions_order=ACTION_ORDERS["suck_first"]):
    """Local Beam Search (k-NS): ưu tiên số phòng sạch lớn nhất, giữ top k trạng thái láng giềng."""
    t0 = time.time()
    k = max(1, min(6, int(k)))
    parent = {start: None}
    beam = [start]
    visited = {start}
    expanded = []

    for _ in range(max_iters):
        candidates = []
        for s in beam:
            clean = 2 - s[1] - s[2]
            expanded.append((s, clean))
            if goal_test(s):
                return reconstruct(parent, s, expanded, True, t0)
            for act in actions_order:
                nxt = get_next_state(s, act)
                if nxt not in visited:
                    visited.add(nxt)
                    parent[nxt] = (s, act)
                    if goal_test(nxt):
                        expanded.append((nxt, 2))
                        return reconstruct(parent, nxt, expanded, True, t0)
                    candidates.append((heuristic(nxt), -(2 - nxt[1] - nxt[2]), nxt))
        if not candidates:
            break
        candidates.sort(key=lambda item: (item[0], item[1]))
        beam = [item[2] for item in candidates[:k]]

    return reconstruct(parent, None, expanded, False, t0)


def _erratic_results(state, action):
    """Mô hình Erratic Vacuum (AND-OR): Suck có thể hút cả 2 phòng; Suck trên phòng sạch có thể làm bẩn lại."""
    pos, da, db = state
    if action == "Left":
        return [(0, da, db)]
    if action == "Right":
        return [(1, da, db)]
    if pos == 0:
        if da == 1:
            return [(0, 0, db), (0, 0, 0)]
        return [(0, 0, db), (0, 1, db)]
    if db == 1:
        return [(1, da, 0), (1, 0, 0)]
    return [(1, da, 0), (1, da, 1)]


def and_or_search(start, actions_order=ACTION_ORDERS["suck_first"]):
    """AND-OR Graph Search trong môi trường bất định (Erratic Vacuum)."""
    t0 = time.time()
    expanded = []

    def or_search(state, path):
        expanded.append((state, len(path)))
        if goal_test(state):
            return []
        if state in path:
            return None
        for act in actions_order:
            plan = and_search(_erratic_results(state, act), path + [state])
            if plan is not None:
                return (act, plan)
        return None

    def and_search(states, path):
        plans = {}
        for s in states:
            p = or_search(s, path)
            if p is None:
                return None
            plans[s] = p
        return plans

    cond_plan = or_search(start, [])
    if cond_plan is None:
        return _reconstruct_vac_chain([start], [], expanded, False, t0, "Không tìm thấy kế hoạch AND-OR")

    sim_states = [start]
    sim_actions = []
    cur = start
    node = cond_plan
    guard = 0
    while isinstance(node, tuple) and guard < 20:
        guard += 1
        act, subplans = node
        sim_actions.append(act)
        nxt = get_next_state(cur, act)
        sim_states.append(nxt)
        cur = nxt
        node = subplans.get(nxt, [])

    def fmt_plan(p):
        if p == []:
            return "Goal"
        act, sub = p
        branches = [f"{_fmt_vac_state(s)}: {fmt_plan(sp)}" for s, sp in sub.items()]
        return f"{act} -> ({' | '.join(branches)})"

    return _reconstruct_vac_chain(sim_states, sim_actions, expanded, True, t0, fmt_plan(cond_plan))


def sensorless_bfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """
    BFS trong môi trường không cảm biến (Sensorless / Conformant Vacuum):
    B0 gồm tất cả 8 trạng thái có thể, tìm chuỗi hành động đưa mọi trạng thái về sạch.
    """
    t0 = time.time()
    b0 = frozenset((p, da, db) for p in (0, 1) for da in (0, 1) for db in (0, 1))
    parent = {b0: None}
    queue = deque([(b0, 0)])
    expanded = []
    goal_b = None

    while queue:
        b, depth = queue.popleft()
        rep = sorted(b)[0]
        expanded.append((rep, len(b)))
        if all(goal_test(s) for s in b):
            goal_b = b
            break
        for act in actions_order:
            nb = frozenset(get_next_state(s, act) for s in b)
            if nb not in parent:
                parent[nb] = (b, act)
                queue.append((nb, depth + 1))

    if goal_b is None:
        return _reconstruct_vac_chain([start], [], expanded, False, t0)

    actions = []
    cur_b = goal_b
    while parent[cur_b] is not None:
        pb, act = parent[cur_b]
        actions.append(act)
        cur_b = pb
    actions.reverse()

    sim_states = [start]
    cur_s = start
    for act in actions:
        cur_s = get_next_state(cur_s, act)
        sim_states.append(cur_s)

    plan_str = f"B0(8 trạng thái) -> {' -> '.join(actions)} -> Sạch hết"
    return _reconstruct_vac_chain(sim_states, actions, expanded, True, t0, plan_str)


def partial_obs_dfs(start, actions_order=ACTION_ORDERS["suck_first"]):
    """
    DFS trong môi trường quan sát một phần (Partially Observable Vacuum):
    Biết vị trí hiện tại & bụi tại phòng đang đứng; phòng còn lại chưa biết (0 hoặc 1).
    """
    t0 = time.time()
    pos = start[0]
    cur_d = start[1] if pos == 0 else start[2]
    if pos == 0:
        b0 = frozenset([(0, cur_d, 0), (0, cur_d, 1)])
    else:
        b0 = frozenset([(1, 0, cur_d), (1, 1, cur_d)])

    parent = {}
    stack = [(b0, 0, None)]
    expanded = []
    goal_b = None

    while stack:
        b, depth, p_info = stack.pop()
        if b in parent:
            continue
        parent[b] = p_info
        rep = sorted(b)[0]
        expanded.append((rep, len(b)))
        if all(goal_test(s) for s in b):
            goal_b = b
            break
        for act in reversed(actions_order):
            nb = frozenset(get_next_state(s, act) for s in b)
            if nb not in parent:
                stack.append((nb, depth + 1, (b, act)))

    if goal_b is None:
        return _reconstruct_vac_chain([start], [], expanded, False, t0)

    actions = []
    cur_b = goal_b
    while parent[cur_b] is not None:
        pb, act = parent[cur_b]
        actions.append(act)
        cur_b = pb
    actions.reverse()

    sim_states = [start]
    cur_s = start
    for act in actions:
        cur_s = get_next_state(cur_s, act)
        sim_states.append(cur_s)

    b0_str = ", ".join(_fmt_vac_state(s) for s in sorted(b0))
    plan_str = f"B0={{{b0_str}}} -> {' -> '.join(actions)}"
    return _reconstruct_vac_chain(sim_states, actions, expanded, True, t0, plan_str)
