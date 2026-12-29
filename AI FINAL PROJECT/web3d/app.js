import { CityScene3D } from "/scene_city.js";
import { EntitiesManager } from "/scene_entities.js";
import { SearchOverlay } from "/scene_overlay.js";

const FIXED_MAP_ID = "residential_city";

const ALGO_COLORS = {
  AutoPipeline: "#10b981",
  BFS: "#38bdf8",
  DFS: "#06b6d4",
  UCS: "#facc15",
  Greedy: "#2dd4bf",
  AStar: "#60a5fa",
  RBFS: "#818cf8",
  HillClimbing: "#fb923c",
  SimulatedAnnealing: "#f472b6",
  BacktrackingCSP: "#a855f7",
  OnlineReplan: "#34d399",
  AlphaBeta: "#f87171",
};

const MISSION_ONLY_ALGOS = new Set([
  "AutoPipeline",
  "HillClimbing",
  "SimulatedAnnealing",
  "BacktrackingCSP",
]);

const $ = (id) => document.getElementById(id);

class TrashRobotApp {
  constructor() {
    this.mapId = FIXED_MAP_ID;
    this.mapData = null;
    this.mode = "mission"; // "single" | "mission"
    this.algo = "AutoPipeline";
    this.selectedTrashId = "T2";

    this.roadblockEditMode = false;
    this.roadblockRotation = 0;
    this.roadblocks = []; // [{ r, c, rot }, ...]
    this.discoveredRoadblocks = [];

    this.showExpanded = true;
    this.speed = 4;
    this.followCam = false;

    this.playState = "idle"; // "idle" | "searching" | "moving" | "done"
    this.paused = false;
    this.replanning = false;

    this.singleResult = null;
    this.missionResult = null;
    this.searchFrameIdx = 0;
    this.moveIdx = 0;
    this.moveProgress = 0;
    this.searchAccum = 0;
    this.loggedSteps = new Set();
    this.appliedFogStep = -1;
    this.pulsedKeys = new Set();

    this.city = new CityScene3D($("viewport-3d"), {
      onTileClick: (r, c) => this._handleTileClick(r, c),
      onTrashClick: (trashId) => this._handleTrashClick(trashId),
    });
    this.entities = new EntitiesManager(this.city);
    this.overlay = new SearchOverlay(this.city);

    this.city.onTick((dt, elapsed) => {
      this.entities.update(elapsed, dt);
      this._tickAnimation(dt);
      if (this.followCam) {
        this.city.setFollowTarget(this.entities.getPrimaryRobotWorldPos());
      }
    });

    this._bindUI();
    this._statsTimer = setInterval(() => {
      const s = this.city.getStats();
      const el = $("fps-pill");
      if (el && s.fps > 0) {
        el.textContent = `${s.fps} FPS`;
        el.title = `Draw: ${s.drawCalls} | Tri: ${(s.triangles / 1000).toFixed(1)}k`;
      }
    }, 500);
    this._init();
  }

  async _init() {
    window.__APP_READY__ = false;
    try {
      const loadingMsg = $("loading-msg");
      if (loadingMsg) loadingMsg.textContent = "Đang tải HDRI, PBR texture và model GLB…";
      await Promise.all([this._loadAlgorithmCatalog(), this.city.ready()]);
      if (loadingMsg) loadingMsg.textContent = "Đang lắp ghép bản đồ khu đô thị…";
      await this._loadMap(FIXED_MAP_ID);
      this._selectAlgorithm("AutoPipeline", "Auto 4 tầng", ALGO_COLORS.AutoPipeline);
      const ov = $("loading-overlay");
      if (ov) ov.classList.add("hidden");
      window.__APP_READY__ = true;
    } catch (err) {
      console.error("Init failed:", err);
      const errEl = $("loading-err");
      if (errEl) errEl.textContent = String(err && err.stack ? err.stack : err);
      this._setStatus("Lỗi tải tài nguyên 3D");
    }
  }

