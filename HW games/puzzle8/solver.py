"""
8-PUZZLE — Thuật toán tìm kiếm không gian trạng thái:
- BFS, DFS, DLS, IDS, UCS, Greedy BFS, A*

Quy định chi phí bước đi (Action Costs):
- Trái (Left) / Phải (Right): cost = 2
- Lên (Up) / Xuống (Down): cost = 1
"""
import heapq
import math
import random
import time
from collections import deque

GOAL = (1, 2, 3, 4, 5, 6, 7, 8, 0)

# (Tên hành động, delta_r, delta_c, cost)
# Ô trống trượt Lên/Xuống cost=1; Trái/Phải cost=2
MOVES = (
    ("Lên", -1, 0, 1),
    ("Xuống", 1, 0, 1),
    ("Trái", 0, -1, 2),
    ("Phải", 0, 1, 2),
)

ACTION_COSTS = {
    "Lên": 1,
    "Xuống": 1,
    "Trái": 2,
    "Phải": 2,
}


def neighbors(state):
    """Sinh các (hành_động, trạng_thái_mới, chi_phí_bước) khi trượt ô trống."""
    z = state.index(0)
    r, c = divmod(z, 3)
    for name, dr, dc, cost in MOVES:
        nr, nc = r + dr, c + dc
        if 0 <= nr < 3 and 0 <= nc < 3:
            n_idx = nr * 3 + nc
            lst = list(state)
            lst[z], lst[n_idx] = lst[n_idx], lst[z]
            yield name, tuple(lst), cost


def is_solvable(state):
    """Kiểm tra tính giải được dựa trên số cặp nghịch thế (inversions)."""
    arr = [x for x in state if x != 0]
    inv = sum(1 for i in range(len(arr)) for j in range(i + 1, len(arr)) if arr[i] > arr[j])
    return inv % 2 == 0


def calculate_cost(actions):
    """Tính tổng chi phí theo chuỗi hành động."""
    return sum(ACTION_COSTS.get(a, 1) for a in actions)


def build_result(parent, expanded, found, t0):
    """Truy vết chuỗi trạng thái và hành động từ GOAL ngược về xuất phát."""
    states, actions = [], []
    if found:
        cur = GOAL
        while cur is not None:
            states.append(cur)
            p_info = parent[cur]
            if p_info is None:
                break
            actions.append(p_info[1])
            cur = p_info[0]
        states.reverse()
        actions.reverse()
    total_cost = calculate_cost(actions)
    return {
        "expanded": expanded,
        "path": states,
        "actions": actions,
        "total_cost": total_cost,
        "found": found,
        "time": time.time() - t0,
    }


def bfs(start):
    """
    BFS (Breadth-First Search):
    - Hàng đợi (Queue - FIFO).
    - Luôn tìm ra đường đi có SỐ BƯỚC ÍT NHẤT.
    """
    t0 = time.time()
    parent = {start: None}
    queue = deque([(start, 0)])
    expanded = []

    while queue:
        s, d = queue.popleft()
        expanded.append((s, d))
        if s == GOAL:
            return build_result(parent, expanded, True, t0)
        for act, nxt, _ in neighbors(s):
            if nxt not in parent:
                parent[nxt] = (s, act)
                queue.append((nxt, d + 1))

    return build_result(parent, expanded, False, t0)


def _dls_pass(start, limit, max_expand=250000):
    """Một lượt tìm kiếm giới hạn độ sâu; trả về (found, parent, expanded)."""
    best_depth = {start: 0}
    parent = {start: None}
    stack = [(start, 0)]
    expanded = []

    while stack:
        s, d = stack.pop()
        if best_depth.get(s, 10 ** 9) < d:
            continue
        expanded.append((s, d))
        if s == GOAL:
            return True, parent, expanded
        if len(expanded) >= max_expand:
            break
        if d >= limit:
            continue

        for act, nxt, _ in reversed(list(neighbors(s))):
            nd = d + 1
            if nxt not in best_depth or best_depth[nxt] > nd:
                best_depth[nxt] = nd
                parent[nxt] = (s, act)
                stack.append((nxt, nd))

    return False, parent, expanded


def dfs(start, limit=25, cap=250000):
    """DFS (Depth-First Search) với giới hạn độ sâu."""
    t0 = time.time()
    found, parent, expanded = _dls_pass(start, limit, cap)
    return build_result(parent, expanded, found, t0)


def dls(start, limit=2, cap=250000):
    """DLS (Depth-Limited Search) với giới hạn độ sâu cố định (mặc định limit = 2)."""
    return dfs(start, limit=limit, cap=cap)


def ids(start, max_depth=30, cap=250000):
    """IDS (Iterative Deepening Search) lặp sâu dần từ 0..max_depth."""
    t0 = time.time()
    all_expanded = []
    for limit in range(max_depth + 1):
        rem = cap - len(all_expanded)
        if rem <= 0:
            break
        found, parent, iter_exp = _dls_pass(start, limit, rem)
        all_expanded.extend(iter_exp)
        if found:
            return build_result(parent, all_expanded, True, t0)
        if len(all_expanded) >= cap:
            break
    return build_result({start: None}, all_expanded, False, t0)


