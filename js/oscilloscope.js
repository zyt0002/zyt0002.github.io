/**
 * Interactive Analog Oscilloscope & ECG Monitor Canvas
 * 支持 ECG (动态心电监护 + 4 档心率/血条彩蛋) / SINE / LISSAJOUS / SPECTRUM 四种模式
 */
(function () {
  const canvas = document.getElementById("oscilloscope-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const readoutEl = document.getElementById("scope-readout");
  const modeTagEl = document.getElementById("scope-mode-tag");
  const hintEl = document.getElementById("scope-hint");
  const submetaEl = document.getElementById("scope-submeta");
  const ledEl = document.getElementById("scope-led");
  const modeButtons = document.querySelectorAll(".mode-btn");

  // ECG 游戏化 HUD 元素
  const ecgHudEl = document.getElementById("ecg-hud");
  const ecgStagePillEl = document.getElementById("ecg-stage-pill");
  const ecgStatusTextEl = document.getElementById("ecg-status-text");
  const ecgHpNumEl = document.getElementById("ecg-hp-num");
  const ecgHpFillEl = document.getElementById("ecg-hp-fill");

  const ECG_STAGES = [
    {
      name: "平静",
      code: "CALM",
      bpm: 72,
      hp: 96,
      color: "#16d68e",
      glow: "rgba(22, 214, 142, 0.55)",
      noise: 0.012,
      amp: 0.34,
      text: "窦性心律正常，Prompt 一次通过中"
    },
    {
      name: "熬夜",
      code: "LATE",
      bpm: 104,
      hp: 68,
      color: "#f59e0b",
      glow: "rgba(245, 158, 11, 0.55)",
      noise: 0.028,
      amp: 0.37,
      text: "凌晨三点咖啡续航，还在等实验跑完"
    },
    {
      name: "爆肝",
      code: "GRIND",
      bpm: 138,
      hp: 34,
      color: "#ff4d1a",
      glow: "rgba(255, 77, 26, 0.6)",
      noise: 0.045,
      amp: 0.4,
      text: "DDL 倒计时中，显卡和心脏一起满载"
    },
    {
      name: "破防",
      code: "CRIT",
      bpm: 182,
      hp: 9,
      color: "#ef4444",
      glow: "rgba(239, 68, 68, 0.7)",
      noise: 0.08,
      amp: 0.44,
      text: "Loss 炸成 NaN，Reviewer 2 正在输入..."
    }
  ];

  const state = {
    mode: "ecg",
    ecgStageIdx: 0,
    ecgLockByClick: false,
    t: 0,
    ecgScroll: 0,
    mouseX: 0.5,
    mouseY: 0.5,
    targetX: 0.5,
    targetY: 0.5,
    hovering: false,
    energy: 0
  };

  const MODE_LABELS = {
    harmonic: "MODE: HARMONIC",
    lissajous: "MODE: LISSAJOUS",
    pulse: "MODE: SPECTRUM"
  };

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (rect.width === 0 || rect.height === 0) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getPalette() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      bg: isDark ? "#080a0d" : "#111417",
      grid: "rgba(255, 255, 255, 0.06)",
      axis: "rgba(255, 255, 255, 0.14)",
      primary: isDark ? "#16d68e" : "#ff4d1a",
      secondary: isDark ? "rgba(255, 93, 46, 0.55)" : "rgba(0, 200, 130, 0.55)",
      glow: isDark ? "rgba(22, 214, 142, 0.45)" : "rgba(255, 77, 26, 0.45)"
    };
  }

  function syncEcgHud() {
    const stage = ECG_STAGES[state.ecgStageIdx] || ECG_STAGES[0];
    if (ecgHudEl) {
      ecgHudEl.classList.toggle("hidden", state.mode !== "ecg");
    }
    if (state.mode === "ecg") {
      if (modeTagEl) modeTagEl.textContent = `MODE: ECG [${stage.name}]`;
      if (hintEl) hintEl.textContent = reducedMotionQuery.matches ? "静态模式 / 点击切档" : "悬停切档 / 点击锁定";
      if (submetaEl) submetaEl.textContent = "LEAD II  25mm/s";
      if (ecgStagePillEl) {
        ecgStagePillEl.textContent = stage.name;
        ecgStagePillEl.style.backgroundColor = stage.color;
      }
      if (ecgStatusTextEl) ecgStatusTextEl.textContent = stage.text;
      if (ecgHpNumEl) {
        ecgHpNumEl.textContent = `HP ${String(stage.hp).padStart(2, "0")}%`;
        ecgHpNumEl.style.color = stage.hp <= 35 ? stage.color : "";
      }
      if (ecgHpFillEl) {
        ecgHpFillEl.style.width = `${stage.hp}%`;
        ecgHpFillEl.style.backgroundColor = stage.color;
      }
      if (ledEl) {
        ledEl.style.background = stage.color;
        ledEl.style.boxShadow = `0 0 8px ${stage.color}`;
      }
    } else {
      if (modeTagEl) modeTagEl.textContent = MODE_LABELS[state.mode] || "MODE: HARMONIC";
      if (hintEl) hintEl.textContent = "滑动或点击屏幕玩一下";
      if (submetaEl) submetaEl.textContent = "CH1  60Hz";
      if (ledEl) {
        ledEl.style.background = "";
        ledEl.style.boxShadow = "";
      }
    }
  }

  function setEcgStage(idx) {
    const clamped = ((idx % ECG_STAGES.length) + ECG_STAGES.length) % ECG_STAGES.length;
    if (clamped !== state.ecgStageIdx) {
      state.ecgStageIdx = clamped;
      state.energy = 0.6;
      syncEcgHud();
      if (!rafId) renderFrame();
    }
  }

  /**
   * 合成标准 P-QRS-T 医学心电波形 (phase in [0, 1))
   */
  function sampleEcgWaveform(phase, stage, jitterSeed) {
    const g = (center, width, height) => {
      const d = (phase - center) / width;
      return height * Math.exp(-0.5 * d * d);
    };

    // P 波 + Q 谷 + 尖锐 R 峰 + S 谷 + T 波
    let v =
      g(0.16, 0.028, 0.14) +
      g(0.275, 0.011, -0.16) +
      g(0.305, 0.013, 1.0) +
      g(0.335, 0.012, -0.26) +
      g(0.56, 0.052, 0.28);

    // 破防/爆肝时叠加细微肌电干扰与基线漂移
    const tremor =
      Math.sin(jitterSeed * 19.3) * stage.noise +
      Math.cos(jitterSeed * 41.7) * stage.noise * 0.55;

    return v + tremor;
  }

  function drawGrid(w, h, palette) {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    const cols = 10;
    const rows = 6;

    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = (w / cols) * i;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = 1; j < rows; j++) {
      const y = (h / rows) * j;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    ctx.strokeStyle = palette.axis;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
  }

  function drawEcg(w, h) {
    const stage = ECG_STAGES[state.ecgStageIdx] || ECG_STAGES[0];
    const beatsPerSecond = stage.bpm / 60;
    const cyclesAcrossScreen = 1.65 + (stage.bpm - 60) * 0.018;
    const baseY = h * 0.58;
    const scaleY = h * (stage.amp + state.energy * 0.04);

    // 扫描光点横坐标（从左到右循环推进）
    const scanX = ((state.ecgScroll * 95) % (w + 24)) - 12;

    // 暗部历史参考波形
    ctx.save();
    ctx.strokeStyle = stage.color;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const nx = x / w;
      const phase = ((nx * cyclesAcrossScreen - state.ecgScroll * beatsPerSecond * 0.42) % 1 + 1) % 1;
      const y = baseY - sampleEcgWaveform(phase, stage, nx * 12 + state.t) * scaleY;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 高亮主心电曲线（带发光）
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stage.color;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = stage.glow;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    let headY = baseY;
    for (let x = 0; x <= w; x += 2) {
      const nx = x / w;
      const phase = ((nx * cyclesAcrossScreen - state.ecgScroll * beatsPerSecond * 0.42) % 1 + 1) % 1;
      const y = baseY - sampleEcgWaveform(phase, stage, nx * 12 + state.t) * scaleY;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      if (Math.abs(x - scanX) <= 2) headY = y;
    }
    ctx.stroke();

    // 实时高亮脉冲光点
    if (scanX >= 0 && scanX <= w) {
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = stage.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(scanX, headY, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (readoutEl) {
      const liveBpm = Math.round(stage.bpm + Math.sin(state.t * 2.1) * (stage.bpm > 130 ? 3 : 1));
      readoutEl.textContent = `♥ ${liveBpm} BPM`;
      readoutEl.style.color = stage.color;
    }
  }

  function drawHarmonic(w, h, palette) {
    const midY = h / 2;
    const freq = 2.0 + state.mouseX * 3.8;
    const amp = h * (0.2 + state.mouseY * 0.14 + state.energy * 0.08);

    ctx.save();
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const nx = x / w;
      const env = Math.sin(nx * Math.PI);
      const y =
        midY +
        Math.sin(nx * Math.PI * 2 * (freq * 0.65) - state.t * 1.4) *
          (amp * 0.55) *
          (0.35 + 0.65 * env);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const nx = x / w;
      const env = Math.sin(nx * Math.PI);
      const wave1 = Math.sin(nx * Math.PI * 2 * freq + state.t * 2.4);
      const wave2 = 0.32 * Math.sin(nx * Math.PI * 2 * (freq * 2.1) - state.t * 3.1);
      const y = midY + (wave1 + wave2) * amp * (0.3 + 0.7 * env);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    if (readoutEl) {
      readoutEl.style.color = "";
      readoutEl.textContent = `FREQ ${freq.toFixed(1)}Hz`;
    }
  }

  function drawLissajous(w, h, palette) {
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.34;
    const ry = h * 0.35;
    const a = Math.round(2 + state.mouseX * 4);
    const b = Math.round(2 + state.mouseY * 3);
    const delta = state.t * 0.85;

    ctx.save();
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 12;
    ctx.beginPath();

    const steps = 360;
    for (let i = 0; i <= steps; i++) {
      const p = (i / steps) * Math.PI * 2;
      const x = cx + Math.sin(a * p + delta) * rx;
      const y = cy + Math.sin(b * p) * ry;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const dotP = (state.t * 1.4) % (Math.PI * 2);
    const dx = cx + Math.sin(a * dotP + delta) * rx;
    const dy = cy + Math.sin(b * dotP) * ry;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(dx, dy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (readoutEl) {
      readoutEl.style.color = "";
      readoutEl.textContent = `RATIO ${a}:${b}`;
    }
  }

  function drawPulse(w, h, palette) {
    const bars = 28;
    const padX = 22;
    const usableW = w - padX * 2;
    const gap = 5;
    const barW = Math.max(4, (usableW - gap * (bars - 1)) / bars);
    const baseY = h * 0.8;

    ctx.save();
    for (let i = 0; i < bars; i++) {
      const ratio = i / (bars - 1);
      const dist = Math.abs(ratio - state.mouseX);
      const focusBoost = Math.exp(-dist * dist * 16) * (0.45 + state.energy * 0.4);
      const wave =
        0.25 +
        0.28 * Math.abs(Math.sin(state.t * 2.3 + i * 0.45)) +
        0.16 * Math.abs(Math.cos(state.t * 1.5 - i * 0.25));
      const barH = Math.min(h * 0.62, (wave + focusBoost) * h * 0.52);
      const x = padX + i * (barW + gap);
      const y = baseY - barH;

      ctx.fillStyle = dist < 0.14 ? palette.primary : palette.secondary;
      ctx.fillRect(x, y, barW, barH);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y - 4, barW, 2);
    }
    ctx.restore();

    if (readoutEl) {
      readoutEl.style.color = "";
      const peakDb = (-12 + state.mouseY * 12 + state.energy * 4).toFixed(1);
      readoutEl.textContent = `PEAK ${peakDb}dB`;
    }
  }

  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  let rafId = 0;
  let inView = true;

  function shouldAnimate() {
    return !reducedMotionQuery.matches && !document.hidden && inView && canvas.offsetParent !== null;
  }

  function renderFrame() {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;

    const palette = getPalette();
    drawGrid(w, h, palette);
    if (state.mode === "ecg") drawEcg(w, h);
    else if (state.mode === "harmonic") drawHarmonic(w, h, palette);
    else if (state.mode === "lissajous") drawLissajous(w, h, palette);
    else drawPulse(w, h, palette);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function loop() {
    if (!shouldAnimate()) {
      rafId = 0;
      return;
    }

    state.t += 0.022;
    state.ecgScroll += 0.016;
    state.mouseX += (state.targetX - state.mouseX) * 0.08;
    state.mouseY += (state.targetY - state.mouseY) * 0.08;
    state.energy *= 0.94;

    renderFrame();
    rafId = requestAnimationFrame(loop);
  }

  function syncAnimation() {
    if (shouldAnimate()) {
      if (!rafId) rafId = requestAnimationFrame(loop);
    } else {
      stopLoop();
      renderFrame();
    }
  }

  // 鼠标在示波器上左右悬停滑动：在未点击锁定时直接按横向位置切换「平静 / 熬夜 / 爆肝 / 破防」
  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    state.hovering = true;
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    state.targetX = rx;
    state.targetY = ry;

    if (state.mode === "ecg" && !state.ecgLockByClick) {
      const idx = Math.min(ECG_STAGES.length - 1, Math.floor(rx * ECG_STAGES.length));
      setEcgStage(idx);
    }
  });

  canvas.addEventListener("mouseleave", () => {
    state.hovering = false;
    state.targetX = 0.5;
    state.targetY = 0.5;
    if (state.mode === "ecg" && !state.ecgLockByClick) {
      setEcgStage(0);
    }
  });

  // 点击屏幕或血条：循环切换并锁定档位（再次切回平静时解除锁定恢复悬停感应）
  function cycleEcgStage() {
    if (state.mode !== "ecg") {
      state.energy = 1;
      if (!rafId) renderFrame();
      return;
    }
    const nextIdx = (state.ecgStageIdx + 1) % ECG_STAGES.length;
    state.ecgLockByClick = nextIdx !== 0;
    setEcgStage(nextIdx);
  }

  canvas.addEventListener("click", cycleEcgStage);
  ecgHudEl?.addEventListener("click", cycleEcgStage);

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      state.energy = 0.8;
      modeButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
      syncEcgHud();
      if (!rafId) renderFrame();
    });
  });

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", () => {
      syncEcgHud();
      syncAnimation();
    });
  }

  document.addEventListener("visibilitychange", syncAnimation);

  if (typeof IntersectionObserver === "function") {
    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        syncAnimation();
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);
  }

  if (typeof MutationObserver === "function") {
    new MutationObserver(() => {
      if (!rafId) renderFrame();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  window.addEventListener("caesar:scope-toggle", () => {
    resizeCanvas();
    syncAnimation();
    if (!rafId && canvas.offsetParent !== null) renderFrame();
  });

  window.addEventListener("caesar:scope-pulse", () => {
    cycleEcgStage();
  });

  window.addEventListener("resize", () => {
    resizeCanvas();
    syncAnimation();
    if (!rafId && canvas.offsetParent !== null) renderFrame();
  });
  resizeCanvas();
  syncEcgHud();
  syncAnimation();
})();