  async _loadAlgorithmCatalog() {
    const res = await fetch("/api/algorithms");
    const data = await res.json();
    const menu = $("algo-dropdown-menu");
    menu.innerHTML = "";

    for (const item of data.algorithms || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dropdown-item";
      btn.dataset.algo = item.id;
      btn.disabled = !item.implemented;
      if (item.id === this.algo) btn.classList.add("active");

      const shortName =
        item.id === "AutoPipeline"
          ? "Auto 4 tầng"
          : item.id === "BFS" || item.id === "UCS"
            ? item.id
            : item.name.split(" (")[0];
      const modeTag = item.mode === "mission" ? `<span class="dd-tag">Map</span>` : "";
      btn.innerHTML = `
        <span class="dd-left">
          <i class="dot" style="background:${item.color || "#94a3b8"}"></i>
          <span>${shortName}</span>
        </span>
        ${modeTag}
      `;

      if (item.implemented) {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._selectAlgorithm(item.id, shortName, item.color || ALGO_COLORS[item.id]);
        });
      }
      menu.appendChild(btn);
    }
  }

  _selectAlgorithm(algoId, label, color) {
    this.algo = algoId;
    $("algo-label").textContent = label || algoId;
    $("algo-dot").style.background = color || ALGO_COLORS[algoId] || "#38bdf8";
    for (const el of document.querySelectorAll(".dropdown-item")) {
      el.classList.toggle("active", el.dataset.algo === algoId);
    }
    this.entities.setBeaconColor(color || ALGO_COLORS[algoId] || "#38bdf8");
    this._closeAlgoDropdown();

    if (MISSION_ONLY_ALGOS.has(algoId) && this.mode !== "mission") {
      this._setMode("mission");
    }
  }

  _setMode(newMode) {
    this.mode = newMode;
    for (const b of document.querySelectorAll(".seg-btn")) {
      b.classList.toggle("active", b.dataset.mode === newMode);
    }
    $("target-group").classList.toggle("hidden", this.mode === "mission");
    this._stopAndReset(true);
  }

  _toggleAlgoDropdown() {
    if (this._isRunning()) return;
    const dd = $("algo-dropdown");
    const menu = $("algo-dropdown-menu");
    const open = menu.classList.contains("hidden");
    dd.classList.toggle("open", open);
    menu.classList.toggle("hidden", !open);
    $("algo-dropdown-btn").setAttribute("aria-expanded", String(open));
  }

  _closeAlgoDropdown() {
    $("algo-dropdown").classList.remove("open");
    $("algo-dropdown-menu").classList.add("hidden");
    $("algo-dropdown-btn").setAttribute("aria-expanded", "false");
  }

  async _loadMap(mapId) {
    this._stopAndReset(false);
    const res = await fetch(`/api/maps/${encodeURIComponent(mapId)}`);
    this.mapData = await res.json();
    this.mapId = this.mapData.id;
    const sizePill = $("map-size-pill");
    if (sizePill) sizePill.textContent = `${this.mapData.rows}×${this.mapData.cols}`;
    this.roadblocks = [];
    this.discoveredRoadblocks = [];
    this._syncRoadblockCount();
    this.city.setRoadblockPreviewState({
      enabled: this.roadblockEditMode,
      rot: this.roadblockRotation,
    });

    this._populateTrashSelect();
    this.city.loadMap(this.mapData);
    this.entities.buildFromMap(this.mapData);
    this.entities.setRoadblocks(this.roadblocks);
    this.entities.setSimulationControlsAgents(false);
    this.entities.highlightSelectedTrash(this.selectedTrashId);
    this._buildMultiRobotHud();
    this._resetHudToInitial();
    this._clearCompareTable();
    this._setStatus("Sẵn sàng");
  }

  _populateTrashSelect() {
    const sel = $("trash-select");
    sel.innerHTML = "";
    const list = this.mapData?.trash_points || [];
    for (const tp of list) {
      const opt = document.createElement("option");
      opt.value = tp.id;
      opt.textContent = `${tp.id} • ${tp.weight}kg • P${tp.priority}`;
      sel.appendChild(opt);
    }
    const preferred = list.find((t) => t.id === "T2") || list[0];
    this.selectedTrashId = preferred ? preferred.id : null;
    if (this.selectedTrashId) sel.value = this.selectedTrashId;
  }

  _buildMultiRobotHud() {
    const wrap = $("multi-robot-hud");
    wrap.innerHTML = "";
    for (const rb of this.mapData?.robots || []) {
      const card = document.createElement("div");
      card.className = "mini-rb-card";
      card.innerHTML = `
        <div class="mini-rb-head">
          <i class="dot" style="background:${rb.color || "#38bdf8"}"></i>
          <span>${rb.name}</span>
        </div>
        <div class="bar-row">
          <span class="bar-ico">⚡</span>
          <div class="bar-track"><div id="mr-bat-bar-${rb.id}" class="bar-fill fill-green" style="width:100%"></div></div>
          <span id="mr-bat-txt-${rb.id}" class="bar-val">${rb.max_battery}/${rb.max_battery}</span>
        </div>
        <div class="bar-row">
          <span class="bar-ico">🗑</span>
          <div class="bar-track"><div id="mr-load-bar-${rb.id}" class="bar-fill fill-cyan" style="width:0%"></div></div>
          <span id="mr-load-txt-${rb.id}" class="bar-val">0/${rb.max_capacity}</span>
        </div>
      `;
      wrap.appendChild(card);
    }
  }

  _bindUI() {
    for (const btn of document.querySelectorAll(".seg-btn")) {
      btn.addEventListener("click", () => {
        if (this._isRunning()) return;
        this._setMode(btn.dataset.mode);
      });
    }

    $("trash-select").addEventListener("change", (e) => {
      this.selectedTrashId = e.target.value;
      this.entities.highlightSelectedTrash(this.selectedTrashId);
      if (!this._isRunning()) this._stopAndReset(true);
    });

    $("algo-dropdown-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      this._toggleAlgoDropdown();
    });
    document.addEventListener("click", (e) => {
      if (!$("algo-dropdown").contains(e.target)) {
        this._closeAlgoDropdown();
      }
    });

    $("btn-roadblock-mode").addEventListener("click", () => {
      this.roadblockEditMode = !this.roadblockEditMode;
      $("btn-roadblock-mode").classList.toggle("active", this.roadblockEditMode);
      this.city.setRoadblockPreviewState({
        enabled: this.roadblockEditMode,
        rot: this.roadblockRotation,
      });
      this._setStatus(this.roadblockEditMode ? `Đặt rào (${this.roadblockRotation}°)` : "Sẵn sàng");
    });

    $("btn-rotate-obstacle").addEventListener("click", () => this._rotateObstacle());

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this._closeAlgoDropdown();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "r" || e.key === "R") {
        this._rotateObstacle();
      }
    });

    $("btn-clear-roadblocks").addEventListener("click", () => {
      this.roadblocks = [];
      this.discoveredRoadblocks = [];
      this.city.setRoadblocks([]);
      this.entities.setRoadblocks([]);
      this._syncRoadblockCount();
      this._setStatus("Đã xóa rào chắn");
    });

    $("btn-run").addEventListener("click", () => this._runSelected());
    $("btn-compare").addEventListener("click", () => this._runCompare());
    $("btn-pause").addEventListener("click", () => this._togglePause());
    $("btn-reset").addEventListener("click", () => this._stopAndReset(true));

    $("speed-range").addEventListener("input", (e) => {
      this.speed = Number(e.target.value);
      $("speed-val").textContent = `${this.speed}x`;
    });

    $("chk-show-expanded").addEventListener("change", (e) => {
      this.showExpanded = e.target.checked;
      if (!this.showExpanded) this.overlay.showExpandedCount(0);
    });

    $("btn-follow-cam").addEventListener("click", () => {
      this.followCam = !this.followCam;
      $("btn-follow-cam").classList.toggle("active", this.followCam);
      this.city.setFollowEnabled(this.followCam);
      if (this.followCam) {
        this.city.setFollowTarget(this.entities.getPrimaryRobotWorldPos());
      }
      this._setStatus(this.followCam ? "Camera bám theo Robot" : "Camera tự do");
    });

    $("btn-reset-cam").addEventListener("click", () => {
      this.followCam = false;
      $("btn-follow-cam").classList.remove("active");
      this.city.resetCamera();
    });

    $("btn-eye-view").addEventListener("click", () => {
      this.followCam = false;
      $("btn-follow-cam").classList.remove("active");
      this.city.setEyeView();
    });

    $("btn-top-view").addEventListener("click", () => {
      this.followCam = false;
      $("btn-follow-cam").classList.remove("active");
      this.city.setTopView();
    });

    $("btn-toggle-stats").addEventListener("click", () => {
      const pop = $("stats-popover");
      const open = pop.classList.contains("hidden");
      pop.classList.toggle("hidden", !open);
      $("btn-toggle-stats").classList.toggle("active", open);
    });

    $("btn-close-stats").addEventListener("click", () => {
      $("stats-popover").classList.add("hidden");
      $("btn-toggle-stats").classList.remove("active");
    });
  }

  _rotateObstacle() {
    this.roadblockRotation = (this.roadblockRotation + 90) % 360;
    $("btn-rotate-obstacle").textContent = `↻ ${this.roadblockRotation}°`;
    this.city.setRoadblockPreviewState({
      enabled: this.roadblockEditMode,
      rot: this.roadblockRotation,
    });
    this._setStatus(`Hướng rào: ${this.roadblockRotation}°`);
  }

  _handleTrashClick(trashId) {
    if (this._isRunning()) return;
    this.selectedTrashId = trashId;
    $("trash-select").value = trashId;
    this.entities.highlightSelectedTrash(trashId);
    this._setStatus(`Mục tiêu: ${trashId}`);
  }

  _currentPrimaryPos() {
    if (this.singleResult?.path?.length) {
      return this.singleResult.path[Math.min(this.moveIdx, this.singleResult.path.length - 1)];
    }
    if (this.missionResult?.timeline?.length) {
      return this.missionResult.timeline[Math.min(this.moveIdx, this.missionResult.timeline.length - 1)].pos;
    }
    return this.mapData?.robots?.[0]?.start || [1, 1];
  }

  async _handleTileClick(r, c) {
    if (!this.roadblockEditMode || !this.mapData) return;

    const curPos = this._currentPrimaryPos();
    if (this._isRunning() && curPos[0] === r && curPos[1] === c) {
      this._setStatus("Không thể chặn ô Robot đang đứng");
      return;
    }
    const onRobotStart = !this._isRunning() && (this.mapData.robots || []).some((rb) => rb.start[0] === r && rb.start[1] === c);
    const onTrash = (this.mapData.trash_points || []).some((t) => t.pos[0] === r && t.pos[1] === c);
    const onSpecial =
      (this.mapData.depots || []).some((d) => d[0] === r && d[1] === c) ||
      (this.mapData.chargers || []).some((ch) => ch[0] === r && ch[1] === c);
    if (onRobotStart || onTrash || onSpecial) {
      this._setStatus("Ô này không thể đặt rào");
      return;
    }

    const idx = this.roadblocks.findIndex((b) => b.r === r && b.c === c);
    if (idx >= 0) {
      this.roadblocks.splice(idx, 1);
    } else {
      this.roadblocks.push({ r, c, rot: this.roadblockRotation });
    }
    this.discoveredRoadblocks = [...this.roadblocks];
    this.city.setRoadblocks(this.roadblocks);
    this.entities.setRoadblocks(this.roadblocks);
    this._syncRoadblockCount();

    if (this._isRunning() && !this.replanning) {
      await this._liveReplanAroundRoadblock(r, c);
    } else {
      this._setStatus(`Rào [${r},${c}] (${this.roadblockRotation}°)`);
    }
  }

  async _liveReplanAroundRoadblock(r, c) {
    this.replanning = true;
    const wasPaused = this.paused;
    this.paused = true;
    this._setStatus(`🚧 Tái lập đường né [${r},${c}]...`);

    try {
      if (this.singleResult) {
        const curPos = this.singleResult.path[Math.min(this.moveIdx, this.singleResult.path.length - 1)];
        const res = await this._postJson("/api/sim/replan", {
          map_id: this.mapId,
          algo: this.algo,
          mode: "single",
          current_pos: curPos,
          target_id: this.selectedTrashId,
          extra_blocked: this._blockedCoords(),
        });
        if (!res.found) {
          this._appendLog(`Đường tới ${this.selectedTrashId} bị chặn hoàn toàn!`, "warn");
          this._setStatus("Đường bị chặn hoàn toàn");
          this.playState = "done";
          return;
        }
        this.singleResult = res;
        this.moveIdx = 0;
        this.moveProgress = 0;
        this.overlay.setPath(res.path, ALGO_COLORS[res.algorithm] || "#38bdf8");
        this._appendLog(`🚧 Né rào [${r},${c}] → ${res.steps} bước mới`, "charge");
        this._setStatus(`Đã né rào [${r},${c}]`);
      } else if (this.missionResult) {
        // Multi-robot algorithms rerun cleanly with updated obstacles
        if (this.missionResult.algorithm === "BacktrackingCSP" || this.missionResult.algorithm === "AutoPipeline") {
          const res = await this._postJson("/api/solve/mission", {
            map_id: this.mapId,
            algo: this.missionResult.algorithm,
            extra_blocked: this._blockedCoords(),
          });
          this._startMissionPlayback(res);
          this._appendLog(`🚧 Cập nhật rào [${r},${c}] → Tính lại đa robot`, "charge");
        } else {
          const tl = this.missionResult.timeline || [];
          const curFrame = tl[Math.min(this.moveIdx, tl.length - 1)];
          const alreadyDone = new Set(curFrame?.collected_ids || []);
          const remainingIds = (this.mapData.trash_points || [])
            .map((t) => t.id)
            .filter((id) => !alreadyDone.has(id));
          const res = await this._postJson("/api/sim/replan", {
            map_id: this.mapId,
            algo: this.algo,
            mode: "mission",
            current_pos: curFrame.pos,
            battery: curFrame.battery,
            load: curFrame.load,
            remaining_trash_ids: remainingIds,
            extra_blocked: this._blockedCoords(),
          });
          // Merge already-collected IDs into continued timeline frames
          for (const f of res.timeline || []) {
            f.collected_ids = Array.from(new Set([...alreadyDone, ...(f.collected_ids || [])]));
          }
          this.missionResult = res;
          this.moveIdx = 0;
          this.moveProgress = 0;
          const combinedPath = [];
          for (const leg of res.legs || []) {
            for (let i = 0; i < (leg.path || []).length; i++) {
              if (combinedPath.length === 0 || i > 0) combinedPath.push(leg.path[i]);
            }
          }
          this.overlay.setPath(combinedPath, ALGO_COLORS[res.algorithm] || "#38bdf8");
          this._appendLog(`🚧 Né rào [${r},${c}] → Lộ trình mới`, "charge");
          this._setStatus(`Đã né rào [${r},${c}]`);
        }
      }
    } catch (err) {
      this._setStatus(`Lỗi replan: ${err.message}`);
    } finally {
      this.paused = wasPaused;
      this.replanning = false;
    }
  }

  _blockedCoords() {
    return this.roadblocks.map((b) => [b.r, b.c]);
  }

  _syncRoadblockCount() {
    $("roadblock-count").textContent = String(this.roadblocks.length);
  }

  _isRunning() {
    return this.playState === "searching" || this.playState === "moving";
  }

  _togglePause() {
    if (!this._isRunning()) return;
    this.paused = !this.paused;
    $("btn-pause").textContent = this.paused ? "▶" : "⏸";
    this._setStatus(this.paused ? "Tạm dừng" : `${this.algo} đang chạy`);
  }

  _stopAndReset(resetVisuals = true) {
    this.playState = "idle";
    this.paused = false;
    this.replanning = false;
    this.singleResult = null;
    this.missionResult = null;
    this.searchFrameIdx = 0;
    this.moveIdx = 0;
    this.moveProgress = 0;
    this.searchAccum = 0;
    this.loggedSteps.clear();
    this.pulsedKeys.clear();
    this.appliedFogStep = -1;

    $("btn-pause").disabled = true;
    $("btn-pause").textContent = "⏸";
    $("btn-run").disabled = false;

    if (resetVisuals && this.mapData) {
      this.overlay.clear();
      this.city.setRoadblocks(this.roadblocks);
      this.entities.setRoadblocks(this.roadblocks);
      this.entities.setSimulationControlsAgents(false);
      this.discoveredRoadblocks = [...this.roadblocks];
      this.entities.setSensorRingVisible(false);
      this.entities.setMultiRobotMode(false);
      this.entities.resetRobotsToStart();
      this.entities.resetDynamicAgents();
      this.entities.setCollectedIds([]);
      this._resetHudToInitial();
      this._setStatus("Sẵn sàng");
    }
  }

  _resetHudToInitial() {
    const rb = this.mapData?.robots?.[0];
    const totalTrash = this.mapData?.trash_points?.length || 0;
    if (!rb) return;
    $("hud-robot-name").textContent = rb.name;
    $("single-robot-bars").classList.remove("hidden");
    $("multi-robot-hud").classList.add("hidden");
    this._setMeters(rb.max_battery, rb.max_battery, 0, rb.max_capacity);
    $("hud-collected").textContent = `0/${totalTrash}`;
    $("hud-steps").textContent = "0";
    $("hud-cost").textContent = "0";
    $("hud-trips").textContent = "0/0";
    $("log-list").innerHTML = "";
  }

  async _runSelected() {
    if (!this.mapData) return;
    this._stopAndReset(true);
    this.entities.setBeaconColor(ALGO_COLORS[this.algo] || "#38bdf8");

    const effectiveMode = MISSION_ONLY_ALGOS.has(this.algo) ? "mission" : this.mode;
    try {
      this._setStatus(`${this.algo} đang tính...`);
      if (effectiveMode === "single") {
        const res = await this._postJson("/api/solve/single", {
          map_id: this.mapId,
          algo: this.algo,
          target_id: this.selectedTrashId,
          extra_blocked: this._blockedCoords(),
        });
        this._startSinglePlayback(res);
      } else {
        const res = await this._postJson("/api/solve/mission", {
          map_id: this.mapId,
          algo: this.algo,
          extra_blocked: this._blockedCoords(),
        });
        this._startMissionPlayback(res);
      }
    } catch (err) {
      this._setStatus(`Lỗi: ${err.message}`);
      this._appendLog(err.message, "warn");
    }
  }

  async _runCompare() {
    if (!this.mapData) return;
    try {
      this._setStatus("Đang so sánh...");
      const data = await this._postJson("/api/compare", {
        map_id: this.mapId,
        mode: this.mode,
        target_id: this.selectedTrashId,
        extra_blocked: this._blockedCoords(),
      });
      this._renderCompareTable(data.results || []);
      this._setStatus("Đã cập nhật bảng so sánh");
    } catch (err) {
      this._setStatus(`Lỗi: ${err.message}`);
    }
  }

  _startSinglePlayback(res) {
    this.singleResult = res;
    if (!res.found) {
      this._setStatus(`${res.algorithm}: Bị chặn`);
      this._appendLog(`${res.algorithm}: Không có đường`, "warn");
      return;
    }

    this._appendLog(`${res.algorithm} → ${res.target_id || res.goal}: ${res.steps} bước, cost ${res.total_cost}`);

    const color = ALGO_COLORS[res.algorithm] || "#38bdf8";
    this.overlay.setExpandedData(res.expanded, color);
    this.overlay.setPath(res.path, color);

    if (res.algorithm === "OnlineReplan") {
      this.overlay.initFog(this.mapData.grid, []);
      this.entities.setSensorRingVisible(true);
      this.discoveredRoadblocks = [...this.roadblocks];
      this.appliedFogStep = -1;
      this._applyFogFrame(res.fog_frames, 0);
    }
    if (res.algorithm === "AlphaBeta" && res.initial_agents) {
      this.entities.setSimulationControlsAgents(true);
      this.entities.setDynamicAgents(res.initial_agents);
    }

    const skipSearchAnim = res.algorithm === "OnlineReplan" || res.algorithm === "AlphaBeta";
    this.searchFrameIdx = 0;
    this.moveIdx = 0;
    this.moveProgress = 0;
    this.playState =
      !skipSearchAnim && this.showExpanded && res.expanded.length > 0 ? "searching" : "moving";
    $("btn-pause").disabled = false;
    this._setStatus(`${res.algorithm} đang chạy`);
  }

  _startMissionPlayback(res) {
    this.missionResult = res;
    const sm = res.summary;
    $("hud-trips").textContent = `${sm.dump_trips}/${sm.charge_trips}`;

    const color = ALGO_COLORS[res.algorithm] || "#38bdf8";
    const isMulti = (res.algorithm === "BacktrackingCSP" || res.algorithm === "AutoPipeline") && res.multi_paths;

    if (isMulti) {
      this.entities.setMultiRobotMode(true);
      this.overlay.setMultiPaths(res.multi_paths);
      $("hud-robot-name").textContent = `${(res.robots || []).length} Robots`;
      $("single-robot-bars").classList.add("hidden");
      $("multi-robot-hud").classList.remove("hidden");
    } else {
      const allExpanded = [];
      const combinedPath = [];
      for (const leg of res.legs || []) {
        for (const e of leg.expanded || []) allExpanded.push(e);
        for (let i = 0; i < (leg.path || []).length; i++) {
          if (combinedPath.length === 0 || i > 0) combinedPath.push(leg.path[i]);
        }
      }
      this.overlay.setExpandedData(allExpanded, color);
      this.overlay.setPath(combinedPath, color);
      if (this.showExpanded && res.algorithm !== "OnlineReplan" && res.algorithm !== "AlphaBeta") {
        this.overlay.showExpandedCount(allExpanded.length);
      }
    }

    if (res.algorithm === "OnlineReplan" || res.algorithm === "AutoPipeline") {
      this.overlay.initFog(this.mapData.grid, []);
      this.entities.setSensorRingVisible(true);
      this.discoveredRoadblocks = [...this.roadblocks];
      this.appliedFogStep = -1;
      this._applyFogFrame(res.fog_frames, 0);
    }
    if ((res.algorithm === "AlphaBeta" || res.algorithm === "AutoPipeline") && res.initial_agents) {
      this.entities.setSimulationControlsAgents(true);
      this.entities.setDynamicAgents(res.initial_agents);
    }
    if (res.optimization) {
      this._appendLog(`${res.algorithm}: tối ưu ${res.optimization.initial_cost} → ${res.optimization.best_cost}`);
    }
    if (res.csp_info?.solved) {
      const parts = Object.entries(res.csp_info.robot_tasks || {}).map(
        ([rid, tids]) => `${rid}(${tids.length})`
      );
      this._appendLog(`CSP phân công: ${parts.join(", ")}`);
    }

    this.moveIdx = 0;
    this.moveProgress = 0;
    this.loggedSteps.clear();
    this.pulsedKeys.clear();
    this.playState = "moving";
    $("btn-pause").disabled = false;
    this._setStatus(`${res.algorithm} đang chạy`);
  }

  _applyFogFrame(fogFrames, stepIdx) {
    if (!fogFrames || stepIdx <= this.appliedFogStep) return;
    for (let i = this.appliedFogStep + 1; i <= Math.min(stepIdx, fogFrames.length - 1); i++) {
      const ff = fogFrames[i];
      if (!ff) continue;
      if (ff.revealed?.length) {
        this.overlay.revealFogCells(ff.revealed);
      }
      if (ff.obstacles?.length) {
        for (const [r, c] of ff.obstacles) {
          if (!this.discoveredRoadblocks.some((b) => b.r === r && b.c === c)) {
            this.discoveredRoadblocks.push({ r, c, rot: 0 });
          }
        }
        this.city.setRoadblocks(this.discoveredRoadblocks);
        this.entities.setRoadblocks(this.discoveredRoadblocks);
      }
      if (ff.replanned) {
        this._appendLog(`[${ff.step}] Phát hiện vật cản ẩn → Replan`, "charge");
      }
    }
    this.appliedFogStep = Math.min(stepIdx, fogFrames.length - 1);
  }

  _animateAgentsAtFrame(agentFrames, idx, nextIdx, alpha, dt = 0.016) {
    if (!agentFrames || agentFrames.length === 0) return;
    const lastIdx = agentFrames.length - 1;
    const curFrame = agentFrames[Math.min(idx, lastIdx)] || [];
    const nxtFrame = agentFrames[Math.min(nextIdx, lastIdx)] || curFrame;
    const prevFrame = agentFrames[Math.max(0, idx - 1)] || curFrame;
    const afterFrame = agentFrames[Math.min(nextIdx + 1, lastIdx)] || nxtFrame;
    const nextById = new Map(nxtFrame.map((item) => [item[0], item[2]]));
    const prevById = new Map(prevFrame.map((item) => [item[0], item[2]]));
    const afterById = new Map(afterFrame.map((item) => [item[0], item[2]]));
    for (const [id, , pos] of curFrame) {
      const nxtPos = nextById.get(id) || pos;
      const prevPos = prevById.get(id) || null;
      const afterPos = afterById.get(id) || null;
      this.entities.setAgentPose(id, pos, nxtPos, alpha, true, dt, prevPos, afterPos);
    }
  }

  _tickAnimation(dt) {
    if (this.paused) return;

    if (this.playState === "searching" && this.singleResult) {
      const total = this.singleResult.expanded.length;
      this.searchAccum += dt * (22 * this.speed);
      const step = Math.floor(this.searchAccum);
      if (step > 0) {
        this.searchAccum -= step;
        this.searchFrameIdx = Math.min(total, this.searchFrameIdx + step);
        this.overlay.showExpandedCount(this.searchFrameIdx);
        if (this.searchFrameIdx >= total) {
          this.playState = "moving";
        }
      }
      return;
    }

    if (this.playState !== "moving") return;

    if (this.singleResult) {
      const path = this.singleResult.path;
      if (this.moveIdx >= path.length - 1) {
        this.playState = "done";
        this.entities.setSimulationControlsAgents(false);
        $("btn-pause").disabled = true;
        if (this.selectedTrashId) this.entities.setCollectedIds([this.selectedTrashId]);
        this.entities.triggerRobotPulse(null, "#10b981");
        const rb = this.mapData.robots[0];
        this._setMeters(
          Math.max(0, rb.max_battery - this.singleResult.battery_used),
          rb.max_battery,
          0,
          rb.max_capacity
        );
        $("hud-steps").textContent = String(this.singleResult.steps);
        $("hud-cost").textContent = String(this.singleResult.total_cost);
        if (this.singleResult.algorithm === "OnlineReplan") {
          this._applyFogFrame(this.singleResult.fog_frames, path.length - 1);
          this._setStatus(`OnlineReplan (${this.singleResult.replan_count} replan)`);
        } else if (this.singleResult.algorithm === "AlphaBeta") {
          this._animateAgentsAtFrame(this.singleResult.agent_frames, path.length - 1, path.length - 1, 1);
          this._setStatus(`AlphaBeta (${this.singleResult.collisions} va chạm)`);
        } else {
          this._setStatus(`${this.singleResult.algorithm} hoàn tất`);
        }
        return;
      }

      this.moveProgress += dt * (2.2 * this.speed);
      if (this.moveProgress >= 1) {
        this.moveProgress -= 1;
        this.moveIdx += 1;
      }
      const nextIdx = Math.min(path.length - 1, this.moveIdx + 1);
      this.entities.setRobotPose(path[this.moveIdx], path[nextIdx], this.moveProgress);
      if (this.singleResult.algorithm === "OnlineReplan") {
        this._applyFogFrame(this.singleResult.fog_frames, this.moveIdx);
      }
      if (this.singleResult.algorithm === "AlphaBeta") {
        this._animateAgentsAtFrame(this.singleResult.agent_frames, this.moveIdx, nextIdx, this.moveProgress);
      }
      $("hud-steps").textContent = String(nextIdx);
      $("hud-cost").textContent = String(this.singleResult.total_cost);
      return;
    }

    if (this.missionResult) {
      const tl = this.missionResult.timeline || [];
      const algo = this.missionResult.algorithm;
      if (tl.length <= 1 || this.moveIdx >= tl.length - 1) {
        const last = tl[tl.length - 1];
        if (last) this._applyTimelineFrame(last);
        if (algo === "OnlineReplan" || algo === "AutoPipeline") {
          this._applyFogFrame(this.missionResult.fog_frames, tl.length - 1);
        }
        if (algo === "AlphaBeta" || algo === "AutoPipeline") {
          this._animateAgentsAtFrame(this.missionResult.agent_frames, tl.length - 1, tl.length - 1, 1);
        }
        this.playState = "done";
        this.entities.setSimulationControlsAgents(false);
        $("btn-pause").disabled = true;
        const sm = this.missionResult.summary;
        this._setStatus(`${algo}: ${sm.completed ? "Hoàn tất" : "Bị chặn"}`);
        return;
      }

      this.moveProgress += dt * (2.5 * this.speed);
      while (this.moveProgress >= 1 && this.moveIdx < tl.length - 1) {
        this.moveProgress -= 1;
        this.moveIdx += 1;
        this._applyTimelineFrame(tl[this.moveIdx]);
        if (algo === "OnlineReplan" || algo === "AutoPipeline") {
          this._applyFogFrame(this.missionResult.fog_frames, this.moveIdx);
        }
      }
      const cur = tl[this.moveIdx];
      const nxt = tl[Math.min(tl.length - 1, this.moveIdx + 1)];
      if (cur.robots && nxt.robots) {
        for (const [rid, curState] of Object.entries(cur.robots)) {
          const nxtState = nxt.robots[rid] || curState;
          this.entities.setRobotPoseById(rid, curState.pos, nxtState.pos, this.moveProgress);
          this.entities.setRobotLoadById(rid, curState.load / Math.max(1, curState.max_capacity));
        }
      } else {
        this.entities.setRobotPose(cur.pos, nxt.pos, this.moveProgress);
      }

      if (algo === "AlphaBeta" || algo === "AutoPipeline") {
        this._animateAgentsAtFrame(
          this.missionResult.agent_frames,
          this.moveIdx,
          Math.min(tl.length - 1, this.moveIdx + 1),
          this.moveProgress
        );
      }
    }
  }

  _applyTimelineFrame(frame) {
    if (frame.robots) {
      for (const [rid, st] of Object.entries(frame.robots)) {
        const bPct = st.max_battery > 0 ? Math.max(0, Math.min(100, (st.battery / st.max_battery) * 100)) : 0;
        const lPct = st.max_capacity > 0 ? Math.max(0, Math.min(100, (st.load / st.max_capacity) * 100)) : 0;
        const bBar = $(`mr-bat-bar-${rid}`);
        const bTxt = $(`mr-bat-txt-${rid}`);
        const lBar = $(`mr-load-bar-${rid}`);
        const lTxt = $(`mr-load-txt-${rid}`);
        if (bBar) {
          bBar.style.width = `${bPct}%`;
          bBar.className = `bar-fill ${bPct < 28 ? "fill-red" : "fill-green"}`;
        }
        if (bTxt) bTxt.textContent = `${Math.round(st.battery)}/${st.max_battery}`;
        if (lBar) lBar.style.width = `${lPct}%`;
        if (lTxt) lTxt.textContent = `${Math.round(st.load)}/${st.max_capacity}`;
        if (st.event) {
          const pKey = `${frame.step}-${rid}-${st.event}`;
          if (!this.pulsedKeys.has(pKey)) {
            this.pulsedKeys.add(pKey);
            const pColor = st.purpose === "charge" ? "#22d3ee" : st.purpose === "dump" || st.purpose === "return" ? "#22c55e" : "#10b981";
            this.entities.triggerRobotPulse(rid, pColor);
          }
        }
      }
    } else {
      this._setMeters(frame.battery, frame.max_battery, frame.load, frame.max_capacity);
      if (frame.event) {
        const pKey = `${frame.step}-${frame.event}`;
        if (!this.pulsedKeys.has(pKey)) {
          this.pulsedKeys.add(pKey);
          const pColor = frame.purpose === "charge" ? "#22d3ee" : frame.purpose === "dump" || frame.purpose === "return" ? "#22c55e" : "#10b981";
          this.entities.triggerRobotPulse(null, pColor);
        }
      }
    }

    this.entities.setCollectedIds(frame.collected_ids);
    const totalTrash = this.mapData?.trash_points?.length || 0;
    $("hud-collected").textContent = `${frame.collected_ids.length}/${totalTrash}`;
    $("hud-steps").textContent = String(frame.step);
    $("hud-cost").textContent = String(frame.cumulative_cost);

    if (frame.event && !this.loggedSteps.has(frame.step + frame.event)) {
      this.loggedSteps.add(frame.step + frame.event);
      let cls = "";
      if (frame.purpose === "dump" || frame.purpose === "return") cls = "dump";
      else if (frame.purpose === "charge") cls = "charge";
      this._appendLog(`[${frame.step}] ${frame.event}`, cls);
    }
  }

  _setMeters(battery, maxBattery, load, maxCap) {
    const batPct = maxBattery > 0 ? Math.max(0, Math.min(100, (battery / maxBattery) * 100)) : 0;
    const loadPct = maxCap > 0 ? Math.max(0, Math.min(100, (load / maxCap) * 100)) : 0;

    $("hud-battery-text").textContent = `${Math.round(battery)}/${maxBattery}`;
    $("hud-battery-bar").style.width = `${batPct}%`;
    $("hud-battery-bar").className = `bar-fill ${batPct < 28 ? "fill-red" : "fill-green"}`;

    $("hud-load-text").textContent = `${Math.round(load)}/${maxCap}`;
    $("hud-load-bar").style.width = `${loadPct}%`;
    this.entities.setRobotLoadRatio(loadPct / 100);
  }

  _renderCompareTable(results) {
    const tbody = $("compare-body");
    tbody.innerHTML = "";
    if (results.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">—</td></tr>`;
      return;
    }

    const valid = results.filter((r) => r.found);
    const minSteps = valid.length ? Math.min(...valid.map((r) => r.steps)) : null;
    const minCost = valid.length ? Math.min(...valid.map((r) => r.total_cost)) : null;

    for (const r of results) {
      const tr = document.createElement("tr");
      const color = ALGO_COLORS[r.algorithm] || "#e2e8f0";
      if (!r.found) {
        tr.innerHTML = `<td><strong style="color:${color}">${r.algorithm}</strong></td><td colspan="5">Bị chặn</td>`;
      } else {
        const stepCls = r.steps === minSteps ? "best-val" : "";
        const costCls = r.total_cost === minCost ? "best-val" : "";
        tr.innerHTML = `
          <td><strong style="color:${color}">${r.algorithm}</strong></td>
          <td class="${stepCls}">${r.steps}</td>
          <td class="${costCls}">${r.total_cost}</td>
          <td>${r.battery_used}</td>
          <td>${r.nodes_expanded}</td>
          <td>${Number(r.time_ms).toFixed(1)}</td>
        `;
      }
      tbody.appendChild(tr);
    }
  }

  _clearCompareTable() {
    $("compare-body").innerHTML = `<tr><td colspan="6" class="empty-cell">—</td></tr>`;
  }

  _appendLog(text, kind = "") {
    const ul = $("log-list");
    const li = document.createElement("li");
    if (kind) li.className = `log-${kind}`;
    li.textContent = text;
    ul.prepend(li);
  }

  _setStatus(text) {
    $("status-pill").textContent = text;
  }

  async _postJson(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new TrashRobotApp();
});