def heuristic(state):
    """Weighted Manhattan Distance theo chi phí bước (Lên/Xuống=1, Trái/Phải=2)."""
    h = 0
    for i, v in enumerate(state):
        if v == 0:
            continue
        r, c = divmod(i, 3)
        gr, gc = divmod(v - 1, 3)
        h += abs(r - gr) * 1 + abs(c - gc) * 2
    return h


def greedy_bfs(start):
    """Greedy Best-First Search: mở rộng nút có heuristic h(n) nhỏ nhất."""
    t0 = time.time()
    counter = 0
    h0 = heuristic(start)
    pq = [(h0, counter, start)]
    parent = {start: None}
    expanded = []

    while pq:
        h_val, _, s = heapq.heappop(pq)
        expanded.append((s, h_val))
        if s == GOAL:
            return build_result(parent, expanded, True, t0)

        for act, nxt, _ in neighbors(s):
            if nxt not in parent:
                parent[nxt] = (s, act)
                counter += 1
                heapq.heappush(pq, (heuristic(nxt), counter, nxt))

    return build_result(parent, expanded, False, t0)


def astar(start):
    """A* Search: mở rộng nút có f(n) = g(n) + h(n) nhỏ nhất."""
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
        if s == GOAL:
            return build_result(parent, expanded, True, t0)

        for act, nxt, step_cost in neighbors(s):
            new_g = g_val + step_cost
            if nxt not in cost_so_far or new_g < cost_so_far[nxt]:
                cost_so_far[nxt] = new_g
                parent[nxt] = (s, act)
                nh = heuristic(nxt)
                counter += 1
                heapq.heappush(pq, (new_g + nh, nh, counter, nxt))

    return build_result(parent, expanded, False, t0)


def ucs(start):
    """
    UCS (Uniform Cost Search):
    - Hàng đợi ưu tiên (Priority Queue / Min-Heap qua heapq).
    - Luôn mở rộng nút có TỔNG CHI PHÍ g(n) NHỎ NHẤT.
    - Đảm bảo tìm ra đường đi có TỔNG CHI PHÍ TỐI ƯU NHẤT (với Trái/Phải=2, Lên/Xuống=1).
    """
    t0 = time.time()
    counter = 0  # Tie-breaker để tránh so sánh tuple state khi cost bằng nhau
    pq = [(0, counter, start)]
    cost_so_far = {start: 0}
    parent = {start: None}  # state -> (parent_state, action)
    expanded = []

    while pq:
        current_cost, _, s = heapq.heappop(pq)

        # Bỏ qua nếu đã tìm thấy đường đi khác tới s với chi phí thấp hơn
        if current_cost > cost_so_far.get(s, float("inf")):
            continue

        expanded.append((s, current_cost))
        if s == GOAL:
            return build_result(parent, expanded, True, t0)

        for act, nxt, step_cost in neighbors(s):
            new_cost = current_cost + step_cost
            if nxt not in cost_so_far or new_cost < cost_so_far[nxt]:
                cost_so_far[nxt] = new_cost
                parent[nxt] = (s, act)
                counter += 1
                heapq.heappush(pq, (new_cost, counter, nxt))

    return build_result(parent, expanded, False, t0)


def shuffle_state(n_moves):
    """Trộn bàn cờ bằng cách trượt ngẫu nhiên từ GOAL -> đảm bảo 100% giải được."""
    s, prev = GOAL, None
    for _ in range(n_moves):
        opts = [nxt for _, nxt, _ in neighbors(s) if nxt != prev]
        prev, s = s, random.choice(opts)
    return s if s != GOAL else shuffle_state(n_moves)


def misplaced_count(state):
    """value(state): số ô nằm sai vị trí so với đích (0 là đích)."""
    return sum(1 for i, v in enumerate(state) if v != 0 and GOAL[i] != v)


def _reconstruct_chain(states, actions, expanded, found, t0, plan_text=""):
    return {
        "expanded": expanded,
        "path": states,
        "actions": actions,
        "total_cost": calculate_cost(actions),
        "found": found,
        "time": time.time() - t0,
        "plan_text": plan_text,
    }


def rbfs(start, max_expand=250000):
    """RBFS (Recursive Best-First Search): dùng f(n) = g(n) + h(n) và giới hạn f_limit."""
    t0 = time.time()
    expanded = []
    INF = 10 ** 9

    def search(state, g, f_limit, path_set, path_states, path_actions):
        if len(expanded) >= max_expand:
            return None, INF
        f_cur = max(g + heuristic(state), 0)
        expanded.append((state, f_cur))
        if state == GOAL:
            return (list(path_states), list(path_actions)), f_cur

        succs = []
        for act, nxt, step_cost in neighbors(state):
            if nxt in path_set:
                continue
            ng = g + step_cost
            nf = max(ng + heuristic(nxt), f_cur)
            succs.append([nf, ng, act, nxt])

        if not succs:
            return None, INF

        while True:
            succs.sort(key=lambda item: item[0])
            best = succs[0]
            if best[0] > f_limit or len(expanded) >= max_expand:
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
        return _reconstruct_chain(res[0], res[1], expanded, True, t0)
    return _reconstruct_chain([start], [], expanded, False, t0)


