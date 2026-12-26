"""
AI Search Lab 3D — Three.js + Python Solvers
Khởi chạy:
    cd "d:\\UTE\\AI\\HW games"
    python main.py
"""
import argparse
import json
import os
import socket
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

WEB_DIR = os.path.join(BASE_DIR, "web3d")

from puzzle8.solver import (
    ACTION_COSTS as P8_COSTS,
    and_or_search as p8_and_or,
    astar as p8_astar,
    bfs as p8_bfs,
    dfs as p8_dfs,
    dls as p8_dls,
    greedy_bfs as p8_greedy,
    hill_climbing as p8_hill_climbing,
    ids as p8_ids,
    local_beam_search as p8_local_beam,
    rbfs as p8_rbfs,
    shuffle_state,
    simulated_annealing as p8_sa,
    ucs as p8_ucs,
)
from vacuum.solver import (
    ACTION_COSTS as VAC_COSTS,
    ACTION_ORDERS,
    and_or_search as v_and_or,
    astar as v_astar,
    bfs as v_bfs,
    dfs as v_dfs,
    dls as v_dls,
    greedy_bfs as v_greedy,
    hill_climbing as v_hill_climbing,
    ids as v_ids,
    local_beam_search as v_local_beam,
    partial_obs_dfs as v_partial_obs,
    rbfs as v_rbfs,
    sensorless_bfs as v_sensorless,
    simulated_annealing as v_sa,
    ucs as v_ucs,
)
from csp.solver import (
    ac3_solve,
    backtracking_australia,
    forward_checking_australia,
)


def _sample_expanded(expanded, max_frames=600):
    """Downsample expanded states for fast JSON transport while keeping exact count."""
    n = len(expanded)
    if n <= max_frames:
        return [[i + 1, list(s), m] for i, (s, m) in enumerate(expanded)]

    head_count = 100
    tail_count = 50
    mid_budget = max_frames - head_count - tail_count
    mid_total = n - head_count - tail_count

    indices = list(range(head_count))
    for k in range(mid_budget):
        idx = head_count + (k * mid_total) // mid_budget
        indices.append(idx)
    indices.extend(range(n - tail_count, n))

    return [[i + 1, list(expanded[i][0]), expanded[i][1]] for i in indices]


def _format_solve_response(res, cost_map):
    actions = list(res["actions"])
    return {
        "found": bool(res["found"]),
        "path": [list(s) for s in res["path"]],
        "actions": actions,
        "action_costs": [cost_map.get(a, 1) for a in actions],
        "total_cost": int(res["total_cost"]),
        "expanded_count": len(res["expanded"]),
        "expanded_frames": _sample_expanded(res["expanded"]),
        "time_ms": round(res["time"] * 1000.0, 2),
        "plan_text": str(res.get("plan_text", "")),
    }


def _solve_puzzle8(payload):
    state_raw = payload.get("state")
    if not isinstance(state_raw, list) or len(state_raw) != 9 or sorted(state_raw) != list(range(9)):
        raise ValueError("Invalid 8-Puzzle state.")
    state = tuple(int(x) for x in state_raw)
    algo = str(payload.get("algo", "BFS"))
    depth_limit = max(5, min(60, int(payload.get("depth_limit", 25))))
    dls_limit = max(1, min(30, int(payload.get("dls_limit", 2))))
    ids_max_depth = max(2, min(50, int(payload.get("ids_max_depth", 30))))
    beam_k = max(2, min(8, int(payload.get("beam_k", 2))))
    sa_alpha = max(0.1, min(0.99, float(payload.get("sa_alpha", 0.9))))

    dispatch = {
        "BFS": lambda: p8_bfs(state),
        "DFS": lambda: p8_dfs(state, depth_limit),
        "DLS": lambda: p8_dls(state, dls_limit),
        "IDS": lambda: p8_ids(state, ids_max_depth),
        "UCS": lambda: p8_ucs(state),
        "Greedy BFS": lambda: p8_greedy(state),
        "A*": lambda: p8_astar(state),
        "RBFS": lambda: p8_rbfs(state),
        "Hill Climbing": lambda: p8_hill_climbing(state),
        "Simulated Annealing": lambda: p8_sa(state, alpha=sa_alpha),
        "Local Beam": lambda: p8_local_beam(state, k=beam_k),
        "AND-OR Search": lambda: p8_and_or(state),
    }
    if algo not in dispatch:
        raise ValueError(f"Unknown algorithm: {algo}")
    return _format_solve_response(dispatch[algo](), P8_COSTS)


