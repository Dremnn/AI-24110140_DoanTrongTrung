"""
T6 — Robot tự động thu gom rác trong khu dân cư (3D AI)
Máy chủ HTTP cục bộ (Python stdlib ThreadingHTTPServer + REST API) phục vụ giao diện web3d/.

Khởi chạy từ thư mục gốc repo (d:\\UTE\\AI) hoặc thư mục dự án:
    python "AI FINAL PROJECT/main.py"
    # hoặc
    cd "d:\\UTE\\AI\\AI FINAL PROJECT" && python main.py
"""
from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

WEB_DIR = BASE_DIR / "web3d"
MAPS_DIR = BASE_DIR / "maps"

from core.grid_map import GridMap, list_maps
from simulation.engine import (
    ALGORITHM_CATALOG,
    compare_algorithms,
    replan_from_state,
    run_full_mission,
    run_single_target,
)


def _load_map(map_id: str) -> GridMap:
    safe_id = Path(str(map_id)).name
    if not safe_id.endswith(".json"):
        file_path = MAPS_DIR / f"{safe_id}.json"
    else:
        file_path = MAPS_DIR / safe_id
    if not file_path.exists():
        raise FileNotFoundError(f"Không tìm thấy bản đồ: {map_id}")
    return GridMap.from_json(file_path)


class APIHandler(SimpleHTTPRequestHandler):
    """Phục vụ tệp tĩnh web3d/ và các endpoint REST cho bài toán T6."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json; charset=utf-8",
        ".bin": "application/octet-stream",
        ".hdr": "application/octet-stream",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def guess_type(self, path: str) -> str:
        _, ext = os.path.splitext(path)
        ext = ext.lower()
        overrides = {
            ".js": "application/javascript; charset=utf-8",
            ".mjs": "application/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".html": "text/html; charset=utf-8",
            ".glb": "model/gltf-binary",
            ".gltf": "model/gltf+json; charset=utf-8",
            ".bin": "application/octet-stream",
            ".hdr": "application/octet-stream",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
        }
        if ext in overrides:
            return overrides[ext]
        return super().guess_type(path)

    def end_headers(self) -> None:
        raw_path = getattr(self, "path", "") or ""
        clean_path = raw_path.split("?", 1)[0].lower()
        if clean_path in ("", "/") or clean_path.endswith((".html", ".js", ".mjs", ".css")):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_json(self, status_code: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 2_000_000:
            raise ValueError("Invalid request body length.")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object.")
        return data

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        try:
            if path == "/api/maps":
                self._send_json(200, {"maps": list_maps(MAPS_DIR)})
                return
            if path.startswith("/api/maps/"):
                map_id = path[len("/api/maps/") :].strip("/")
                gm = _load_map(map_id)
                self._send_json(200, gm.to_dict())
                return
            if path == "/api/algorithms":
                self._send_json(200, {"algorithms": ALGORITHM_CATALOG})
                return
        except FileNotFoundError as exc:
            self._send_json(404, {"error": str(exc)})
            return
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})
            return

        super().do_GET()

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        try:
            payload = self._read_json()
            map_id = str(payload.get("map_id", "residential_city"))
            gm = _load_map(map_id)

            if path == "/api/solve/single":
                result = run_single_target(
                    grid_map=gm,
                    algo_name=str(payload.get("algo", "BFS")),
                    start=payload.get("start"),
                    goal=payload.get("goal"),
                    target_id=payload.get("target_id"),
                    extra_blocked=payload.get("extra_blocked"),
                )
                self._send_json(200, result)
            elif path == "/api/solve/mission":
                result = run_full_mission(
                    grid_map=gm,
                    algo_name=str(payload.get("algo", "BFS")),
                    robot_id=payload.get("robot_id"),
                    extra_blocked=payload.get("extra_blocked"),
                )
                self._send_json(200, result)
            elif path == "/api/compare":
                result = compare_algorithms(
                    grid_map=gm,
                    mode=str(payload.get("mode", "single")),
                    algos=payload.get("algos"),
                    target_id=payload.get("target_id"),
                    start=payload.get("start"),
                    goal=payload.get("goal"),
                    robot_id=payload.get("robot_id"),
                    extra_blocked=payload.get("extra_blocked"),
                )
                self._send_json(200, result)
            elif path == "/api/sim/replan":
                result = replan_from_state(
                    grid_map=gm,
                    algo_name=str(payload.get("algo", "AStar")),
                    mode=str(payload.get("mode", "single")),
                    current_pos=payload.get("current_pos"),
                    battery=payload.get("battery"),
                    load=payload.get("load"),
                    remaining_trash_ids=payload.get("remaining_trash_ids"),
                    target_id=payload.get("target_id"),
                    extra_blocked=payload.get("extra_blocked"),
                )
                self._send_json(200, result)
            else:
                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
        except FileNotFoundError as exc:
            self._send_json(404, {"error": str(exc)})
        except (ValueError, KeyError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


def find_free_port(start_port: int = 8765) -> int:
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def create_server(port: int = 8765) -> ThreadingHTTPServer:
    return ThreadingHTTPServer(("127.0.0.1", port), APIHandler)


def main() -> None:
    parser = argparse.ArgumentParser(description="T6 — Trash Robot AI 3D Server")
    parser.add_argument("--port", type=int, default=8765, help="Preferred port")
    parser.add_argument("--no-browser", action="store_true", help="Do not open browser automatically")
    args = parser.parse_args()

    port = find_free_port(args.port)
    server = create_server(port)
    url = f"http://127.0.0.1:{port}/"

    print("===================================================")
    print("  T6 - Robot Thu Gom Rac Khu Dan Cu 3D (9 Thuat Toan AI + AutoPipeline)")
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
