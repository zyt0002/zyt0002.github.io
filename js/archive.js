(() => {
  const DEFAULT_DAY_DETAIL = "悬停或点击格子查看当天文章";

  // 日期直接来自发布记录，统一按公历排布，避免受浏览器时区、夏令时影响。
  function calendar(year, entries, fold) {
    if (!fold) return;
    const days = new Map();
    for (const entry of entries) {
      const rawDate = entry.querySelector("time")?.dateTime || "";
      const date = rawDate.slice(0, 10);
      if (!date) continue;
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(entry);
    }

    const hint = fold.querySelector(".activity-summary .hint");
    if (hint) hint.textContent = `已发布 ${days.size} 天`;

    const detail = fold.querySelector(".day-detail");
    if (detail) detail.textContent = DEFAULT_DAY_DETAIL;

    const grid = fold.querySelector(".calendar");
    if (!grid) return;
    grid.replaceChildren();

    for (const start of [0, 6]) {
      const half = document.createElement("div");
      half.className = "half";
      const first = new Date(Date.UTC(year, start, 1));
      const offset = (first.getUTCDay() + 6) % 7;
      const end = Date.UTC(year, start + 6, 1);
      let i = offset;
      for (const day = first; day.getTime() < end; day.setUTCDate(day.getUTCDate() + 1), i++) {
        const column = Math.floor(i / 7) + 1;
        if (day.getUTCDate() === 1) {
          const label = document.createElement("span");
          label.style.gridArea = `1 / ${column}`;
          label.textContent = day.getUTCMonth() + 1 + "月";
          half.append(label);
        }
        const date = day.toISOString().slice(0, 10);
        const list = days.get(date);
        const cell = document.createElement(list ? "a" : "i");
        cell.style.gridArea = `${i % 7 + 2} / ${column}`;
        cell.title = `${date} · ${list?.length || 0} 篇`;
        if (list) {
          cell.dataset.level = Math.min(list.length, 3);
          cell.href = "#" + encodeURIComponent(list[0].id);
          cell.setAttribute("aria-label", cell.title + "，跳到当天文章");
          if (detail) {
            for (const event of ["mouseenter", "focus"]) {
              cell.addEventListener(event, () => { detail.textContent = cell.title; });
            }
            for (const event of ["mouseleave", "blur"]) {
              cell.addEventListener(event, () => { detail.textContent = DEFAULT_DAY_DETAIL; });
            }
          }
        }
        half.append(cell);
      }
      grid.append(half);
    }
    fold.hidden = false;
  }

  function filter() {
    const tag = new URL(location.href).searchParams.get("tag") || "";
    document.title = (tag ? tag + " · " : "") + "文章归档 · Caesar";
    document.querySelectorAll(".filters a").forEach(link => {
      if (link.dataset.tag === tag) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    let total = 0;
    for (const year of document.querySelectorAll(".year")) {
      const matches = [];
      let units = 0;
      for (const entry of year.querySelectorAll(".entry")) {
        entry.hidden = !!tag && ![...entry.querySelectorAll(".post-tag")].some(link => link.textContent === tag);
        if (!entry.hidden) {
          matches.push(entry);
          units += Number(entry.dataset.units);
        }
      }
      for (const month of year.querySelectorAll(".month")) {
        month.hidden = !month.querySelector(".entry:not([hidden])");
      }
      year.hidden = matches.length === 0;
      total += matches.length;
      if (year.hidden) continue;
      year.querySelector(".totals").textContent = `${matches.length} 篇 · 站内 ${units.toLocaleString("zh-CN")} 字`;
      calendar(Number(year.dataset.year), matches, year.querySelector(".activity-fold"));
    }
    document.querySelector("#empty").hidden = total > 0;
  }

  document.querySelector(".filters").addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    history.pushState(null, "", link.href);
    filter();
  });
  window.addEventListener("popstate", filter);
  filter();

  // =========================================================================
  // 站内文章实时阅读量（仅单次 metrics/expanded 请求，与 /stats/ 共享 token 缓存）
  // =========================================================================
  const UMAMI_API_BASE = "https://cloud.umami.is/analytics/us/api";
  const UMAMI_SHARE_ID = "lWm9n85CsfTRxxIl";
  const SITE_START_AT = 1735689600000;
  const TOKEN_CACHE_KEY = "caesar_umami_share_token_v1";
  const VIEWS_CACHE_KEY = "caesar_umami_archive_views_v1";
  const TOKEN_TTL_MS = 30 * 60 * 1000;
  const VIEWS_TTL_MS = 2 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 8000;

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
    const share = await fetchJson(`${UMAMI_API_BASE}/share/${UMAMI_SHARE_ID}`);
    if (!share || !share.websiteId || !share.token) {
      throw new Error("Invalid Umami share payload");
    }
    const auth = { websiteId: share.websiteId, token: share.token };
    writeCache(TOKEN_CACHE_KEY, auth);
    return auth;
  }

  async function fetchPathViews() {
    const cached = readCache(VIEWS_CACHE_KEY, VIEWS_TTL_MS);
    if (cached && typeof cached === "object") return cached;

    const requestMetrics = auth => {
      const url = `${UMAMI_API_BASE}/websites/${encodeURIComponent(auth.websiteId)}/metrics/expanded?startAt=${SITE_START_AT}&endAt=${Date.now()}&type=path&limit=500`;
      return fetchJson(url, {
        "x-umami-share-token": auth.token,
        "x-umami-share-context": "1"
      });
    };

    let auth = await getShareAuth(false);
    let metricsRes;
    try {
      metricsRes = await requestMetrics(auth);
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        clearCache(TOKEN_CACHE_KEY);
        auth = await getShareAuth(true);
        metricsRes = await requestMetrics(auth);
      } else {
        throw err;
      }
    }

    const pathViews = Object.create(null);
    if (Array.isArray(metricsRes)) {
      for (const item of metricsRes) {
        const key = normalizePath(item?.name);
        if (!key) continue;
        pathViews[key] = (pathViews[key] || 0) + metricNum(item.pageviews);
      }
    }

    writeCache(VIEWS_CACHE_KEY, pathViews);
    return pathViews;
  }

  async function loadEntryViews() {
    if (typeof fetch !== "function") return;
    const localEntries = [...document.querySelectorAll(".entry[data-views-path]")];
    if (!localEntries.length) return;
    try {
      const pathViews = await fetchPathViews();
      if (!pathViews || typeof pathViews !== "object") return;
      for (const entry of localEntries) {
        const slot = entry.querySelector(".entry-views");
        if (!slot) continue;
        const key = normalizePath(entry.dataset.viewsPath || "");
        const views = pathViews[key] || 0;
        slot.textContent = `${views.toLocaleString("zh-CN")} 次阅读`;
        slot.hidden = false;
      }
    } catch {
      // 网络异常或广告拦截时静默降级，保持归档页主体完整无报错
    }
  }

  loadEntryViews();
})();
