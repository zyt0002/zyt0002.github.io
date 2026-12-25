(() => {
  // 站点统计数据客户端（直连公开统计端点，带会话缓存、超时保护与离线降级）
  const ANALYTICS_API_BASE = "https://cloud.umami.is/analytics/us/api";
  const ANALYTICS_SHARE_ID = "lWm9n85CsfTRxxIl";
  const SITE_START_AT = 1735689600000;
  const TOKEN_CACHE_KEY = "caesar_stats_token_v1";
  const DATA_CACHE_KEY = "caesar_stats_board_v1";
  const TOKEN_TTL_MS = 30 * 60 * 1000;
  const DATA_TTL_MS = 2 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 8000;
  const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
  const SVG_NS = "http://www.w3.org/2000/svg";

  function readCache(key, ttlMs) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.ts !== "number" || Date.now() - parsed.ts > ttlMs) {
        sessionStorage.removeItem(key);
        return null;
      }
      return parsed.data ?? null;
    } catch {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // 隐私模式或存储受限时静默忽略
    }
  }

  function clearCache(key) {
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }

  function metricNum(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (value && typeof value === "object" && typeof value.value === "number") return value.value;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function formatInt(num) {
    return metricNum(num).toLocaleString("zh-CN");
  }

  function formatDateDisplay(raw) {
    const str = String(raw || "").trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str.replace(/-/g, ".") : str;
  }

  function normalizePath(raw) {
    if (!raw || typeof raw !== "string") return "";
    let p = raw.trim();
    if (!p) return "";
    if (p.startsWith("/#")) return p;
    p = p.split(/[?#]/)[0];
    if (!p) return "";
    try {
      p = decodeURIComponent(p);
    } catch {}
    if (!p.startsWith("/")) p = "/" + p;
    p = p.replace(/\/index\.html$/i, "/");
    p = p.replace(/\/+$/, "");
    return p || "/";
  }

  function readEmbeddedPosts() {
    const el = document.getElementById("stats-posts-data");
    if (!el) return [];
    try {
      const parsed = JSON.parse(el.textContent || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function buildLast7DaysWindow(nowMs) {
    const shanghaiNow = new Date(nowMs + SHANGHAI_OFFSET_MS);
    const y = shanghaiNow.getUTCFullYear();
    const m = shanghaiNow.getUTCMonth();
    const d = shanghaiNow.getUTCDate();
    const start7d = Date.UTC(y, m, d - 6, 0, 0, 0, 0) - SHANGHAI_OFFSET_MS;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const dayUtc = new Date(Date.UTC(y, m, d - 6 + i));
      const key = dayUtc.toISOString().slice(0, 10);
      days.push({ key, label: key.slice(5).replace("-", ".") });
    }
    return { start7d, days, todayKey: days[6].key };
  }

  async function fetchJson(url, headers) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: headers || undefined,
        signal: controller ? controller.signal : undefined
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function getShareAuth(forceRefresh) {
    if (!forceRefresh) {
      const cached = readCache(TOKEN_CACHE_KEY, TOKEN_TTL_MS);
      if (cached && cached.websiteId && cached.token) return cached;
    }
    const share = await fetchJson(`${ANALYTICS_API_BASE}/share/${ANALYTICS_SHARE_ID}`);
    if (!share || !share.websiteId || !share.token) {
      throw new Error("Invalid share payload");
    }
    const auth = { websiteId: share.websiteId, token: share.token };
    writeCache(TOKEN_CACHE_KEY, auth);
    return auth;
  }

  async function fetchStatsData(windowInfo, forceRefresh) {
    if (!forceRefresh) {
      const cached = readCache(DATA_CACHE_KEY, DATA_TTL_MS);
      if (cached && cached.todayKey === windowInfo.todayKey && Array.isArray(cached.series7d)) {
        return cached;
      }
    }

    const requestAll = async auth => {
      const now = Date.now();
      const base = `${ANALYTICS_API_BASE}/websites/${encodeURIComponent(auth.websiteId)}`;
      const headers = {
        "x-umami-share-token": auth.token,
        "x-umami-share-context": "1"
      };
      return Promise.all([
        fetchJson(`${base}/stats?startAt=${SITE_START_AT}&endAt=${now}`, headers),
        fetchJson(
          `${base}/pageviews?startAt=${windowInfo.start7d}&endAt=${now}&unit=day&timezone=Asia%2FShanghai`,
          headers
        ),
        fetchJson(
          `${base}/metrics/expanded?startAt=${SITE_START_AT}&endAt=${now}&type=path&limit=500`,
          headers
        )
      ]);
    };

    let auth = await getShareAuth(Boolean(forceRefresh));
    let statsRes;
    let pvRes;
    let metricsRes;
    try {
      [statsRes, pvRes, metricsRes] = await requestAll(auth);
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        clearCache(TOKEN_CACHE_KEY);
        auth = await getShareAuth(true);
        [statsRes, pvRes, metricsRes] = await requestAll(auth);
      } else {
        throw err;
      }
    }

    const pvByDay = new Map();
    const sessByDay = new Map();
    for (const item of pvRes?.pageviews || []) {
      const key = String(item?.x || "").slice(0, 10);
      if (key) pvByDay.set(key, (pvByDay.get(key) || 0) + metricNum(item.y));
    }
    for (const item of pvRes?.sessions || []) {
      const key = String(item?.x || "").slice(0, 10);
      if (key) sessByDay.set(key, (sessByDay.get(key) || 0) + metricNum(item.y));
    }

    const series7d = windowInfo.days.map(day => ({
      key: day.key,
      label: day.label,
      pv: pvByDay.get(day.key) || 0,
      sessions: sessByDay.get(day.key) || 0
    }));

    const pathViews = Object.create(null);
    if (Array.isArray(metricsRes)) {
      for (const item of metricsRes) {
        const key = normalizePath(item?.name);
        if (!key) continue;
        pathViews[key] = (pathViews[key] || 0) + metricNum(item.pageviews);
      }
    }

    const aggregated = {
      todayKey: windowInfo.todayKey,
      stats: {
        pageviews: metricNum(statsRes?.pageviews),
        visitors: metricNum(statsRes?.visitors),
        visits: metricNum(statsRes?.visits)
      },
      series7d,
      pathViews
    };
    writeCache(DATA_CACHE_KEY, aggregated);
    return aggregated;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  function niceAxisMax(maxVal) {
    if (maxVal <= 4) return 4;
    const rawStep = maxVal / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let niceNorm;
    if (norm <= 1) niceNorm = 1;
    else if (norm <= 2) niceNorm = 2;
    else if (norm <= 2.5) niceNorm = 2.5;
    else if (norm <= 5) niceNorm = 5;
    else niceNorm = 10;
    const step = Math.ceil(niceNorm * mag);
    return step * 4;
  }

  function renderTrendChart(container, metaEl, series) {
    if (!container || !series.length) return;
    const total7d = series.reduce((sum, item) => sum + item.pv, 0);
    let peak = series[0];
    let peakIdx = 0;
    series.forEach((item, idx) => {
      if (item.pv >= peak.pv) {
        peak = item;
        peakIdx = idx;
      }
    });

    const defaultMeta = peak.pv > 0
      ? `7日合计 ${formatInt(total7d)} · 峰值 ${formatInt(peak.pv)} (${peak.label})`
      : `7日合计 ${formatInt(total7d)}`;
    if (metaEl) metaEl.textContent = defaultMeta;

    const W = 640;
    const H = 224;
    const padL = 48;
    const padR = 24;
    const padT = 28;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const yMax = niceAxisMax(peak.pv);
    const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;

    const points = series.map((item, idx) => ({
      ...item,
      x: padL + idx * stepX,
      y: padT + plotH - (item.pv / yMax) * plotH
    }));

    const svg = svgEl("svg", {
      class: "stats-svg",
      viewBox: `0 0 ${W} ${H}`,
      role: "img",
      "aria-label": `最近 7 天阅读趋势折线图，${defaultMeta}`
    });

    const defs = svgEl("defs");
    const grad = svgEl("linearGradient", {
      id: "stats-area-grad",
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1"
    });
    grad.append(
      svgEl("stop", { offset: "0%", class: "stats-grad-top" }),
      svgEl("stop", { offset: "100%", class: "stats-grad-bottom" })
    );
    defs.append(grad);
    svg.append(defs);

    const gridGroup = svgEl("g", { class: "stats-grid-lines" });
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((yMax / 4) * i);
      const y = padT + plotH - (plotH / 4) * i;
      gridGroup.append(
        svgEl("line", {
          x1: padL,
          y1: y.toFixed(1),
          x2: W - padR,
          y2: y.toFixed(1),
          class: i === 0 ? "stats-axis-base" : "stats-grid-line"
        })
      );
      const yLabel = svgEl("text", {
        x: padL - 10,
        y: (y + 3.5).toFixed(1),
        "text-anchor": "end",
        class: "stats-ylabel mono"
      });
      yLabel.textContent = formatInt(val);
      gridGroup.append(yLabel);
    }
    svg.append(gridGroup);

    const crosshair = svgEl("line", {
      x1: padL,
      y1: padT,
      x2: padL,
      y2: padT + plotH,
      class: "stats-crosshair"
    });
    svg.append(crosshair);

    const lineD = points
      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(" ");
    const baselineY = (padT + plotH).toFixed(1);
    const areaD = `${lineD} L${points[points.length - 1].x.toFixed(1)},${baselineY} L${points[0].x.toFixed(1)},${baselineY} Z`;

    svg.append(
      svgEl("path", { d: areaD, class: "stats-area", fill: "url(#stats-area-grad)" }),
      svgEl("path", { d: lineD, class: "stats-line" })
    );

    const xLabels = [];
    const valLabels = [];
    const pointGroups = [];
    const hitHalfW = Math.max(24, stepX / 2);

    const setActive = activeIndex => {
      points.forEach((pt, idx) => {
        const active = idx === activeIndex;
        pointGroups[idx].classList.toggle("is-active", active);
        xLabels[idx].classList.toggle("is-active", active);
        valLabels[idx].classList.toggle("is-active", active);
      });
      if (activeIndex >= 0 && points[activeIndex]) {
        const pt = points[activeIndex];
        crosshair.setAttribute("x1", pt.x.toFixed(1));
        crosshair.setAttribute("x2", pt.x.toFixed(1));
        crosshair.classList.add("is-visible");
        if (metaEl) {
          metaEl.textContent = `${pt.key} · ${formatInt(pt.pv)} 次阅读 · ${formatInt(pt.sessions)} 访次`;
        }
      } else {
        crosshair.classList.remove("is-visible");
        if (metaEl) metaEl.textContent = defaultMeta;
      }
    };

    const labelsGroup = svgEl("g", { class: "stats-xlabels" });
    const valuesGroup = svgEl("g", { class: "stats-vlabels" });
    const pointsLayer = svgEl("g", { class: "stats-points" });

    points.forEach((pt, idx) => {
      const xLabel = svgEl("text", {
        x: pt.x.toFixed(1),
        y: (H - 10).toFixed(1),
        "text-anchor": "middle",
        class: "stats-xlabel mono"
      });
      xLabel.textContent = pt.label;
      labelsGroup.append(xLabel);
      xLabels.push(xLabel);

      const valY = Math.max(16, pt.y - 11);
      const valLabel = svgEl("text", {
        x: pt.x.toFixed(1),
        y: valY.toFixed(1),
        "text-anchor": "middle",
        class: `stats-vlabel mono${idx === peakIdx && pt.pv > 0 ? " is-peak" : ""}`
      });
      valLabel.textContent = formatInt(pt.pv);
      valuesGroup.append(valLabel);
      valLabels.push(valLabel);

      const g = svgEl("g", {
        class: "stats-point-group",
        tabindex: "0",
        role: "button",
        "aria-label": `${pt.key}：${pt.pv} 次阅读，${pt.sessions} 访次`
      });
      const hitX = Math.max(padL - 10, pt.x - hitHalfW);
      const hitRight = Math.min(W - padR + 10, pt.x + hitHalfW);
      const hitRect = svgEl("rect", {
        x: hitX.toFixed(1),
        y: padT - 10,
        width: Math.max(16, hitRight - hitX).toFixed(1),
        height: plotH + 20,
        class: "stats-hit"
      });
      const halo = svgEl("circle", {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: "9.5",
        class: "stats-dot-halo"
      });
      const dot = svgEl("circle", {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: "4.2",
        class: "stats-dot"
      });
      g.append(hitRect, halo, dot);

      g.addEventListener("mouseenter", () => setActive(idx));
      g.addEventListener("focus", () => setActive(idx));
      g.addEventListener("click", () => setActive(idx));
      g.addEventListener("blur", () => {
        setTimeout(() => {
          if (!svg.contains(document.activeElement)) setActive(-1);
        }, 0);
      });

      pointsLayer.append(g);
      pointGroups.push(g);
    });

    svg.addEventListener("mouseleave", () => {
      if (!svg.contains(document.activeElement)) setActive(-1);
    });

    svg.append(labelsGroup, valuesGroup, pointsLayer);
    container.replaceChildren(svg);
  }

  function renderTopPosts(listEl, metaEl, localPosts, pathViews) {
    if (!listEl) return;
    if (!localPosts.length) {
      if (metaEl) metaEl.textContent = "暂无站内文章";
      const empty = document.createElement("li");
      empty.className = "stats-empty-item";
      empty.textContent = "暂无可统计的站内文章。";
      listEl.replaceChildren(empty);
      return;
    }

    const ranked = localPosts
      .map(post => {
        const normPath = normalizePath(post.url);
        return {
          title: post.title || post.url,
          href: post.url,
          date: post.date || "",
          views: pathViews[normPath] || 0
        };
      })
      .sort((a, b) => (b.views - a.views) || b.date.localeCompare(a.date))
      .slice(0, 10);

    if (metaEl) {
      metaEl.textContent = localPosts.length > 10
        ? `TOP 10 / 站内 ${formatInt(localPosts.length)} 篇`
        : `站内 ${formatInt(localPosts.length)} 篇`;
    }

    const maxViews = ranked[0]?.views || 0;
    const frag = document.createDocumentFragment();
    ranked.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = "stats-top-item";

      const link = document.createElement("a");
      link.className = "stats-top-link";
      link.href = item.href;

      const row = document.createElement("div");
      row.className = "stats-top-row";

      const rank = document.createElement("span");
      rank.className = "stats-rank mono";
      rank.textContent = String(index + 1).padStart(2, "0");
      if (index < 3) rank.dataset.top = "true";

      const titleWrap = document.createElement("div");
      titleWrap.className = "stats-top-title-wrap";

      const title = document.createElement("span");
      title.className = "stats-top-title";
      title.textContent = item.title;
      title.title = item.title;

      titleWrap.append(title);

      const meta = document.createElement("div");
      meta.className = "stats-top-meta";

      if (item.date) {
        const dateEl = document.createElement("time");
        dateEl.className = "stats-top-date mono";
        dateEl.dateTime = item.date;
        dateEl.textContent = formatDateDisplay(item.date);
        meta.append(dateEl);
      }

      const count = document.createElement("span");
      count.className = "stats-top-views mono";
      count.textContent = `${formatInt(item.views)} 次阅读`;
      meta.append(count);

      row.append(rank, titleWrap, meta);

      const track = document.createElement("div");
      track.className = "stats-bar-track";
      track.setAttribute("aria-hidden", "true");

      const fill = document.createElement("span");
      fill.className = "stats-bar-fill";
      const pct = maxViews > 0 && item.views > 0
        ? Math.max(4, Math.round((item.views / maxViews) * 1000) / 10)
        : 0;
      fill.style.width = `${pct}%`;
      if (index < 3) fill.dataset.top = "true";
      track.append(fill);

      link.append(row, track);
      li.append(link);
      frag.append(li);
    });

    listEl.replaceChildren(frag);
  }

  function renderOfflineState(board, notice, badge, localPosts) {
    board.classList.remove("is-loading");
    board.classList.add("is-offline");
    board.setAttribute("aria-busy", "false");

    if (notice) notice.hidden = false;
    if (badge) {
      badge.dataset.state = "offline";
      const label = badge.querySelector(".stats-live-text");
      if (label) label.textContent = "离线模式";
    }

    for (const key of ["pv", "uv", "pv7d"]) {
      const node = board.querySelector(`[data-kpi="${key}"]`);
      if (node) node.textContent = "—";
    }
    const pvSub = board.querySelector('[data-kpi-sub="pv"]');
    if (pvSub) pvSub.textContent = "等待数据连接";
    const pv7dSub = board.querySelector('[data-kpi-sub="pv7d"]');
    if (pv7dSub) pv7dSub.textContent = "暂未获取趋势";

    const trendMeta = document.getElementById("stats-trend-meta");
    if (trendMeta) trendMeta.textContent = "暂不可用";
    const chartWrap = document.getElementById("stats-trend-chart");
    if (chartWrap) {
      const p = document.createElement("p");
      p.className = "stats-offline-placeholder";
      p.textContent = "未能拉取近 7 天访问趋势，可稍后点击上方「重新获取」。";
      chartWrap.replaceChildren(p);
    }

    const topMeta = document.getElementById("stats-top-meta");
    if (topMeta) topMeta.textContent = `站内 ${formatInt(localPosts.length)} 篇`;
    const topList = document.getElementById("stats-top-list");
    if (topList) {
      const li = document.createElement("li");
      li.className = "stats-empty-item";
      li.textContent = "热门文章阅读排行需要实时统计数据支持，当前处于离线状态。";
      topList.replaceChildren(li);
    }
  }

  function setLoadingState(board, notice, badge) {
    board.classList.remove("is-offline", "is-ready");
    board.classList.add("is-loading");
    board.setAttribute("aria-busy", "true");
    if (notice) notice.hidden = true;
    const trendMeta = document.getElementById("stats-trend-meta");
    if (trendMeta) trendMeta.textContent = "数据加载中…";
    if (badge) {
      badge.dataset.state = "loading";
      const label = badge.querySelector(".stats-live-text");
      if (label) label.textContent = "数据同步中";
    }
  }

  async function loadStatsPage(forceRefresh) {
    const board = document.getElementById("stats-board");
    const notice = document.getElementById("stats-notice");
    const badge = document.getElementById("stats-live-badge");
    if (!board) return;

    const localPosts = readEmbeddedPosts();
    if (forceRefresh) {
      clearCache(DATA_CACHE_KEY);
      setLoadingState(board, notice, badge);
    }

    if (typeof fetch !== "function") {
      renderOfflineState(board, notice, badge, localPosts);
      return;
    }

    try {
      const windowInfo = buildLast7DaysWindow(Date.now());
      const data = await fetchStatsData(windowInfo, Boolean(forceRefresh));
      if (!data || !data.stats || !Array.isArray(data.series7d)) {
        throw new Error("Empty analytics data");
      }

      const pv7d = data.series7d.reduce((sum, item) => sum + item.pv, 0);
      const avg7d = Math.round(pv7d / data.series7d.length);
      let peak7d = 0;
      for (const item of data.series7d) {
        if (item.pv > peak7d) peak7d = item.pv;
      }

      const kpiMap = {
        pv: formatInt(data.stats.pageviews),
        uv: formatInt(data.stats.visitors),
        pv7d: formatInt(pv7d),
        posts: formatInt(localPosts.length)
      };
      for (const [key, text] of Object.entries(kpiMap)) {
        const node = board.querySelector(`[data-kpi="${key}"]`);
        if (node) node.textContent = text;
      }

      const pvSub = board.querySelector('[data-kpi-sub="pv"]');
      if (pvSub) {
        pvSub.textContent = data.stats.visits > 0
          ? `累计 ${formatInt(data.stats.visits)} 次访次`
          : "累计页面浏览";
      }
      const pv7dSub = board.querySelector('[data-kpi-sub="pv7d"]');
      if (pv7dSub) {
        pv7dSub.textContent = `日均 ${formatInt(avg7d)} · 峰值 ${formatInt(peak7d)}`;
      }

      renderTrendChart(
        document.getElementById("stats-trend-chart"),
        document.getElementById("stats-trend-meta"),
        data.series7d
      );
      renderTopPosts(
        document.getElementById("stats-top-list"),
        document.getElementById("stats-top-meta"),
        localPosts,
        data.pathViews || {}
      );

      board.classList.remove("is-loading", "is-offline");
      board.setAttribute("aria-busy", "false");
      if (notice) notice.hidden = true;
      if (badge) {
        badge.dataset.state = "live";
        const label = badge.querySelector(".stats-live-text");
        if (label) label.textContent = "实时数据";
      }
      requestAnimationFrame(() => board.classList.add("is-ready"));
    } catch {
      renderOfflineState(board, notice, badge, localPosts);
    }
  }

  const retryBtn = document.getElementById("stats-retry");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => {
      loadStatsPage(true);
    });
  }

  loadStatsPage(false);
})();
