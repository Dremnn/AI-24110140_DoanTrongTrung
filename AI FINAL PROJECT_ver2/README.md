# T6 — Hệ thống Robot Tự động Thu gom Rác trong Khu dân cư (3D AI)

Đồ án môn Trí tuệ nhân tạo — Chủ đề **T6**: mô phỏng hệ thống robot tự động tìm đường, tối ưu thứ tự thu gom rác, phân công đa robot và xử lý môi trường động trên bản đồ khu dân cư 3D.

- **Kiến trúc:** Python stdlib (`ThreadingHTTPServer` + chuẩn OOP `Node` / `Problem` theo giáo trình AIMA) làm backend AI + Three.js (`web3d/`) dựng giao diện 3D trên trình duyệt.
- **Không cần cài thư viện Python/Node ngoài** — chạy trực tiếp bằng `python main.py` hoặc `run.bat`.

---

## 1. Bộ 9 thuật toán theo 6 nhóm

| STT | Nhóm thuật toán | Thuật toán | Vai trò trong bài toán T6 |
| :-: | :--- | :--- | :--- |
| 1 | Uninformed Search | **BFS** (Breadth-First Search) | Tìm đường ít bước nhất khi chưa có thông tin heuristic |
| 2 | Uninformed Search | **UCS** (Uniform-Cost Search) | Tìm đường tổng chi phí địa hình / pin thấp nhất |
| 3 | Informed Search | **Greedy BFS** (Greedy Best-First Search) | Tìm đường nhanh dựa trên heuristic khoảng cách |
| 4 | Informed Search | **A\*** (A-Star Search) | Tìm đường tối ưu theo `f(n) = g(n) + h(n)` |
| 5 | Local Search | **Hill Climbing** (2-opt) | Tối ưu thứ tự ghé thăm các điểm thu gom rác |
| 6 | Local Search | **Simulated Annealing** | Tối ưu lộ trình thu gom toàn cục, tránh cực trị địa phương |
| 7 | Constraint Satisfaction | **Backtracking + MRV + Forward Checking** | Phân công điểm rác cho nhiều robot theo tải trọng, pin, vùng hoạt động |
| 8 | Complex Environment Search | **Online Replanning / LRTA\*** (+ Fog of War) | Điều chỉnh lộ trình khi bản đồ chưa biết hết hoặc có vật cản phát sinh |
| 9 | Adversarial Search | **Minimax + Alpha-Beta Pruning** | Tránh va chạm / xử lý xung đột với tác nhân cản trở (người đi bộ, xe cộ) |

---

## 2. Cấu trúc thư mục

```text
AI FINAL PROJECT/
├── main.py                     # Local HTTP Server + REST API + tự mở trình duyệt
├── run.bat                     # Chạy nhanh trên Windows
├── README.md                   # Tài liệu tổng quan dự án
├── core/                       # Cấu trúc Node/Problem (AIMA) & mô hình môi trường T6
├── algorithms/                 # 9 thuật toán chia theo đúng 6 nhóm
│   ├── uninformed/             # bfs.py, ucs.py
│   ├── informed/               # greedy.py, astar.py
│   ├── local_search/           # hill_climbing.py, simulated_annealing.py
│   ├── csp/                    # backtracking_csp.py
│   ├── complex_env/            # online_replan.py
│   └── adversarial/            # alpha_beta.py
├── simulation/                 # Bộ điều phối 4 tầng & script benchmark
├── maps/                       # Các kịch bản bản đồ khu dân cư (JSON)
├── tests/                      # Unit test độc lập bằng Python
└── web3d/                      # Giao diện 3D Three.js + bảng điều khiển
```

---

## 3. Hướng dẫn chạy

- **Cách 1 (Windows):** Nhấn đúp vào `run.bat`.
- **Cách 2 (Terminal):**
  ```bash
  cd "d:\UTE\AI\AI FINAL PROJECT"
  python main.py
  ```
