import { Puzzle8Scene3D } from "/scene_puzzle8.js";
import { VacuumScene3D } from "/scene_vacuum.js";

const GOAL_P8 = [1, 2, 3, 4, 5, 6, 7, 8, 0];

const ALGO_BY_VIEW = {
  PUZZLE8: [
    "BFS",
    "DFS",
    "DLS",
    "IDS",
    "UCS",
    "Greedy BFS",
    "A*",
    "RBFS",
    "Hill Climbing",
    "Simulated Annealing",
    "Local Beam",
    "AND-OR Search",
  ],
  VACUUM: [
    "BFS",
    "DFS",
    "DLS",
    "IDS",
    "UCS",
    "Greedy BFS",
    "A*",
    "RBFS",
    "Hill Climbing",
    "Simulated Annealing",
    "Local Beam",
    "AND-OR Search",
    "Sensorless BFS",
    "Partial Obs DFS",
  ],
  CSP: ["Backtracking", "Forward Checking", "AC-3"],
};

const ALGO_THEME = {
  BFS: { color: "#38bdf8", bg: "#0f263a" },
  DFS: { color: "#a855f7", bg: "#2a1642" },
  DLS: { color: "#f472b6", bg: "#3a162c" },
  IDS: { color: "#fb923c", bg: "#3a2010" },
  UCS: { color: "#facc15", bg: "#3a300e" },
  "Greedy BFS": { color: "#2dd4bf", bg: "#0e302e" },
  "A*": { color: "#60a5fa", bg: "#142644" },
  RBFS: { color: "#818cf8", bg: "#1b1e42" },
  "Hill Climbing": { color: "#fb7185", bg: "#3b1420" },
  "Simulated Annealing": { color: "#f59e0b", bg: "#38240a" },
  "Local Beam": { color: "#22d3ee", bg: "#0b2d36" },
  "AND-OR Search": { color: "#c084fc", bg: "#2e1745" },
  "Sensorless BFS": { color: "#34d399", bg: "#0e2e24" },
  "Partial Obs DFS": { color: "#a3e635", bg: "#21300c" },
  Backtracking: { color: "#a855f7", bg: "#2a1642" },
  "Forward Checking": { color: "#38bdf8", bg: "#0f263a" },
  "AC-3": { color: "#34d399", bg: "#0e2e24" },
};

const ALGO_TIPS = {
  puzzle8: {
    BFS: "Queue (FIFO) • Ít bước nhất",
    DFS: "Stack (LIFO) • Theo nhánh sâu",
    DLS: "DFS giới hạn độ sâu (lim)",
    IDS: "Lặp sâu dần • Tối ưu số bước",
    UCS: "Cost: U/D=1, L/R=2",
    "Greedy BFS": "Heuristic h(n) • Nhanh nhất",
    "A*": "f(n)=g(n)+h(n) • Tối ưu Cost",
    RBFS: "Recursive Best-First • Tiết kiệm bộ nhớ",
    "Hill Climbing": "Leo đồi (số ô sai vị trí)",
    "Simulated Annealing": "Luyện kim T = T * alpha",
    "Local Beam": "Giữ k trạng thái tốt nhất (k-NS)",
    "AND-OR Search": "Tìm kiếm bất định (nhánh Loop)",
  },
  vacuum: {
    BFS: "Queue (FIFO) • Ít bước nhất",
    DFS: "Stack (LIFO) • Theo nhánh sâu",
    DLS: "DFS giới hạn sâu (lim)",
    IDS: "Lặp sâu dần • Tối ưu bước",
    UCS: "Cost: Suck=2, L/R=1",
    "Greedy BFS": "Heuristic h(n) • Nhanh nhất",
    "A*": "f(n)=g(n)+h(n) • Tối ưu Cost",
    RBFS: "Recursive Best-First • Tiết kiệm bộ nhớ",
    "Hill Climbing": "Leo đồi theo trạng thái sạch",
    "Simulated Annealing": "Luyện kim Value = clean room",
    "Local Beam": "Giữ k trạng thái tốt nhất (k-NS)",
    "AND-OR Search": "Erratic Vacuum • Kế hoạch điều kiện",
    "Sensorless BFS": "Không cảm biến • B0 = 8 trạng thái",
    "Partial Obs DFS": "Quan sát 1 phần • Belief DFS",
  },
  csp: {
    Backtracking: "Tô màu bản đồ Úc • Quay lui khi xung đột",
    "Forward Checking": "Tỉa miền giá trị các biến kề",
    "AC-3": "Lan truyền ràng buộc cung (Arc Consistency)",
  },
};

const AUS_LAYOUT = {
  WA: { x: 105, y: 155 },
  NT: { x: 245, y: 95 },
  SA: { x: 255, y: 205 },
  Q: { x: 400, y: 108 },
  NSW: { x: 425, y: 208 },
  V: { x: 375, y: 278 },
  T: { x: 425, y: 318 },
};
const AUS_EDGES = [
  ["WA", "NT"],
  ["WA", "SA"],
  ["NT", "SA"],
  ["NT", "Q"],
  ["SA", "Q"],
  ["SA", "NSW"],
  ["SA", "V"],
  ["Q", "NSW"],
  ["NSW", "V"],
];
const COLOR_HEX = { R: "#dc2626", G: "#16a34a", B: "#2563eb" };

const $ = (id) => document.getElementById(id);

