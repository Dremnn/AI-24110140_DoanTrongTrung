# AI Search Lab — 8-Puzzle & Vacuum World 3D

Ứng dụng mô phỏng các thuật toán tìm kiếm trong Trí tuệ nhân tạo (AI) với giao diện đồ họa 3D trên trình duyệt web, sử dụng **Python** làm máy chủ cục bộ và **Three.js** để hiển thị 3D.

---

## 1. Thuật toán hỗ trợ

| STT | Thuật toán | Mô tả ngắn |
| :-: | :--- | :--- |
| 1 | **BFS** | Tìm kiếm theo chiều rộng (Breadth-First Search) |
| 2 | **DFS** | Tìm kiếm theo chiều sâu (Depth-First Search) |
| 3 | **DLS** | Tìm kiếm theo chiều sâu có giới hạn (Depth-Limited Search) |
| 4 | **IDS** | Tìm kiếm sâu dần lặp lại (Iterative Deepening Search) |
| 5 | **UCS** | Tìm kiếm chi phí đồng nhất (Uniform Cost Search) |
| 6 | **Greedy BFS** | Tìm kiếm tham lam theo heuristic `h(n)` |
| 7 | **A\*** | Tìm kiếm tối ưu theo `f(n) = g(n) + h(n)` |

> **Quy ước chi phí (UCS):**
> • **8-Puzzle:** Lên / Xuống = `1` • Trái / Phải = `2`
> • **Vacuum World:** Hút bụi (`Suck`) = `2` • Di chuyển (`Left` / `Right`) = `1`

---

## 2. Hai trò chơi trong ứng dụng

### • 8-Puzzle 3D
- Bảng `3x3` các khối số 3D với hiệu ứng văng ra và đập vào ô đích khi di chuyển.
- Cho phép chọn số bước trộn, chỉnh giới hạn độ sâu (cho `DFS` / `DLS` / `IDS`), xem trước trạng thái ban đầu và lịch sử từng bước giải.

### • Vacuum World 3D
- Mô hình ngôi nhà **Mystery Shack (Gravity Falls)** hình chữ L gồm 2 phòng thông nhau (`Phòng A` và `Phòng B`), có nội thất Gift Shop cùng ngoại cảnh sân cỏ, đường đất.
- Robot hút bụi tự động di chuyển và làm sạch theo thuật toán đã chọn.
- Hỗ trợ chọn ưu tiên hành động (`Suck` trước hoặc `Left / Right` trước) và bật/tắt chế độ **Xem mặt tiền / Mở bên trong**.

---

## 3. Yêu cầu & Hướng dẫn chạy

**Yêu cầu hệ thống:**
• **Python 3** (không cần cài thêm thư viện ngoài).
• Trình duyệt web hiện đại có kết nối internet để tải **Three.js**.

**Cách chạy:**
• **Cách 1:** Nhấn đúp chuột vào file `run.bat`.
• **Cách 2:** Mở terminal tại thư mục `HW games` và chạy:

```bash
python main.py
```

Trình duyệt sẽ tự động mở giao diện chọn trò chơi.

---

## 4. Cấu trúc thư mục

```text
HW games/
├── main.py                → Máy chủ web cục bộ và API giải thuật toán
├── run.bat                → File chạy nhanh trên Windows
├── README.md              → Tài liệu hướng dẫn
├── puzzle8/
│   └── solver.py          → Cài đặt thuật toán cho 8-Puzzle
├── vacuum/
│   └── solver.py          → Cài đặt thuật toán cho Vacuum World
└── web3d/
    ├── index.html         → Giao diện trang web chính
    ├── style.css          → Định dạng giao diện
    ├── app.js             → Điều khiển, lịch sử và so sánh thuật toán
    ├── scene_puzzle8.js   → Cảnh 3D trò chơi 8-Puzzle
    └── scene_vacuum.js    → Cảnh 3D ngôi nhà Mystery Shack
```

---

## 5. Thao tác cơ bản

- **Giữ và kéo chuột:** Xoay góc nhìn `360°`.
- **Cuộn con lăn chuột:** Phóng to / thu nhỏ.
- **Click ô số / phòng A, B:** Đổi trạng thái thủ công.
- **Nút `Menu` hoặc phím `ESC`:** Quay lại màn hình chọn trò chơi.
