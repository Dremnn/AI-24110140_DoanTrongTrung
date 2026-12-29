"""
Script chạy thực nghiệm (benchmark) cho đủ 9 thuật toán + AutoPipeline
trên bản đồ cố định maps/residential_city.json.
Xuất bảng số liệu CSV & Markdown vào docs/benchmark_results/ phục vụ báo cáo và slide.

Chạy từ thư mục gốc repo (d:\\UTE\\AI) hoặc thư mục dự án:
    python "AI FINAL PROJECT/simulation/benchmark.py"
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path
from typing import Any, Optional

PROJECT_DIR = Path(__file__).resolve().parent.parent
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))

from core.grid_map import GridMap
from simulation.engine import run_full_mission, run_single_target

DEFAULT_MAP_PATH = PROJECT_DIR / "maps" / "residential_city.json"
DEFAULT_OUTPUT_DIR = PROJECT_DIR / "docs" / "benchmark_results"

SINGLE_ALGOS = ("BFS", "DFS", "UCS", "Greedy", "AStar", "RBFS", "OnlineReplan", "AlphaBeta")
MISSION_ALGOS = (
    "BFS",
    "DFS",
    "UCS",
    "Greedy",
    "AStar",
    "RBFS",
    "HillClimbing",
    "SimulatedAnnealing",
    "BacktrackingCSP",
    "OnlineReplan",
    "AlphaBeta",
    "AutoPipeline",
)


def _write_csv(path: Path, fieldnames: list[str], rows: list[dict[str, Any]]) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in fieldnames})


def run_benchmarks(
    map_path: Optional[str | Path] = None,
    output_dir: Optional[str | Path] = None,
    target_id: str = "T2",
) -> dict[str, Any]:
    """Chạy benchmark đơn mục tiêu & toàn bản đồ, xuất CSV và Markdown."""
    m_path = Path(map_path) if map_path is not None else DEFAULT_MAP_PATH
    out_dir = Path(output_dir) if output_dir is not None else DEFAULT_OUTPUT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    gm = GridMap.from_json(m_path)

    single_rows: list[dict[str, Any]] = []
    for algo in SINGLE_ALGOS:
        res = run_single_target(gm, algo, target_id=target_id)
        single_rows.append(
            {
                "algorithm": res["algorithm"],
                "found": res["found"],
                "steps": res["steps"],
                "total_cost": res["total_cost"],
                "battery_used": res["battery_used"],
                "nodes_expanded": res["nodes_expanded"],
                "time_ms": round(float(res["time_ms"]), 3),
                "replan_count": res.get("replan_count", 0),
                "collisions": res.get("collisions", 0),
            }
        )

    mission_rows: list[dict[str, Any]] = []
    for algo in MISSION_ALGOS:
        res = run_full_mission(gm, algo)
        sm = res["summary"]
        mission_rows.append(
            {
                "algorithm": res["algorithm"],
                "completed": res["completed"],
                "collected": f"{sm['trash_collected']}/{sm['trash_total']}",
                "total_steps": sm["total_steps"],
                "total_cost": sm["total_cost"],
                "battery_used": sm["total_battery_used"],
                "nodes_expanded": sm["total_nodes_expanded"],
                "dump_trips": sm["dump_trips"],
                "charge_trips": sm["charge_trips"],
                "time_ms": round(float(sm["total_time_ms"]), 3),
                "replan_count": res.get("replan_count", 0),
                "collisions": res.get("collisions", 0),
            }
        )

    single_fields = [
        "algorithm",
        "found",
        "steps",
        "total_cost",
        "battery_used",
        "nodes_expanded",
        "time_ms",
        "replan_count",
        "collisions",
    ]
    mission_fields = [
        "algorithm",
        "completed",
        "collected",
        "total_steps",
        "total_cost",
        "battery_used",
        "nodes_expanded",
        "dump_trips",
        "charge_trips",
        "time_ms",
        "replan_count",
        "collisions",
    ]

    single_csv = out_dir / "benchmark_single.csv"
    mission_csv = out_dir / "benchmark_mission.csv"
    summary_md = out_dir / "benchmark_summary.md"

    _write_csv(single_csv, single_fields, single_rows)
    _write_csv(mission_csv, mission_fields, mission_rows)

    md_lines = [
        f"# Kết quả Benchmark — {gm.name} (`{gm.map_id}`)",
        "",
        f"## 1. Tìm đường đơn mục tiêu (`R1 → {target_id}`)",
        "",
        "| Thuật toán | Tìm thấy | Bước | Chi phí | Pin | Nút mở rộng | Thời gian (ms) | Replan | Va chạm |",
        "| :--- | :-: | -: | -: | -: | -: | -: | -: | -: |",
    ]
    for r in single_rows:
        md_lines.append(
            f"| {r['algorithm']} | {'✓' if r['found'] else '✗'} | {r['steps']} | {r['total_cost']} | "
            f"{r['battery_used']} | {r['nodes_expanded']} | {r['time_ms']} | {r['replan_count']} | {r['collisions']} |"
        )

    md_lines.extend(
        [
            "",
            "## 2. Thu gom toàn bộ khu dân cư (Full Mission)",
            "",
            "| Thuật toán | Hoàn thành | Thu gom | Bước | Chi phí | Pin | Nút | Depot | Sạc | ms | Replan | Va chạm |",
            "| :--- | :-: | :-: | -: | -: | -: | -: | -: | -: | -: | -: | -: |",
        ]
    )
    for r in mission_rows:
        md_lines.append(
            f"| {r['algorithm']} | {'✓' if r['completed'] else '✗'} | {r['collected']} | {r['total_steps']} | "
            f"{r['total_cost']} | {r['battery_used']} | {r['nodes_expanded']} | {r['dump_trips']} | "
            f"{r['charge_trips']} | {r['time_ms']} | {r['replan_count']} | {r['collisions']} |"
        )

    md_text = "\n".join(md_lines) + "\n"
    summary_md.write_text(md_text, encoding="utf-8")

    return {
        "map_id": gm.map_id,
        "single_rows": single_rows,
        "mission_rows": mission_rows,
        "files": {
            "single_csv": str(single_csv),
            "mission_csv": str(mission_csv),
            "summary_md": str(summary_md),
        },
        "markdown": md_text,
    }


def main() -> None:
    report = run_benchmarks()
    print(report["markdown"])
    print("Da xuat file benchmark:")
    for k, v in report["files"].items():
        print(f"  - {k}: {v}")


if __name__ == "__main__":
    main()