function fmtNodes(n) {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function emptyCache(list = []) {
  const obj = {};
  for (const k of list) obj[k] = null;
  return obj;
}

class SearchLabApp {
  constructor() {
    this.view = "MENU"; // "MENU" | "PUZZLE8" | "VACUUM" | "CSP"
    this.algo = "BFS";
    this.mode = "idle"; // "idle" | "search" | "solve" | "csp_play" | "done"
    this.paused = false;

    // 8-Puzzle state
    this.p8Start = [1, 2, 3, 4, 5, 6, 0, 7, 8];
    this.p8DepthLimit = 25;
    this.p8DlsLimit = 2;
    this.p8IdsMax = 30;
    this.p8ShuffleN = 14;

    // Vacuum state
    this.vacStart = [0, 1, 1];
    this.vacPriority = "suck_first";
    this.vacDlsLimit = 2;
    this.vacShellClosed = false;

    // Shared Local Beam & SA params
    this.beamK = 2;
    this.saAlpha = 0.9;

    // CSP state
    this.cspPreset = "abk";
    this.cspStepIdx = 0;

    this.compareCache = emptyCache();
    this.scene3d = null;
    this.result = null;
    this.frameIdx = 0;
    this.solIdx = 0;
    this.accum = 0;
    this.stepElapsed = 0;
    this.lastTime = performance.now();

    this._buildDropdownOptions();
    this._bindEvents();
    this._renderMiniGoal();
    this._tickLoop();
  }

  _currentAlgos() {
    return ALGO_BY_VIEW[this.view] || ALGO_BY_VIEW.PUZZLE8;
  }

  _buildDropdownOptions() {
    const menu = $("algo-dropdown-menu");
    menu.innerHTML = "";
    for (const opt of this._currentAlgos()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dropdown-item";
      btn.dataset.algo = opt;
      const th = ALGO_THEME[opt] || ALGO_THEME.BFS;
      btn.innerHTML = `<span class="dot" style="background:${th.color}"></span><span>${opt}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.algo = opt;
        this._closeDropdown();
        if (this.view === "CSP") {
          this._resetRun(false);
        } else {
          this._syncControls();
          this._renderCompare();
        }
      });
      menu.appendChild(btn);
    }
  }

  _toggleDropdown() {
    if (this._isBusy()) return;
    const dd = $("algo-dropdown");
    const menu = $("algo-dropdown-menu");
    const open = menu.classList.contains("hidden");
    dd.classList.toggle("open", open);
    menu.classList.toggle("hidden", !open);
    $("algo-dropdown-btn").setAttribute("aria-expanded", String(open));
  }

  _closeDropdown() {
    $("algo-dropdown").classList.remove("open");
    $("algo-dropdown-menu").classList.add("hidden");
    $("algo-dropdown-btn").setAttribute("aria-expanded", "false");
  }

  _isDropdownOpen() {
    return !$("algo-dropdown-menu").classList.contains("hidden");
  }

  _bindEvents() {
    $("card-puzzle8").addEventListener("click", () => this.openGame("PUZZLE8"));
    $("card-vacuum").addEventListener("click", () => this.openGame("VACUUM"));
    $("card-csp").addEventListener("click", () => this.openGame("CSP"));
    $("btn-play-p8").addEventListener("click", (e) => {
      e.stopPropagation();
      this.openGame("PUZZLE8");
    });
    $("btn-play-vac").addEventListener("click", (e) => {
      e.stopPropagation();
      this.openGame("VACUUM");
    });
    $("btn-play-csp").addEventListener("click", (e) => {
      e.stopPropagation();
      this.openGame("CSP");
    });

    $("btn-back-menu").addEventListener("click", () => this.returnToMenu());
    $("btn-reset-cam").addEventListener("click", () => this.scene3d?.resetCamera());
    $("btn-toggle-shell").addEventListener("click", () => {
      if (this.view !== "VACUUM") return;
      this.vacShellClosed = !this.vacShellClosed;
      this.scene3d?.setFrontShellVisible(this.vacShellClosed);
      $("btn-toggle-shell").textContent = this.vacShellClosed ? "🏠 Mở bên trong" : "🏠 Xem mặt tiền";
    });

    $("algo-dropdown-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      this._toggleDropdown();
    });
    document.addEventListener("click", (e) => {
      if (this._isDropdownOpen() && !$("algo-dropdown").contains(e.target)) {
        this._closeDropdown();
      }
    });

    // 8-Puzzle steppers
    $("btn-lim-minus").addEventListener("click", () => this._adjustP8Limit(-1));
    $("btn-lim-plus").addEventListener("click", () => this._adjustP8Limit(1));
    $("btn-sh-minus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.p8ShuffleN = Math.max(2, this.p8ShuffleN - 1);
      this._syncControls();
    });
    $("btn-sh-plus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.p8ShuffleN = Math.min(35, this.p8ShuffleN + 1);
      this._syncControls();
    });

    // Vacuum controls
    $("btn-prio-suck").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.vacPriority = "suck_first";
      this._resetRun(true);
    });
    $("btn-prio-move").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.vacPriority = "move_first";
      this._resetRun(true);
    });
    $("btn-vlim-minus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.vacDlsLimit = Math.max(1, this.vacDlsLimit - 1);
      this._syncControls();
      this._renderCompare();
    });
    $("btn-vlim-plus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.vacDlsLimit = Math.min(10, this.vacDlsLimit + 1);
      this._syncControls();
      this._renderCompare();
    });

    // Local Beam (k) & SA (alpha) steppers
    $("btn-beam-minus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.beamK = Math.max(2, this.beamK - 1);
      this._syncControls();
    });
    $("btn-beam-plus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.beamK = Math.min(6, this.beamK + 1);
      this._syncControls();
    });
    $("btn-sa-minus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.saAlpha = Math.max(0.1, Math.round((this.saAlpha - 0.05) * 100) / 100);
      this._syncControls();
    });
    $("btn-sa-plus").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.saAlpha = Math.min(0.99, Math.round((this.saAlpha + 0.05) * 100) / 100);
      this._syncControls();
    });

    // CSP preset controls
    $("btn-preset-abk").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.cspPreset = "abk";
      this._resetRun(false);
    });
    $("btn-preset-abc").addEventListener("click", () => {
      if (this._isBusy()) return;
      this.cspPreset = "abc";
      this._resetRun(false);
    });

    // Speed slider
    $("speed-slider").addEventListener("input", () => {
      $("speed-val").textContent = `${$("speed-slider").value}%`;
    });

    // Action buttons
    $("btn-p8-shuffle").addEventListener("click", () => this._shuffleP8());
    $("btn-vac-random").addEventListener("click", () => this._randomVac());
    $("btn-vac-swap").addEventListener("click", () => this._swapVacRobot());
    $("btn-run").addEventListener("click", () => this._startRun());
    $("btn-pause").addEventListener("click", () => {
      if (!this._isBusy()) return;
      this.paused = !this.paused;
      this._syncControls();
    });
    $("btn-reset").addEventListener("click", () => this._resetRun(false));

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.view !== "MENU") {
        if (this._isDropdownOpen()) {
          this._closeDropdown();
        } else {
          this.returnToMenu();
        }
      }
    });
  }

  _isBusy() {
    return this.mode === "search" || this.mode === "solve" || this.mode === "csp_play";
  }

  _adjustP8Limit(delta) {
    if (this._isBusy()) return;
    if (this.algo === "DLS") {
      this.p8DlsLimit = Math.max(1, Math.min(30, this.p8DlsLimit + delta));
    } else if (this.algo === "IDS") {
      this.p8IdsMax = Math.max(2, Math.min(50, this.p8IdsMax + delta));
    } else if (this.algo === "DFS") {
      this.p8DepthLimit = Math.max(5, Math.min(60, this.p8DepthLimit + delta));
    }
    this._syncControls();
    this._renderCompare();
  }

  async openGame(target) {
    this._disposeScene();
    this.view = target;
    this.algo = ALGO_BY_VIEW[target][0];
    this.compareCache = emptyCache(ALGO_BY_VIEW[target]);
    this._buildDropdownOptions();
    this._closeDropdown();

    $("menu-view").classList.add("hidden");
    $("game-view").classList.remove("hidden");

    const isP8 = target === "PUZZLE8";
    const isVac = target === "VACUUM";
    const isCsp = target === "CSP";

    $("game-title").textContent = isP8 ? "8-PUZZLE" : isVac ? "VACUUM" : "CSP LAB";
    $("game-title").style.color = isP8 ? "var(--amber)" : isVac ? "var(--green)" : "var(--purple)";

    $("p8-controls").classList.toggle("hidden", !isP8);
    $("vac-controls").classList.toggle("hidden", !isVac);
    $("csp-controls").classList.toggle("hidden", !isCsp);

    $("btn-p8-shuffle").classList.toggle("hidden", !isP8);
    $("btn-vac-random").classList.toggle("hidden", !isVac);
    $("btn-vac-swap").classList.toggle("hidden", !isVac);

    $("p8-preview-card").classList.toggle("hidden", !isP8);
    $("vac-tip-card").classList.toggle("hidden", !isVac);
    $("csp-info-card").classList.toggle("hidden", !isCsp);

    $("three-container").classList.toggle("hidden", isCsp);
    $("csp-stage").classList.toggle("hidden", !isCsp);
    $("btn-reset-cam").classList.toggle("hidden", isCsp);
    $("btn-toggle-shell").classList.toggle("hidden", !isVac);
    $("hint-pill").textContent = isCsp
      ? "CSP Visualizer • Backtracking • Forward Checking • AC-3"
      : "Kéo xoay 360° • Cuộn zoom • Click tương tác";

    this.vacShellClosed = false;
    $("btn-toggle-shell").textContent = "🏠 Xem mặt tiền";

    const container = $("three-container");
    container.innerHTML = "";
    try {
      if (isP8) {
        this.scene3d = new Puzzle8Scene3D(container, {
          onTileClick: (r, c) => this._onP8TileClick(r, c),
        });
        await this._shuffleP8();
      } else if (isVac) {
        this.scene3d = new VacuumScene3D(container, {
          onRoomClick: (roomIdx) => this._onVacRoomClick(roomIdx),
        });
        this.vacStart = [0, 1, 1];
        this._resetRun(true);
      } else {
        this._resetRun(true);
      }
    } catch (err) {
      console.error("Failed to initialize scene:", err);
    }
  }

  returnToMenu() {
    this._closeDropdown();
    this._disposeScene();
    this.view = "MENU";
    this.mode = "idle";
    $("game-view").classList.add("hidden");
    $("menu-view").classList.remove("hidden");
  }

  _disposeScene() {
    if (this.scene3d) {
      this.scene3d.dispose();
      this.scene3d = null;
    }
  }

  async _postJson(url, body) {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    return data;
  }

  async _shuffleP8() {
    if (this._isBusy()) return;
    try {
      const data = await this._postJson("/api/puzzle8/shuffle", { n_moves: this.p8ShuffleN });
      this.p8Start = data.state;
      this._resetRun(true);
    } catch (err) {
      console.error(err);
    }
  }

  _onP8TileClick(r, c) {
    if (this._isBusy() || this.view !== "PUZZLE8") return;
    const idx = r * 3 + c;
    const z = this.p8Start.indexOf(0);
    const zr = Math.floor(z / 3);
    const zc = z % 3;
    if (Math.abs(zr - r) + Math.abs(zc - c) === 1) {
      const next = [...this.p8Start];
      [next[z], next[idx]] = [next[idx], next[z]];
      this.p8Start = next;
      this._resetRun(true);
      this.scene3d?.setState(next, true, 0.42);
    }
  }

  _randomVac() {
    if (this._isBusy()) return;
    const pos = Math.random() < 0.5 ? 0 : 1;
    let da = Math.random() < 0.5 ? 0 : 1;
    let db = Math.random() < 0.5 ? 0 : 1;
    if (da === 0 && db === 0) {
      da = Math.random() < 0.5 ? 0 : 1;
      db = 1;
    }
    this.vacStart = [pos, da, db];
    this._resetRun(true);
  }

  _swapVacRobot() {
    if (this._isBusy()) return;
    this.vacStart = [1 - this.vacStart[0], this.vacStart[1], this.vacStart[2]];
    this._resetRun(true);
  }

  _onVacRoomClick(roomIdx) {
    if (this._isBusy() || this.view !== "VACUUM") return;
    const next = [...this.vacStart];
    next[1 + roomIdx] = 1 - next[1 + roomIdx];
    this.vacStart = next;
    this._resetRun(true);
  }

  _resetRun(clearCache = false) {
    this.mode = "idle";
    this.paused = false;
    this.result = null;
    this.frameIdx = 0;
    this.solIdx = 0;
    this.cspStepIdx = 0;
    this.accum = 0;
    this.stepElapsed = 0;

    if (clearCache) {
      this.compareCache = emptyCache(this._currentAlgos());
    }

    $("log-list").innerHTML = "";
    if (this.view === "PUZZLE8") {
      this.scene3d?.setState(this.p8Start, false);
      this._renderMiniStart();
    } else if (this.view === "VACUUM") {
      this.scene3d?.setState(this.vacStart);
    } else if (this.view === "CSP") {
      this._renderCspStage(null);
    }
    this._syncControls();
    this._renderStats();
    this._renderCompare();
  }

  async _startRun() {
    if (this._isBusy()) return;
    this._closeDropdown();
    this._resetRun(false);

    try {
      if (this.view === "PUZZLE8") {
        this.result = await this._postJson("/api/puzzle8/solve", {
          state: this.p8Start,
          algo: this.algo,
          depth_limit: this.p8DepthLimit,
          dls_limit: this.p8DlsLimit,
          ids_max_depth: this.p8IdsMax,
          beam_k: this.beamK,
          sa_alpha: this.saAlpha,
        });
        this.compareCache[this.algo] = this.result;
        this.mode = "search";
        const costTxt = this.result.found ? ` • Cost: ${this.result.total_cost}` : "";
        this._appendLog(`Duyệt ${this.algo}`, `${this.result.expanded_count} node${costTxt}`, null, "banner");
      } else if (this.view === "VACUUM") {
        this.result = await this._postJson("/api/vacuum/solve", {
          state: this.vacStart,
          algo: this.algo,
          priority_mode: this.vacPriority,
          dls_limit: this.vacDlsLimit,
          beam_k: this.beamK,
          sa_alpha: this.saAlpha,
        });
        this.compareCache[this.algo] = this.result;
        this.mode = "search";
        const costTxt = this.result.found ? ` • Cost: ${this.result.total_cost}` : "";
        this._appendLog(`Duyệt ${this.algo}`, `${this.result.expanded_count} node${costTxt}`, null, "banner");
      } else if (this.view === "CSP") {
        this.result = await this._postJson("/api/csp/solve", {
          algo: this.algo,
          preset: this.cspPreset,
        });
        this.compareCache[this.algo] = this.result;
        this.mode = "csp_play";
        this.cspStepIdx = 0;
        this._appendLog(`Bắt đầu ${this.algo}`, `${this.result.steps.length} bước xử lý`, null, "banner");
      }

      this._syncControls();
      this._renderStats();
      this._renderCompare();
    } catch (err) {
      console.error(err);
    }
  }

  _syncControls() {
    const busy = this._isBusy();
    const th = ALGO_THEME[this.algo] || ALGO_THEME.BFS;

    $("algo-dropdown-btn").disabled = busy;
    $("algo-dot").style.background = th.color;
    $("algo-label").textContent = this.algo;
    $("algo-label").style.color = th.color;

    const tipGroup = this.view === "PUZZLE8" ? ALGO_TIPS.puzzle8 : this.view === "VACUUM" ? ALGO_TIPS.vacuum : ALGO_TIPS.csp;
    $("algo-tip").textContent = tipGroup[this.algo] || "";
    $("algo-tip").style.color = th.color;

    for (const item of $("algo-dropdown-menu").children) {
      const opt = item.dataset.algo;
      const optTh = ALGO_THEME[opt] || ALGO_THEME.BFS;
      const sel = opt === this.algo;
      item.classList.toggle("selected", sel);
      item.style.background = sel ? optTh.bg : "";
      item.style.borderColor = sel ? optTh.color : "transparent";
      item.style.color = sel ? optTh.color : "";
    }

    $("beam-row").classList.toggle("hidden", this.view === "CSP" || this.algo !== "Local Beam");
    $("sa-row").classList.toggle("hidden", this.view === "CSP" || this.algo !== "Simulated Annealing");
    $("beam-value").textContent = String(this.beamK);
    $("sa-value").textContent = this.saAlpha.toFixed(2);
    $("btn-beam-minus").disabled = busy;
    $("btn-beam-plus").disabled = busy;
    $("btn-sa-minus").disabled = busy;
    $("btn-sa-plus").disabled = busy;

    if (this.view === "PUZZLE8") {
      const hasLim = this.algo === "DFS" || this.algo === "DLS" || this.algo === "IDS";
      $("btn-lim-minus").disabled = busy || !hasLim;
      $("btn-lim-plus").disabled = busy || !hasLim;
      $("btn-sh-minus").disabled = busy;
      $("btn-sh-plus").disabled = busy;
      $("sh-value").textContent = String(this.p8ShuffleN);

      if (this.algo === "DLS") {
        $("lim-label").textContent = "Giới hạn (DLS):";
        $("lim-value").textContent = String(this.p8DlsLimit);
        $("lim-value").style.color = ALGO_THEME.DLS.color;
      } else if (this.algo === "IDS") {
        $("lim-label").textContent = "Max depth (IDS):";
        $("lim-value").textContent = String(this.p8IdsMax);
        $("lim-value").style.color = ALGO_THEME.IDS.color;
      } else if (this.algo === "DFS") {
        $("lim-label").textContent = "Giới hạn (DFS):";
        $("lim-value").textContent = String(this.p8DepthLimit);
        $("lim-value").style.color = ALGO_THEME.DFS.color;
      } else {
        $("lim-label").textContent = "Giới hạn sâu:";
        $("lim-value").textContent = "—";
        $("lim-value").style.color = "var(--muted)";
      }
    } else if (this.view === "VACUUM") {
      $("btn-prio-suck").disabled = busy;
      $("btn-prio-move").disabled = busy;
      $("btn-prio-suck").classList.toggle("active", this.vacPriority === "suck_first");
      $("btn-prio-move").classList.toggle("active", this.vacPriority === "move_first");
      $("vac-lim-row").classList.toggle("hidden", this.algo !== "DLS");
      $("vlim-value").textContent = String(this.vacDlsLimit);
      $("btn-vlim-minus").disabled = busy;
      $("btn-vlim-plus").disabled = busy;
    } else if (this.view === "CSP") {
      const isAc3 = this.algo === "AC-3";
      $("csp-preset-row").classList.toggle("hidden", !isAc3);
      $("btn-preset-abk").disabled = busy;
      $("btn-preset-abc").disabled = busy;
      $("btn-preset-abk").classList.toggle("active", this.cspPreset === "abk");
      $("btn-preset-abc").classList.toggle("active", this.cspPreset === "abc");
      if (!isAc3) {
        $("csp-info-text").textContent = "X = {WA, NT, SA, Q, NSW, V, T} • D = {R, G, B}";
      } else if (this.cspPreset === "abk") {
        $("csp-info-text").textContent = "X = {A, B, K} • C = {A < B, B < K, A != K}";
      } else {
        $("csp-info-text").textContent = "X = {A, B, C} • D = {1..5} • C = {A < B, B < C}";
      }
    }

    $("btn-p8-shuffle").disabled = busy;
    $("btn-vac-random").disabled = busy;
    $("btn-vac-swap").disabled = busy;
    $("btn-run").disabled = busy;
    $("btn-pause").disabled = !busy;
    $("btn-pause").textContent = this.paused ? "Tiếp tục" : "Tạm dừng";
  }

  _renderMiniGrid(container, state, isGoal = false) {
    container.innerHTML = "";
    container.classList.toggle("goal", isGoal);
    for (let i = 0; i < 9; i++) {
      const v = state[i];
      const cell = document.createElement("div");
      cell.className = "mini-cell";
      if (v === 0) {
        cell.classList.add("empty");
      } else {
        cell.textContent = String(v);
        if (GOAL_P8[i] === v) cell.classList.add("ok");
      }
      container.appendChild(cell);
    }
  }

  _renderMiniStart() {
    this._renderMiniGrid($("mini-start"), this.p8Start, false);
  }

  _renderMiniGoal() {
    this._renderMiniGrid($("mini-goal"), GOAL_P8, true);
  }

  _makeLogThumb(state) {
    if (this.view === "PUZZLE8") {
      const g = document.createElement("div");
      g.className = "mini-grid tiny";
      this._renderMiniGrid(g, state, false);
      return g;
    }
    const wrap = document.createElement("div");
    wrap.className = "mini-rooms";
    for (let i = 0; i < 2; i++) {
      const box = document.createElement("div");
      const dirty = state[1 + i] === 1;
      box.className = `mini-room-box${dirty ? " dirty" : ""}`;
      box.textContent = "AB"[i];
      if (state[0] === i) {
        const dot = document.createElement("span");
        dot.className = "bot-dot";
        box.appendChild(dot);
      }
      wrap.appendChild(box);
    }
    return wrap;
  }

  _appendLog(title, sub, state, kind = "normal") {
    const list = $("log-list");
    for (const child of list.children) child.classList.remove("latest");

    const card = document.createElement("div");
    card.className = "log-card";
    if (kind === "banner") card.classList.add("banner");
    else if (kind === "hl") card.classList.add("hl");
    else card.classList.add("latest");

    if (state) card.appendChild(this._makeLogThumb(state));

    const txt = document.createElement("div");
    txt.className = "log-text";
    txt.innerHTML = `<div class="log-title">${title}</div><div class="log-sub">${sub}</div>`;
    card.appendChild(txt);
    list.appendChild(card);

    while (list.children.length > 350) {
      list.removeChild(list.firstChild);
    }
    list.scrollTop = list.scrollHeight;
  }

  _renderCspStage(stepObj) {
    const stage = $("csp-stage");
    const isAc3 = this.algo === "AC-3";
    if (!isAc3) {
      const assign = stepObj ? stepObj.assignment : {};
      const domains = stepObj
        ? stepObj.domains
        : { WA: ["R", "G", "B"], NT: ["R", "G", "B"], SA: ["R", "G", "B"], Q: ["R", "G", "B"], NSW: ["R", "G", "B"], V: ["R", "G", "B"], T: ["R", "G", "B"] };
      const activeVar = stepObj ? stepObj.var : "";

      const lines = AUS_EDGES.map(([u, v]) => {
        const a = AUS_LAYOUT[u];
        const b = AUS_LAYOUT[v];
        return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#475569" stroke-width="3" />`;
      }).join("");

      const nodes = Object.entries(AUS_LAYOUT).map(([name, pos]) => {
        const col = assign[name] ? COLOR_HEX[assign[name]] : "#1e293b";
        const stroke = name === activeVar ? "#fbbf24" : "#cbd5e1";
        const sw = name === activeVar ? 4 : 2;
        return `
          <g>
            <circle cx="${pos.x}" cy="${pos.y}" r="26" fill="${col}" stroke="${stroke}" stroke-width="${sw}" />
            <text x="${pos.x}" y="${pos.y + 5}" fill="#ffffff" font-size="14" font-weight="800" text-anchor="middle">${name}</text>
          </g>
        `;
      }).join("");

      const pills = Object.entries(domains).map(([v, d]) => {
        const c = assign[v] ? ` (${assign[v]})` : "";
        return `<div class="csp-dom-pill"><strong>${v}${c}:</strong> <span>{${d.join(", ") || "∅"}}</span></div>`;
      }).join("");

      stage.innerHTML = `
        <svg class="csp-svg" viewBox="0 0 540 360" aria-label="Australia Map Graph">
          ${lines}
          ${nodes}
        </svg>
        <div class="csp-domains-bar">${pills}</div>
      `;
    } else {
      const vars = this.cspPreset === "abc" ? ["A", "B", "C"] : ["A", "B", "K"];
      const initD = this.cspPreset === "abc"
        ? { A: [1, 2, 3, 4, 5], B: [1, 2, 3, 4, 5], C: [1, 2, 3, 4, 5] }
        : { A: [1, 2, 3], B: [1, 2, 3], K: [2, 3] };
      const domains = stepObj ? stepObj.domains : initD;
      const activeArc = stepObj ? stepObj.arc : [];
      const queueTxt = stepObj
        ? (stepObj.queue.length ? stepObj.queue.map(([a, b]) => `${a}${b}`).join(", ") : "Rỗng (Hoàn tất)")
        : "Khởi tạo";

      const pos = { [vars[0]]: { x: 115, y: 120 }, [vars[1]]: { x: 270, y: 120 }, [vars[2]]: { x: 425, y: 120 } };
      const arcs = this.cspPreset === "abc"
        ? [[vars[0], vars[1], "<"], [vars[1], vars[2], "<"]]
        : [[vars[0], vars[1], "<"], [vars[1], vars[2], "<"], [vars[0], vars[2], "≠"]];

      const lines = arcs.map(([u, v, rel]) => {
        const isAct = (activeArc[0] === u && activeArc[1] === v) || (activeArc[0] === v && activeArc[1] === u);
        const p1 = pos[u];
        const p2 = pos[v];
        const cy = u === vars[0] && v === vars[2] ? 35 : 120;
        const pathD = cy === 35 ? `M ${p1.x} ${p1.y} Q 270 10 ${p2.x} ${p2.y}` : `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
        const lx = (p1.x + p2.x) * 0.5;
        const ly = cy === 35 ? 48 : 108;
        return `
          <path d="${pathD}" fill="none" stroke="${isAct ? "#fbbf24" : "#475569"}" stroke-width="${isAct ? 4 : 3}" />
          <text x="${lx}" y="${ly}" fill="${isAct ? "#fbbf24" : "#94a3b8"}" font-size="14" font-weight="800" text-anchor="middle">${u} ${rel} ${v}</text>
        `;
      }).join("");

      const nodes = vars.map((name) => {
        const p = pos[name];
        const isSrc = activeArc[0] === name;
        return `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="32" fill="#1e293b" stroke="${isSrc ? "#34d399" : "#38bdf8"}" stroke-width="3" />
            <text x="${p.x}" y="${p.y + 6}" fill="#ffffff" font-size="18" font-weight="800" text-anchor="middle">${name}</text>
          </g>
        `;
      }).join("");

      const pills = vars.map((v) => {
        return `<div class="csp-dom-pill"><strong>D(${v}):</strong> <span>{${domains[v].join(", ") || "∅"}}</span></div>`;
      }).join("");

      stage.innerHTML = `
        <svg class="csp-svg" viewBox="0 0 540 200" aria-label="AC-3 Constraint Graph">
          ${lines}
          ${nodes}
        </svg>
        <div class="csp-domains-bar">${pills}</div>
        <div class="csp-queue-pill">Queue Q = { ${queueTxt} }</div>
      `;
    }
  }

  _renderStats() {
    const res = this.result;
    const th = ALGO_THEME[this.algo] || ALGO_THEME.BFS;
    $("stat-algo").textContent = this.algo;
    $("stat-algo").style.color = th.color;

    if (!res) {
      $("stat-expanded").textContent = "—";
      $("stat-steps").textContent = "—";
      $("stat-steps").style.color = "var(--muted)";
      $("stat-cost").textContent = "—";
      $("stat-time").textContent = "—";
      $("vac-plan-row").classList.add("hidden");
      $("vac-plan-text").textContent = "—";
      $("progress-fill").style.width = "0%";
      return;
    }

    if (this.view === "CSP") {
      const total = res.steps.length;
      const shown = this.mode === "csp_play" ? this.cspStepIdx : total;
      $("stat-expanded").textContent = `${shown} / ${total}`;
      $("stat-steps").textContent = res.found ? `${total} bước` : "Thất bại";
      $("stat-steps").style.color = res.found ? "var(--green)" : "var(--red)";
      $("stat-cost").textContent = "—";
      $("stat-time").textContent = `${res.time_ms.toFixed(1)} ms`;
      $("vac-plan-row").classList.add("hidden");
      const ratio = this.mode === "done" ? 1 : shown / Math.max(1, total);
      $("progress-fill").style.width = `${Math.min(100, ratio * 100)}%`;
      $("progress-fill").style.background = this.mode === "done" ? "var(--green)" : th.color;
      return;
    }

    const totalFrames = res.expanded_frames.length;
    const shownNodes = this.mode === "search"
      ? (this.frameIdx > 0 ? res.expanded_frames[Math.min(this.frameIdx - 1, totalFrames - 1)][0] : 0)
      : res.expanded_count;

    $("stat-expanded").textContent = `${shownNodes} / ${res.expanded_count}`;
    $("stat-steps").textContent = res.found ? String(res.actions.length) : "Không thấy";
    $("stat-steps").style.color = res.found ? "var(--green)" : "var(--red)";
    $("stat-cost").textContent = res.found ? String(res.total_cost) : "—";
    $("stat-time").textContent = `${res.time_ms.toFixed(1)} ms`;

    const planText = res.plan_text || (this.view === "VACUUM" && res.found
      ? (res.actions.length ? res.actions.join(" -> ") : "0 bước (Đã sạch)")
      : "");
    $("vac-plan-row").classList.toggle("hidden", !planText);
    if (planText) $("vac-plan-text").textContent = planText;

    let ratio = 0;
    if (this.mode === "done") ratio = 1;
    else if (this.mode === "solve") ratio = this.solIdx / Math.max(1, res.actions.length);
    else if (this.mode === "search" && totalFrames > 0) ratio = this.frameIdx / totalFrames;

    $("progress-fill").style.width = `${Math.min(100, ratio * 100)}%`;
    $("progress-fill").style.background = (this.mode === "solve" || this.mode === "done") ? "var(--green)" : th.color;
  }

  _renderCompare() {
    const grid = $("compare-grid");
    grid.innerHTML = "";
    const algos = this._currentAlgos();
    for (const name of algos) {
      const th = ALGO_THEME[name] || ALGO_THEME.BFS;
      const data = this.compareCache[name];
      const box = document.createElement("div");
      box.className = "cmp-box";
      box.style.background = th.bg;
      box.style.borderColor = th.color;
      box.style.borderWidth = name === this.algo ? "2px" : "1px";

      const rightTxt = data ? `${data.time_ms.toFixed(1)}ms` : "";
      let statHtml = `<div class="cmp-stat" style="color:var(--muted)">—</div>`;
      if (data) {
        if (this.view === "CSP") {
          statHtml = `<div class="cmp-stat" style="color:${data.found ? "var(--green)" : "var(--red)"}">${data.steps.length} bước</div>`;
        } else {
          const nStr = `${fmtNodes(data.expanded_count)}n`;
          if (data.found) {
            statHtml = `<div class="cmp-stat" style="color:var(--green)">${nStr} • ${data.actions.length}b • C:${data.total_cost}</div>`;
          } else {
            statHtml = `<div class="cmp-stat" style="color:var(--red)">${nStr} • Dừng</div>`;
          }
        }
      }
      box.innerHTML = `
        <div class="cmp-top">
          <span class="cmp-name" style="color:${th.color}">${name}</span>
          <span class="cmp-sub">${rightTxt}</span>
        </div>
        ${statHtml}
      `;
      grid.appendChild(box);
    }
  }

  _beginSolveStep(stepIdx) {
    const acts = this.result.actions;
    const path = this.result.path;
    const costs = this.result.action_costs;
    const actName = acts[stepIdx];
    const stepCost = costs[stepIdx];
    let cumCost = 0;
    for (let i = 0; i <= stepIdx; i++) cumCost += costs[i];

    const v = Number($("speed-slider").value);
    if (this.view === "PUZZLE8") {
      const prevSt = path[stepIdx];
      const nextSt = path[stepIdx + 1];
      const movedVal = prevSt[nextSt.indexOf(0)];
      const dur = Math.max(0.22, 0.82 - (v / 100) * 0.56);
      this.scene3d?.setState(nextSt, true, dur * 0.92);
      this._appendLog(
        `Bước ${stepIdx + 1}/${acts.length}: Số ${movedVal}`,
        `${actName} (+${stepCost} | Tổng: ${cumCost})`,
        nextSt,
        "hl"
      );
      return dur;
    } else {
      const fromSt = path[stepIdx];
      const toSt = path[stepIdx + 1];
      const movingRooms = fromSt[0] !== toSt[0];
      const dur = movingRooms
        ? Math.max(0.45, 1.35 - (v / 100) * 0.9)
        : Math.max(0.28, 1.05 - (v / 100) * 0.72);
      this.scene3d?.startStep(fromSt, toSt, actName, dur * 0.92);
      const desc = `Bot:${"AB"[toSt[0]]} | A:${toSt[1] ? "Bẩn" : "Sạch"} B:${toSt[2] ? "Bẩn" : "Sạch"}`;
      this._appendLog(
        `Bước ${stepIdx + 1}: ${actName}`,
        `${desc} (+${stepCost} | Tổng: ${cumCost})`,
        toSt,
        "hl"
      );
      return dur;
    }
  }

  _tickLoop() {
    requestAnimationFrame(() => this._tickLoop());
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this._isBusy() || this.paused || !this.result) return;

    const v = Number($("speed-slider").value);

    if (this.mode === "csp_play") {
      const stepsList = this.result.steps;
      const rate = 1.2 + (v / 100) * 8.0;
      this.accum += rate * dt;
      const cnt = Math.floor(this.accum);
      this.accum -= cnt;

      for (let i = 0; i < cnt && this.cspStepIdx < stepsList.length; i++) {
        const st = stepsList[this.cspStepIdx];
        this.cspStepIdx += 1;
        this._renderCspStage(st);
        const kind = st.status === "assign" || st.status === "prune" ? "hl" : "normal";
        this._appendLog(`Bước ${this.cspStepIdx}/${stepsList.length}`, st.note, null, kind);
      }

      if (this.cspStepIdx >= stepsList.length) {
        this.mode = "done";
        const msg = this.result.found ? "Hoàn tất (Goal)" : "Không có nghiệm";
        this._appendLog(msg, `${stepsList.length} bước • ${this.result.time_ms.toFixed(1)} ms`, null, "banner");
        this._syncControls();
      }
      this._renderStats();
      return;
    }

    const frames = this.result.expanded_frames;

    if (this.mode === "search") {
      const rate = this.view === "PUZZLE8"
        ? 4 + Math.pow(v / 100, 2) * 160
        : 2 + (v / 100) * 14;
      this.accum += rate * dt;
      const steps = Math.floor(this.accum);
      this.accum -= steps;

      for (let i = 0; i < steps && this.frameIdx < frames.length; i++) {
        const [nodeNum, st, metric] = frames[this.frameIdx];
        this.frameIdx += 1;
        if (this.view === "PUZZLE8") {
          this.scene3d?.setState(st, false);
          const okCnt = st.reduce((acc, val, idx) => acc + (idx < 8 && val === GOAL_P8[idx] ? 1 : 0), 0);
          const mLabel = { UCS: "Cost", "Greedy BFS": "h", "A*": "f", RBFS: "f", "Hill Climbing": "Sai", "Simulated Annealing": "Sai", "Local Beam": "Sai" }[this.algo] || "Độ sâu";
          this._appendLog(`Node #${nodeNum} (${mLabel} ${metric})`, `Đúng ${okCnt}/8`, st, "normal");
        } else {
          const mLabel = { UCS: "Chi phí", "Greedy BFS": "h", "A*": "f", RBFS: "f", "Hill Climbing": "h", "Simulated Annealing": "Sạch", "Local Beam": "Sạch", "Sensorless BFS": "|B|", "Partial Obs DFS": "|B|" }[this.algo] || "Độ sâu";
          const desc = `Bot:${"AB"[st[0]]} | A:${st[1] ? "Bẩn" : "Sạch"} B:${st[2] ? "Bẩn" : "Sạch"}`;
          this._appendLog(`Node #${nodeNum} (${mLabel} ${metric})`, desc, st, "normal");
        }
      }

      if (this.frameIdx >= frames.length) {
        if (this.result.found) {
          this.mode = "solve";
          this.solIdx = 0;
          this.stepElapsed = 0;
          if (this.view === "PUZZLE8") {
            this.scene3d?.setState(this.p8Start, false);
          } else {
            this.scene3d?.setState(this.vacStart);
          }
          this._appendLog(
            "Tìm thấy đích!",
            `${this.result.actions.length} bước • Cost = ${this.result.total_cost}`,
            null,
            "banner"
          );
          if (this.result.actions.length > 0) {
            this.currentStepDur = this._beginSolveStep(0);
          } else {
            this.mode = "done";
            if (this.view === "PUZZLE8") this.scene3d?.playVictoryWave();
            this._syncControls();
          }
        } else {
          this.mode = "done";
          this._appendLog("Dừng / Không tìm thấy", `Đã duyệt ${this.result.expanded_count} node`, null, "banner");
          this._syncControls();
        }
      }
      this._renderStats();
    } else if (this.mode === "solve") {
      this.stepElapsed += dt;
      if (this.stepElapsed >= this.currentStepDur) {
        this.stepElapsed = 0;
        this.solIdx += 1;
        if (this.solIdx < this.result.actions.length) {
          this.currentStepDur = this._beginSolveStep(this.solIdx);
        } else {
          this.mode = "done";
          if (this.view === "PUZZLE8") {
            this.scene3d?.playVictoryWave();
          }
          this._syncControls();
        }
      }
      this._renderStats();
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new SearchLabApp();
});