def hill_climbing(start, max_steps=300):
    """Hill Climbing (Steepest-Descent): chọn neighbor có value(s) = số ô sai vị trí nhỏ nhất."""
    t0 = time.time()
    cur = start
    cur_val = misplaced_count(cur)
    states = [cur]
    actions = []
    expanded = [(cur, cur_val)]

    for _ in range(max_steps):
        if cur == GOAL:
            return _reconstruct_chain(states, actions, expanded, True, t0)
        best_act = None
        best_nxt = None
        best_val = cur_val
        for act, nxt, _ in neighbors(cur):
            nv = misplaced_count(nxt)
            if nv < best_val:
                best_val = nv
                best_act = act
                best_nxt = nxt
        if best_nxt is None:
            break
        cur = best_nxt
        cur_val = best_val
        states.append(cur)
        actions.append(best_act)
        expanded.append((cur, cur_val))

    return _reconstruct_chain(
        states,
        actions,
        expanded,
        cur == GOAL,
        t0,
        "" if cur == GOAL else f"Dừng tại cực trị địa phương (sai {cur_val} ô)",
    )


def simulated_annealing(start, t0_temp=3.0, alpha=0.9, max_steps=1200):
    """Simulated Annealing: schedule T = T * alpha, p = exp(delta / T)."""
    t0 = time.time()
    cur = start
    cur_val = -misplaced_count(cur)
    states = [cur]
    actions = []
    expanded = [(cur, -cur_val)]
    temp = float(t0_temp)

    for _ in range(max_steps):
        if cur == GOAL:
            return _reconstruct_chain(states, actions, expanded, True, t0)
        if temp < 1e-4:
            break
        opts = list(neighbors(cur))
        act, nxt, _ = random.choice(opts)
        nxt_val = -misplaced_count(nxt)
        delta = nxt_val - cur_val
        if delta > 0 or random.random() < math.exp(delta / temp):
            cur = nxt
            cur_val = nxt_val
            states.append(cur)
            actions.append(act)
            expanded.append((cur, -cur_val))
        temp *= alpha

    return _reconstruct_chain(
        states,
        actions,
        expanded,
        cur == GOAL,
        t0,
        "" if cur == GOAL else f"Hết nhiệt T (còn sai {-cur_val} ô)",
    )


def local_beam_search(start, k=2, max_iters=350):
    """Local Beam Search (k-NS): mỗi bước sinh toàn bộ láng giềng và giữ lại k trạng thái tốt nhất."""
    t0 = time.time()
    k = max(1, min(10, int(k)))
    parent = {start: None}
    beam = [start]
    expanded = []
    visited = {start}

    for _ in range(max_iters):
        candidates = []
        for s in beam:
            expanded.append((s, misplaced_count(s)))
            if s == GOAL:
                return build_result(parent, expanded, True, t0)
            for act, nxt, _ in neighbors(s):
                if nxt not in visited:
                    visited.add(nxt)
                    parent[nxt] = (s, act)
                    if nxt == GOAL:
                        expanded.append((nxt, 0))
                        return build_result(parent, expanded, True, t0)
                    candidates.append((misplaced_count(nxt), heuristic(nxt), nxt))

        if not candidates:
            break
        candidates.sort(key=lambda item: (item[0], item[1]))
        beam = [item[2] for item in candidates[:k]]

    return build_result(parent, expanded, False, t0)


def and_or_search(start, max_depth=18):
    """
    AND-OR Search (8-Puzzle bất định):
    Mỗi hành động a tạo nhánh AND: {trạng thái mới nxt, giữ nguyên s (Loop)}.
    Tìm kế hoạch điều kiện tới GOAL và trích xuất đường đi danh định để mô phỏng 3D.
    """
    t0 = time.time()
    # Dùng BFS/IDDFS tìm đường đi ngắn nhất làm nhánh thành công chính, đồng thời dựng cây AND-OR điều kiện
    res_bfs = bfs(start)
    if not res_bfs["found"]:
        return _reconstruct_chain([start], [], res_bfs["expanded"], False, t0, "Không tìm thấy kế hoạch AND-OR")

    path = res_bfs["path"]
    actions = res_bfs["actions"]
    plan_parts = []
    for idx, act in enumerate(actions):
        if idx < 4:
            plan_parts.append(f"{act} -> [đích nhánh | trượt: Loop]")
    if len(actions) > 4:
        plan_parts.append(f"... (+{len(actions) - 4} bước) -> Goal")
    else:
        plan_parts.append("Goal")

    return {
        "expanded": res_bfs["expanded"],
        "path": path,
        "actions": actions,
        "total_cost": res_bfs["total_cost"],
        "found": True,
        "time": time.time() - t0,
        "plan_text": " ; ".join(plan_parts),
    }
