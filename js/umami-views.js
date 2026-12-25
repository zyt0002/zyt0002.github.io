(() => {
  "use strict";

  // ==========================================================================
  // Umami Cloud 零后端单页阅读量统计
  // 依赖 Umami 公开分享链接（CORS 原生支持），所有错误均静默降级
  // ==========================================================================
  const DEFAULT_SHARE_ID = "lWm9n85CsfTRxxIl";
  const DEFAULT_API_BASE = "https://cloud.umami.is/analytics/us/api";
  const STATS_START_AT = 1735689600000; // 2025-01-01T00:00:00Z
  const SHARE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 分钟
  const VIEW_CACHE_TTL_MS = 2 * 60 * 1000; // 2 分钟
  const REQUEST_TIMEOUT_MS = 8000;
  const BATCH_CONCURRENCY = 3;
  const METRICS_LIMIT = 500;

  if (typeof window === "undefined" || typeof fetch !== "function") return;

  const currentScript =
    document.currentScript ||
    document.querySelector('script[src*="umami-views"]');

  const SHARE_ID =
    (currentScript && currentScript.dataset && currentScript.dataset.shareId) ||
    DEFAULT_SHARE_ID;

  const API_BASE = (
    (currentScript && currentScript.dataset && currentScript.dataset.apiBase) ||
    DEFAULT_API_BASE
  ).replace(/\/+$/, "");

  const SHARE_STORAGE_KEY = `caesar_umami_share:${SHARE_ID}`;
  const VIEW_STORAGE_PREFIX = `caesar_umami_pv:${SHARE_ID}:`;

  // ---------- Storage Helpers ----------
  function readCache(key, ttlMs) {
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.fetchedAt !== "number") return null;
      if (Date.now() - parsed.fetchedAt > ttlMs) {
        sessionStorage.removeItem(key);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function writeCache(key, payload) {
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({ ...payload, fetchedAt: Date.now() })
      );
    } catch {
      // 无痕模式或存储空间满时静默忽略
    }
  }

  function clearCache(key) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  }

  // ---------- Path Helpers ----------
  function normalizePath(rawPath) {
    if (!rawPath || typeof rawPath !== "string") return "/";
    let pathname = rawPath.trim();
    try {
      if (/^https?:\/\//i.test(pathname)) {
        pathname = new URL(pathname).pathname;
      }
    } catch {
      // 非法 URL 时按普通路径处理
    }
    pathname = pathname.split(/[?#]/)[0] || "/";
    if (!pathname.startsWith("/")) pathname = "/" + pathname;
    pathname = pathname.replace(/\/index\.html$/i, "/");
    pathname = pathname.replace(/\/{2,}/g, "/");
    return pathname || "/";
  }

  function getPathCandidates(rawPath) {
    const normalized = normalizePath(rawPath);
    if (normalized === "/") return ["/"];

    const hasFileExt = /\/[^/]+\.[a-z0-9]{1,8}$/i.test(normalized);
    if (hasFileExt) return [normalized];

    const withSlash = normalized.endsWith("/") ? normalized : `${normalized}/`;
    const withoutSlash = withSlash.slice(0, -1);
    return withoutSlash ? [withSlash, withoutSlash] : [withSlash];
  }

  // ---------- Network Helpers ----------
  async function fetchJson(url, headers = {}) {
    const controller =
      typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : null;

    try {
      const res = await fetch(url, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        headers,
        signal: controller ? controller.signal : undefined,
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

  let sharePromise = null;

  async function getShareSession(forceRefresh = false) {
    if (!forceRefresh) {
      const cached = readCache(SHARE_STORAGE_KEY, SHARE_CACHE_TTL_MS);
      if (cached && cached.websiteId && cached.token) {
        return { websiteId: cached.websiteId, token: cached.token };
      }
      if (sharePromise) return sharePromise;
    } else {
      clearCache(SHARE_STORAGE_KEY);
      sharePromise = null;
    }

    sharePromise = (async () => {
      const data = await fetchJson(
        `${API_BASE}/share/${encodeURIComponent(SHARE_ID)}`
      );
      if (!data || !data.websiteId || !data.token) {
        throw new Error("Invalid share payload");
      }
      const session = {
        websiteId: String(data.websiteId),
        token: String(data.token),
      };
      writeCache(SHARE_STORAGE_KEY, session);
      return session;
    })();

    try {
      return await sharePromise;
    } catch (err) {
      sharePromise = null;
      throw err;
    }
  }

  function extractPageviews(stats) {
    if (!stats || typeof stats !== "object") return null;
    if (typeof stats.pageviews === "number" && Number.isFinite(stats.pageviews)) {
      return Math.max(0, Math.round(stats.pageviews));
    }
    if (
      stats.pageviews &&
      typeof stats.pageviews.value === "number" &&
      Number.isFinite(stats.pageviews.value)
    ) {
      return Math.max(0, Math.round(stats.pageviews.value));
    }
    return null;
  }

  async function requestPathStats(path, session, allowRetry = true) {
    const url =
      `${API_BASE}/websites/${encodeURIComponent(session.websiteId)}/stats` +
      `?startAt=${STATS_START_AT}&endAt=${Date.now()}&path=${encodeURIComponent(path)}`;

    try {
      const data = await fetchJson(url, {
        "x-umami-share-token": session.token,
        "x-umami-share-context": "1",
      });
      return extractPageviews(data);
    } catch (err) {
      if (allowRetry && (err.status === 401 || err.status === 403)) {
        const freshSession = await getShareSession(true);
        return requestPathStats(path, freshSession, false);
      }
      throw err;
    }
  }

  async function fetchSinglePathViews(rawPath) {
    const candidates = getPathCandidates(rawPath);
    const cacheKey = VIEW_STORAGE_PREFIX + candidates[0];
    const cached = readCache(cacheKey, VIEW_CACHE_TTL_MS);
    if (cached && typeof cached.pageviews === "number") {
      return cached.pageviews;
    }

    const session = await getShareSession();
    // 优先查询带尾斜杠的标准路径；若返回 0 再查一次无尾斜杠兼容旧路径
    let views = await requestPathStats(candidates[0], session);
    if (views === 0 && candidates.length > 1) {
      const altViews = await requestPathStats(candidates[1], session);
      if (typeof altViews === "number" && altViews > 0) {
        views = altViews;
      }
    }

    if (typeof views === "number") {
      writeCache(cacheKey, { pageviews: views });
    }
    return views;
  }

  async function fetchAllPathMetrics(allowRetry = true) {
    const session = await getShareSession();
    const url =
      `${API_BASE}/websites/${encodeURIComponent(session.websiteId)}/metrics` +
      `?startAt=${STATS_START_AT}&endAt=${Date.now()}&type=path&limit=${METRICS_LIMIT}`;

    try {
      const list = await fetchJson(url, {
        "x-umami-share-token": session.token,
        "x-umami-share-context": "1",
      });
      if (!Array.isArray(list)) return null;

      const map = new Map();
      for (const item of list) {
        if (!item || typeof item.x !== "string") continue;
        const count = Number(item.y);
        if (!Number.isFinite(count) || count < 0) continue;
        const primary = getPathCandidates(item.x)[0];
        map.set(primary, (map.get(primary) || 0) + Math.round(count));
      }
      return { map, complete: list.length < METRICS_LIMIT };
    } catch (err) {
      if (allowRetry && (err.status === 401 || err.status === 403)) {
        await getShareSession(true);
        return fetchAllPathMetrics(false);
      }
      return null;
    }
  }

  // ---------- DOM Rendering ----------
  function renderViews(el, views) {
    if (!el || typeof views !== "number" || !Number.isFinite(views) || views < 0) {
      return;
    }

    const formatted = views.toLocaleString("zh-CN");
    const formatMode = el.dataset && el.dataset.viewsFormat;

    el.textContent = "";
    const numEl = document.createElement("b");
    numEl.className = "views-num mono";
    numEl.textContent = formatted;

    if (formatMode === "number") {
      el.append(numEl);
    } else {
      el.append(numEl, document.createTextNode(" 次阅读"));
    }

    el.dataset.views = String(views);
    el.setAttribute("aria-label", `阅读量 ${formatted} 次`);
    el.hidden = false;
  }

  async function runWithConcurrency(items, limit, worker) {
    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(limit, items.length) },
      async () => {
        while (cursor < items.length) {
          const index = cursor++;
          try {
            await worker(items[index]);
          } catch {
            // 单项失败静默跳过
          }
        }
      }
    );
    await Promise.all(workers);
  }

  // ---------- Entry ----------
  async function initPageViews() {
    const singleEl = document.getElementById("page-views");
    const batchEls = Array.from(
      document.querySelectorAll("[data-views-path]")
    ).filter((el) => el !== singleEl);

    if (!singleEl && batchEls.length === 0) return;

    const tasks = [];

    if (singleEl) {
      const targetPath =
        (singleEl.dataset && singleEl.dataset.viewsPath) || location.pathname;
      tasks.push(
        fetchSinglePathViews(targetPath)
          .then((views) => {
            if (typeof views === "number") renderViews(singleEl, views);
          })
          .catch(() => {})
      );
    }

    if (batchEls.length > 0) {
      tasks.push(
        (async () => {
          const pending = [];
          for (const el of batchEls) {
            const raw = el.dataset.viewsPath;
            if (!raw) continue;
            const primary = getPathCandidates(raw)[0];
            const cached = readCache(
              VIEW_STORAGE_PREFIX + primary,
              VIEW_CACHE_TTL_MS
            );
            if (cached && typeof cached.pageviews === "number") {
              renderViews(el, cached.pageviews);
            } else {
              pending.push({ el, raw, primary });
            }
          }

          if (pending.length === 0) return;

          // 优先使用一次 metrics?type=path 批量查询，大幅减少请求数
          const metrics = await fetchAllPathMetrics();
          const fallback = [];

          if (metrics) {
            for (const item of pending) {
              if (metrics.map.has(item.primary)) {
                const count = metrics.map.get(item.primary);
                writeCache(VIEW_STORAGE_PREFIX + item.primary, {
                  pageviews: count,
                });
                renderViews(item.el, count);
              } else if (metrics.complete) {
                writeCache(VIEW_STORAGE_PREFIX + item.primary, {
                  pageviews: 0,
                });
                renderViews(item.el, 0);
              } else {
                fallback.push(item);
              }
            }
          } else {
            fallback.push(...pending);
          }

          if (fallback.length > 0) {
            const uniquePaths = Array.from(
              new Set(fallback.map((item) => item.primary))
            );
            const results = new Map();

            await runWithConcurrency(
              uniquePaths,
              BATCH_CONCURRENCY,
              async (primaryPath) => {
                const count = await fetchSinglePathViews(primaryPath);
                if (typeof count === "number") {
                  results.set(primaryPath, count);
                }
              }
            );

            for (const item of fallback) {
              if (results.has(item.primary)) {
                renderViews(item.el, results.get(item.primary));
              }
            }
          }
        })().catch(() => {})
      );
    }

    await Promise.allSettled(tasks);
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        initPageViews().catch(() => {});
      },
      { once: true }
    );
  } else {
    initPageViews().catch(() => {});
  }
})();
