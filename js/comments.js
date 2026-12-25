(() => {
  "use strict";

  // ==========================================================================
  // Giscus 评论区配置（基于 GitHub Discussions）
  // ==========================================================================
  const GISCUS_CONFIG = {
    repo: "zyt0002/zyt0002.github.io",
    repoId: "R_kgDOHhotZQ",
    category: "Announcements",
    categoryId: "DIC_kwDOHhotZc4DOVCA",
    mapping: "pathname",
    strict: "0",
    reactionsEnabled: "1",
    emitMetadata: "0",
    inputPosition: "bottom",
    lang: "zh-CN",
    loading: "lazy",
  };

  const GISCUS_ORIGIN = "https://giscus.app";
  const GISCUS_SCRIPT_SRC = "https://giscus.app/client.js";

  function getGiscusTheme() {
    return document.documentElement.dataset.theme === "dark"
      ? "noborder_dark"
      : "noborder_light";
  }

  function resolveConfig(container) {
    const ds = (container && container.dataset) || {};
    return {
      repo: (ds.repo || GISCUS_CONFIG.repo || "").trim(),
      repoId: (ds.repoId || GISCUS_CONFIG.repoId || "").trim(),
      category: (ds.category || GISCUS_CONFIG.category || "").trim(),
      categoryId: (ds.categoryId || GISCUS_CONFIG.categoryId || "").trim(),
      mapping: (ds.mapping || GISCUS_CONFIG.mapping || "pathname").trim(),
      strict: (ds.strict || GISCUS_CONFIG.strict || "0").trim(),
      reactionsEnabled: (
        ds.reactionsEnabled ||
        GISCUS_CONFIG.reactionsEnabled ||
        "1"
      ).trim(),
      emitMetadata: (
        ds.emitMetadata ||
        GISCUS_CONFIG.emitMetadata ||
        "0"
      ).trim(),
      inputPosition: (
        ds.inputPosition ||
        GISCUS_CONFIG.inputPosition ||
        "bottom"
      ).trim(),
      lang: (ds.lang || GISCUS_CONFIG.lang || "zh-CN").trim(),
      loading: (ds.loading || GISCUS_CONFIG.loading || "lazy").trim(),
    };
  }

  function postThemeToGiscus(container) {
    const iframe =
      (container && container.querySelector("iframe.giscus-frame")) ||
      document.querySelector("iframe.giscus-frame");
    if (!iframe || !iframe.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        {
          giscus: {
            setConfig: {
              theme: getGiscusTheme(),
            },
          },
        },
        GISCUS_ORIGIN
      );
    } catch {
      // 忽略跨域 postMessage 异常
    }
  }

  function createArrowIcon() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "14");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M7 17 17 7M9 7h8v8");
    svg.append(path);
    return svg;
  }

  function renderStandbyCard(container, config) {
    const repoUrl = `https://github.com/${config.repo}`;
    const pageTitle = (document.title || "").replace(/\s*[·|-]\s*Caesar\s*$/, "").trim();
    const issueTitle = pageTitle ? `[文章讨论] ${pageTitle}` : "[文章讨论]";
    const issueBody = `文章链接：${location.origin}${location.pathname}\n\n留言内容：\n`;
    const newIssueUrl =
      `${repoUrl}/issues/new?title=${encodeURIComponent(issueTitle)}` +
      `&body=${encodeURIComponent(issueBody)}`;
    const discussionsUrl = `${repoUrl}/discussions`;

    container.classList.add("is-standby");
    container.textContent = "";

    const card = document.createElement("div");
    card.className = "comments-placeholder";

    const statusRow = document.createElement("div");
    statusRow.className = "comments-status mono";

    const dot = document.createElement("span");
    dot.className = "comments-status-dot";
    dot.setAttribute("aria-hidden", "true");

    const label = document.createElement("span");
    label.textContent = "GISCUS · STANDBY";

    statusRow.append(dot, label);

    const text = document.createElement("p");
    text.className = "comments-placeholder-text";
    text.textContent =
      "评论区基于 GitHub Discussions（Giscus）构建，当前仓库尚未启用 Discussions 频道。欢迎通过 GitHub 提交反馈、勘误或展开延伸讨论。";

    const actions = document.createElement("div");
    actions.className = "comments-actions";

    const issueLink = document.createElement("a");
    issueLink.className = "comments-action-btn is-primary";
    issueLink.href = newIssueUrl;
    issueLink.target = "_blank";
    issueLink.rel = "noopener noreferrer";
    issueLink.append(document.createTextNode("在 GitHub 提交反馈"), createArrowIcon());

    const discussionsLink = document.createElement("a");
    discussionsLink.className = "comments-action-btn";
    discussionsLink.href = discussionsUrl;
    discussionsLink.target = "_blank";
    discussionsLink.rel = "noopener noreferrer";
    discussionsLink.append(document.createTextNode("查看仓库讨论区"), createArrowIcon());

    actions.append(issueLink, discussionsLink);
    card.append(statusRow, text, actions);
    container.append(card);
  }

  function mountGiscus(container, config) {
    if (container.dataset.giscusMounted === "1") return;
    container.dataset.giscusMounted = "1";
    container.classList.remove("is-standby");
    container.classList.add("is-loading");
    container.textContent = "";

    const loadingNote = document.createElement("div");
    loadingNote.className = "comments-loading mono";
    const loadingDot = document.createElement("span");
    loadingDot.className = "comments-loading-dot";
    loadingDot.setAttribute("aria-hidden", "true");
    loadingNote.append(
      loadingDot,
      document.createTextNode("CONNECTING GITHUB DISCUSSIONS...")
    );
    container.append(loadingNote);

    const script = document.createElement("script");
    script.src = GISCUS_SCRIPT_SRC;
    script.async = true;
    script.crossOrigin = "anonymous";

    script.setAttribute("data-repo", config.repo);
    script.setAttribute("data-repo-id", config.repoId);
    script.setAttribute("data-category", config.category);
    script.setAttribute("data-category-id", config.categoryId);
    script.setAttribute("data-mapping", config.mapping);
    script.setAttribute("data-strict", config.strict);
    script.setAttribute("data-reactions-enabled", config.reactionsEnabled);
    script.setAttribute("data-emit-metadata", config.emitMetadata);
    script.setAttribute("data-input-position", config.inputPosition);
    script.setAttribute("data-theme", getGiscusTheme());
    script.setAttribute("data-lang", config.lang);
    script.setAttribute("data-loading", config.loading);

    const clearLoading = () => {
      container.classList.remove("is-loading");
      if (loadingNote.parentNode === container) {
        loadingNote.remove();
      }
    };

    script.addEventListener("error", () => {
      clearLoading();
      renderStandbyCard(container, config);
    });

    const onMessage = (event) => {
      if (event.origin !== GISCUS_ORIGIN) return;
      if (!event.data || typeof event.data !== "object" || !event.data.giscus) {
        return;
      }
      clearLoading();
      // 首次通信后同步一次当前主题，避免加载期间切换过浅深色导致不同步
      postThemeToGiscus(container);
    };
    window.addEventListener("message", onMessage);

    // 观察 iframe 插入以尽早移除加载提示
    const frameObserver = new MutationObserver(() => {
      const iframe = container.querySelector("iframe.giscus-frame");
      if (!iframe) return;
      frameObserver.disconnect();
      iframe.addEventListener(
        "load",
        () => {
          clearLoading();
          postThemeToGiscus(container);
        },
        { once: true }
      );
    });
    frameObserver.observe(container, { childList: true, subtree: true });

    // 监听文档主题切换，实时无刷新同步 Giscus 配色
    const themeObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.attributeName === "data-theme") {
          postThemeToGiscus(container);
          break;
        }
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    container.append(script);
  }

  function initComments() {
    const container = document.getElementById("giscus-thread");
    if (!container) return;

    const config = resolveConfig(container);

    // 未配置 categoryId 或 repoId 时，展示克制的工程风占位卡片，不加载无效 iframe
    if (!config.repo || !config.repoId || !config.categoryId) {
      renderStandbyCard(container, config);
      return;
    }

    const triggerTarget = document.getElementById("comments") || container;

    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              observer.disconnect();
              mountGiscus(container, config);
              break;
            }
          }
        },
        { rootMargin: "320px 0px" }
      );
      observer.observe(triggerTarget);
    } else {
      mountGiscus(container, config);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initComments, { once: true });
  } else {
    initComments();
  }
})();
