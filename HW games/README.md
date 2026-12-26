# AI Search Lab 3D — 8-Puzzle, Vacuum World & CSP Solver

Ứng dụng mô phỏng trực quan các thuật toán tìm kiếm và giải bài toán thỏa mãn ràng buộc (CSP) trong Trí tuệ nhân tạo (AI), sử dụng **Python** làm máy chủ cục bộ và **Three.js / SVG** để hiển thị trên trình duyệt web.

---

## 1. Các chế độ & thuật toán hỗ trợ

### • 8-Puzzle 3D (12 thuật toán)

| Nhóm | Thuật toán | Mô tả ngắn |
| :--- | :--- | :--- |
| Tìm kiếm không thông tin | **BFS** | Tìm kiếm theo chiều rộng (Queue) — ít bước nhất |
| | **DFS** | Tìm kiếm theo chiều sâu (Stack) có giới hạn độ sâu |
| | **DLS** | Tìm kiếm chiều sâu có giới hạn cố định (`lim`) |
| | **IDS** | Tìm kiếm sâu dần lặp lại |
| | **UCS** | Tìm kiếm chi phí đồng nhất (Lên/Xuống = `1`, Trái/Phải = `2`) |
| Tìm kiếm có thông tin | **Greedy BFS** | Tham lam theo heuristic `h(n)` |
| | **A\*** | Tối ưu theo `f(n) = g(n) + h(n)` |
| | **RBFS** | Recursive Best-First Search — tiết kiệm bộ nhớ với `f_limit` |
| Tìm kiếm cục bộ & bất định | **Hill Climbing** | Leo đồi theo số ô sai vị trí |
| | **Simulated Annealing** | Luyện kim với lịch giảm nhiệt `T = T * alpha` |
| | **Local Beam** | Giữ `k` trạng thái tốt nhất ở mỗi bước (`k-NS`) |
| | **AND-OR Search** | Tìm kiếm cây AND-OR trong môi trường bất định (nhánh `Loop`) |

---

### • Vacuum World 3D (14 thuật toán)

Mô hình ngôi nhà **Mystery Shack (Gravity Falls)** hình chữ L gồm 2 phòng thông nhau (`Phòng A` và `Phòng B`), có nội thất Gift Shop, ngoại cảnh sân cỏ, đường đất và nút **Xem mặt tiền / Mở bên trong**.

- Bao gồm đầy đủ **12 thuật toán** như 8-Puzzle (quy ước chi phí `UCS`: Hút bụi `Suck` = `2`, Di chuyển `Left / Right` = `1`).
- Bổ sung thêm **2 thuật toán tìm kiếm trạng thái niềm tin (Belief-State Search):**
  • **Sensorless BFS:** Môi trường không cảm biến, khởi tạo `B0` gồm đủ 8 trạng thái có thể, tìm chuỗi hành động làm sạch mọi trạng thái.
  • **Partial Obs DFS:** Môi trường quan sát một phần, tìm kiếm DFS trên tập niềm tin `B0` phù hợp với cảm nhận ban đầu.

---

### • CSP Solver (3 thuật toán)

| Thuật toán | Bài toán mô phỏng | Mô tả ngắn |
| :--- | :--- | :--- |
| **Backtracking** | Tô màu bản đồ Úc (`WA, NT, SA, Q, NSW, V, T`) | Gán màu `{R, G, B}` và quay lui khi xung đột |
| **Forward Checking** | Tô màu bản đồ Úc | Tỉa miền giá trị các biến kề ngay sau mỗi phép gán |
| **AC-3** | Bài toán ràng buộc cung (`A, B, K` và `A, B, C`) | Lan truyền ràng buộc cung và thu gọn miền `D(...)` theo hàng đợi `Q` |

---

## 2. Yêu cầu & Hướng dẫn chạy

**Yêu cầu hệ thống:**
• **Python 3** (chỉ dùng thư viện chuẩn, không cần cài thêm gói Python bên ngoài).
• Trình duyệt web hiện đại có kết nối internet để tải **Three.js**.

**Cách chạy:**
• **Cách 1:** Nhấn đúp chuột vào file `run.bat`.
• **Cách 2:** Mở terminal tại thư mục `HW games` và chạy:

```bash
python main.py
```

Trình duyệt sẽ tự động mở màn hình Menu chọn chế độ.

---

## 3. Cấu trúc thư mục

```text
HW games/
├── main.py                → Máy chủ web cục bộ và API giải thuật toán
├── run.bat                → File chạy nhanh trên Windows
├── README.md              → Tài liệu hướng dẫn
├── puzzle8/
│   └── solver.py          → 12 thuật toán tìm kiếm cho 8-Puzzle
├── vacuum/
│   └── solver.py          → 14 thuật toán tìm kiếm cho Vacuum World
├── csp/
│   └── solver.py          → Backtracking, Forward Checking và AC-3
└── web3d/
    ├── index.html         → Giao diện trang web chính
    ├── style.css          → Định dạng giao diện
    ├── app.js             → Điều khiển, lịch sử, so sánh thuật toán & hiển thị CSP
    ├── scene_puzzle8.js   → Cảnh 3D trò chơi 8-Puzzle
    └── scene_vacuum.js    → Cảnh 3D ngôi nhà Mystery Shack (Gravity Falls)
```

---

## 4. Thao tác cơ bản

- **Giữ và kéo chuột:** Xoay góc nhìn `360°` (chế độ 3D).
- **Cuộn con lăn chuột:** Phóng to / thu nhỏ.
- **Click ô số / phòng A, B:** Đổi trạng thái ban đầu thủ công.
- **Tùy chỉnh tham số:** Chọn giới hạn sâu (`DFS / DLS / IDS`), số bước trộn, số nhánh `k` (`Local Beam`), hệ số `alpha` (`Simulated Annealing`), thứ tự ưu tiên (`Vacuum`), hoặc bài mẫu (`AC-3`).
- **Nút `Menu` hoặc phím `ESC`:** Quay lại màn hình chọn chế độ.