def _solve_vacuum(payload):
    state_raw = payload.get("state")
    if (
        not isinstance(state_raw, list)
        or len(state_raw) != 3
        or state_raw[0] not in (0, 1)
        or state_raw[1] not in (0, 1)
        or state_raw[2] not in (0, 1)
    ):
        raise ValueError("Invalid Vacuum state.")
    state = (int(state_raw[0]), int(state_raw[1]), int(state_raw[2]))
    algo = str(payload.get("algo", "BFS"))
    priority_mode = str(payload.get("priority_mode", "suck_first"))
    order = ACTION_ORDERS.get(priority_mode, ACTION_ORDERS["suck_first"])
    dls_limit = max(1, min(10, int(payload.get("dls_limit", 2))))
    ids_max_depth = max(1, min(15, int(payload.get("ids_max_depth", 10))))
    beam_k = max(2, min(6, int(payload.get("beam_k", 2))))
    sa_alpha = max(0.1, min(0.99, float(payload.get("sa_alpha", 0.9))))

    dispatch = {
        "BFS": lambda: v_bfs(state, order),
        "DFS": lambda: v_dfs(state, order),
        "DLS": lambda: v_dls(state, dls_limit, order),
        "IDS": lambda: v_ids(state, ids_max_depth, order),
        "UCS": lambda: v_ucs(state, order),
        "Greedy BFS": lambda: v_greedy(state, order),
        "A*": lambda: v_astar(state, order),
        "RBFS": lambda: v_rbfs(state, order),
        "Hill Climbing": lambda: v_hill_climbing(state, order),
        "Simulated Annealing": lambda: v_sa(state, alpha=sa_alpha, actions_order=order),
        "Local Beam": lambda: v_local_beam(state, k=beam_k, actions_order=order),
        "AND-OR Search": lambda: v_and_or(state, order),
        "Sensorless BFS": lambda: v_sensorless(state, order),
        "Partial Obs DFS": lambda: v_partial_obs(state, order),
    }
    if algo not in dispatch:
        raise ValueError(f"Unknown algorithm: {algo}")
    return _format_solve_response(dispatch[algo](), VAC_COSTS)


def _solve_csp(payload):
    algo = str(payload.get("algo", "Backtracking"))
    preset = str(payload.get("preset", "abk"))
    if algo == "Backtracking":
        return backtracking_australia()
    if algo == "Forward Checking":
        return forward_checking_australia()
    if algo == "AC-3":
        return ac3_solve(preset=preset)
    raise ValueError(f"Unknown CSP algorithm: {algo}")


class APIHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def guess_type(self, path):
        _, ext = os.path.splitext(path)
        ext = ext.lower()
        if ext in (".js", ".mjs"):
            return "application/javascript; charset=utf-8"
        if ext == ".css":
            return "text/css; charset=utf-8"
        if ext == ".html":
            return "text/html; charset=utf-8"
        return super().guess_type(path)

    def log_message(self, format, *args):
        return

    def _send_json(self, status_code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 1_000_000:
            raise ValueError("Invalid request body length.")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        try:
            payload = self._read_json()
            if path == "/api/puzzle8/shuffle":
                n_moves = max(1, min(35, int(payload.get("n_moves", 14))))
                self._send_json(200, {"state": list(shuffle_state(n_moves))})
            elif path == "/api/puzzle8/solve":
                self._send_json(200, _solve_puzzle8(payload))
            elif path == "/api/vacuum/solve":
                self._send_json(200, _solve_vacuum(payload))
            elif path == "/api/csp/solve":
                self._send_json(200, _solve_csp(payload))
            else:
                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
        except (ValueError, KeyError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


def find_free_port(start_port=8765):
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    parser = argparse.ArgumentParser(description="AI Search Lab 3D Server")
    parser.add_argument("--port", type=int, default=8765, help="Preferred port")
    parser.add_argument("--no-browser", action="store_true", help="Do not open browser automatically")
    args = parser.parse_args()

    port = find_free_port(args.port)
    server = ThreadingHTTPServer(("127.0.0.1", port), APIHandler)
    url = f"http://127.0.0.1:{port}/"

    print("===================================================")
    print("  AI Search Lab 3D - Three.js + Python Solvers")
    print(f"  Dang chay tai: {url}")
    print("  Nhan Ctrl+C trong cua so nay de tat server.")
    print("===================================================")

    if not args.no_browser:
        timer = threading.Timer(0.35, lambda: webbrowser.open(url))
        timer.daemon = True
        timer.start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nDa tat server 3D.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
