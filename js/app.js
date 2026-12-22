/**
 * CAESAR // 0002 主应用逻辑（单中文极简版）
 * 个人项目 + 博客时间线 + 迷你终端
 */
(function () {
  const data = window.SITE_DATA || {
    profile: {},
    categories: [],
    projects: [],
    posts: []
  };

  const state = {
    activeCategory: "all",
    searchQuery: "",
    viewMode: "grid"
  };

  const els = {
    brandText: document.querySelector(".brand-text"),
    clock: document.getElementById("live-clock"),
    themeToggle: document.getElementById("theme-toggle"),
    themeLabel: document.getElementById("theme-label"),
    menuToggle: document.getElementById("menu-toggle"),
    mobileNav: document.getElementById("mobile-nav"),
    statusText: document.getElementById("status-text"),
    profileLocation: document.getElementById("profile-location"),
    heroAvatar: document.getElementById("hero-avatar"),
    heroHeadline: document.getElementById("hero-headline"),
    heroBio: document.getElementById("hero-bio"),
    heroLinks: document.getElementById("hero-links"),
    heroMetrics: document.getElementById("hero-metrics"),
    categoryFilters: document.getElementById("category-filters"),
    projectsContainer: document.getElementById("projects-container"),
    emptyState: document.getElementById("empty-state"),
    searchInput: document.getElementById("project-search"),
    resetFiltersBtn: document.getElementById("reset-filters-btn"),
    viewButtons: document.querySelectorAll(".view-btn"),
    postsContainer: document.getElementById("posts-container"),
    postsCount: document.getElementById("posts-count"),
    footerCopy: document.getElementById("footer-copy"),
    terminalOutput: document.getElementById("terminal-output"),
    terminalForm: document.getElementById("terminal-form"),
    terminalInput: document.getElementById("terminal-input"),
    detailModal: document.getElementById("detail-modal"),
    detailId: document.getElementById("detail-id"),
    detailBody: document.getElementById("detail-body"),
    postModal: document.getElementById("post-modal"),
    postModalMeta: document.getElementById("post-modal-meta"),
    postModalBody: document.getElementById("post-modal-body"),
    qrModal: document.getElementById("qr-modal"),
    qrModalKicker: document.getElementById("qr-modal-kicker"),
    qrModalImg: document.getElementById("qr-modal-img"),
    qrModalTitle: document.getElementById("qr-modal-title"),
    qrModalDesc: document.getElementById("qr-modal-desc"),
    lightbox: document.getElementById("image-lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
    lightboxCaption: document.getElementById("lightbox-caption"),
    lightboxClose: document.getElementById("lightbox-close"),
    lightboxPrev: document.getElementById("lightbox-prev"),
    lightboxNext: document.getElementById("lightbox-next"),
    toast: document.getElementById("toast")
  };

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore
    }
  }

  function safeReplaceUrl(nextUrl) {
    try {
      if (location.protocol === "http:" || location.protocol === "https:") {
        history.replaceState(null, "", nextUrl);
      }
    } catch {
      // ignore
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), 2200);
  }

  function formatInline(text) {
    return escapeHtml(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline">$1</a>'
      );
  }

  function renderMarkdown(md) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const html = [];
    let inCode = false;
    let codeBuf = [];
    let inList = false;

    const closeList = () => {
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (line.trim().startsWith("```")) {
        closeList();
        if (inCode) {
          html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
          codeBuf = [];
          inCode = false;
        } else {
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(rawLine);
        continue;
      }
      if (!line.trim()) {
        closeList();
        continue;
      }
      if (line.startsWith("### ")) {
        closeList();
        html.push(`<h3>${formatInline(line.slice(4))}</h3>`);
      } else if (line.startsWith("## ")) {
        closeList();
        html.push(`<h2>${formatInline(line.slice(3))}</h2>`);
      } else if (line.startsWith("> ")) {
        closeList();
        html.push(`<blockquote>${formatInline(line.slice(2))}</blockquote>`);
      } else if (line.startsWith("- ") || line.startsWith("* ")) {
        if (!inList) {
          html.push("<ul>");
          inList = true;
        }
        html.push(`<li>${formatInline(line.slice(2))}</li>`);
      } else {
        closeList();
        html.push(`<p>${formatInline(line)}</p>`);
      }
    }

    closeList();
    if (inCode && codeBuf.length) {
      html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
    }
    return html.join("");
  }

  /* ========================================================================
     主题与时钟
     ======================================================================== */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    safeSetStorage("caesar_theme", theme);
    if (els.themeLabel) {
      els.themeLabel.textContent = theme === "dark" ? "NIGHT" : "DAY";
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    showToast(next === "dark" ? "已切换到深色模式" : "已切换到浅色模式");
  }

  function initTheme() {
    const saved = safeGetStorage("caesar_theme");
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
    } else {
      const preferDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      applyTheme(preferDark ? "dark" : "light");
    }
  }

  function startClock() {
    const tick = () => {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      if (els.clock) {
        els.clock.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ========================================================================
     个人简介渲染
     ======================================================================== */
  const ICONS = {
    github: "↗",
    mail: "✉",
    globe: "◎",
    link: "⌘"
  };

  const SOCIAL_SVGS = {
    wechat: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.5 4C5.36 4 2 6.86 2 10.4c0 2.02 1.1 3.82 2.82 5L4.1 17.6l2.46-1.23c.92.28 1.9.43 2.94.43.28 0 .56-.02.83-.05a5.65 5.65 0 0 1-.33-1.92c0-3.32 3.04-6.02 6.8-6.02.3 0 .6.02.89.06C16.95 6.06 13.56 4 9.5 4zm-2.4 4.8a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm4.8 0a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm4.9 1.3c-3.2 0-5.8 2.16-5.8 4.82 0 2.66 2.6 4.82 5.8 4.82.78 0 1.52-.13 2.2-.36l1.94.97-.56-1.76c1.3-.9 2.12-2.22 2.12-3.67 0-2.66-2.6-4.82-5.7-4.82zm-1.95 3.6a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zm3.8 0a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7z"/></svg>`,
    channels: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13.8C9.8 17 7.6 18.8 5.8 18.2 3.8 17.5 3 14.3 3.9 10.6 4.7 7.2 6.6 5.2 8.2 5.8 9.9 6.4 11.1 9.5 12 13.8z"/><path d="M12 13.8C14.2 17 16.4 18.8 18.2 18.2 20.2 17.5 21 14.3 20.1 10.6 19.3 7.2 17.4 5.2 15.8 5.8 14.1 6.4 12.9 9.5 12 13.8z"/></svg>`,
    zhihu: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5.72 5.56h3.95v1.6H7.96c-.12 1.24-.26 2.25-.44 3.08h2.66v1.6H7.22c-.04.24-.08.47-.13.71l2.86 3.55-1.26 1.15-2.06-2.85c-.62 1.55-1.58 2.86-2.88 3.92l-1.15-1.22c1.73-1.46 2.74-3.28 3.06-5.26H3v-1.6h2.85c.16-.86.28-1.88.38-3.08H4.68c-.28.86-.63 1.62-1.05 2.29L2.35 8.6c.88-1.37 1.51-3.13 1.9-5.27l1.64.26c-.14.7-.31 1.36-.52 1.97h.35zm6.57-.26h8.7v13.26h-3.66l-1.92 1.44-.74-1.44h-2.38V5.3zm1.65 1.62v10.02h1.68l.45.82 1.07-.82h2.2V6.92h-5.4z"/></svg>`
  };

  const lightboxState = {
    items: [],
    index: 0,
    isDark: false,
    onSelect: null
  };

  function renderLightbox() {
    const cur = lightboxState.items[lightboxState.index];
    if (!cur || !els.lightboxImg) return;
    els.lightboxImg.src = cur.src;
    els.lightboxImg.alt = cur.label || "高清大图";
    els.lightboxImg.classList.toggle("is-dark-img", lightboxState.isDark);
    const total = lightboxState.items.length;
    if (els.lightboxCaption) {
      els.lightboxCaption.textContent =
        total > 1
          ? `${lightboxState.index + 1} / ${total}${cur.label ? `  ${cur.label}` : ""}（方向键 ← / → 切换，ESC 关闭）`
          : cur.label || "";
    }
    els.lightboxPrev?.classList.toggle("hidden", total <= 1);
    els.lightboxNext?.classList.toggle("hidden", total <= 1);
  }

  function openLightbox(items, startIndex = 0, options = {}) {
    if (!els.lightbox || !items || !items.length) return;
    lightboxState.items = items;
    lightboxState.index = ((startIndex % items.length) + items.length) % items.length;
    lightboxState.isDark = Boolean(options.isDark);
    lightboxState.onSelect = typeof options.onSelect === "function" ? options.onSelect : null;
    renderLightbox();
    els.lightbox.classList.remove("hidden");
  }

  function stepLightbox(delta) {
    const total = lightboxState.items.length;
    if (total <= 1) return;
    lightboxState.index = (lightboxState.index + delta + total) % total;
    renderLightbox();
    if (lightboxState.onSelect) lightboxState.onSelect(lightboxState.index);
  }

  function closeLightbox() {
    els.lightbox?.classList.add("hidden");
  }

  function openQrModal(item) {
    if (!els.qrModal) return;
    if (els.qrModalKicker) els.qrModalKicker.textContent = item.qrKicker || "WECHAT";
    if (els.qrModalImg && item.qrImage) {
      els.qrModalImg.src = item.qrImage;
      els.qrModalImg.alt = item.label || "二维码";
    }
    if (els.qrModalTitle) els.qrModalTitle.textContent = item.qrTitle || item.label || "微信公众号";
    if (els.qrModalDesc) els.qrModalDesc.textContent = item.qrDesc || "微信扫一扫关注";
    els.qrModal.classList.remove("hidden");
  }

  function renderProfile() {
    const p = data.profile || {};
    document.title = `Caesar — Homepage`;
    if (els.brandText) els.brandText.textContent = p.siteCode || "Caesar";
    if (els.heroAvatar && p.avatar) els.heroAvatar.src = p.avatar;
    if (els.statusText) els.statusText.textContent = p.statusText || "ONLINE";
    if (els.profileLocation) els.profileLocation.textContent = p.location || "UTC+8";
    if (els.heroHeadline) {
      const rawHeadline = p.headline || "";
      const m = rawHeadline.match(/^(.+?)\s*(\([^)]+\)\.?)$/);
      if (m) {
        els.heroHeadline.innerHTML = `${escapeHtml(m[1])} <span class="hero-subname">${escapeHtml(m[2])}</span>`;
      } else {
        els.heroHeadline.textContent = rawHeadline;
      }
    }
    if (els.heroBio) {
      const bioLines = Array.isArray(p.bio)
        ? p.bio
        : String(p.bio || "").split(/\r?\n/).filter(Boolean);
      els.heroBio.innerHTML = bioLines
        .map((line) => `<span class="hero-bio-line">${escapeHtml(line)}</span>`)
        .join("");
    }
    if (els.footerCopy) {
      els.footerCopy.textContent = `© ${new Date().getFullYear()} CAESAR`;
    }

    if (els.heroLinks) {
      const linksHtml = (p.links || [])
        .map((item, idx) => {
          const icon = ICONS[item.icon] || "↗";
          const cls = idx === 0 ? "link-chip primary-chip" : "link-chip";
          const titleAttr = item.title ? ` title="${escapeHtml(item.title)}"` : "";
          const targetAttr = String(item.url || "").startsWith("mailto:")
            ? ""
            : ' target="_blank" rel="noopener noreferrer"';
          return `<a class="${cls}" href="${escapeHtml(item.url)}"${targetAttr}${titleAttr}>
            <span>${escapeHtml(item.label)}</span>
            <span class="mono">${icon}</span>
          </a>`;
        })
        .join("");

      const socialsHtml = (p.socialIcons || [])
        .map((s) => {
          const svg = SOCIAL_SVGS[s.id] || "";
          const text = s.shortLabel ? `<span>${escapeHtml(s.shortLabel)}</span>` : "";
          if (s.qrImage) {
            return `<button type="button" class="social-icon-btn" data-social="${escapeHtml(s.id)}" title="${escapeHtml(s.label)}" aria-label="${escapeHtml(s.label)}">${svg}${text}</button>`;
          }
          return `<a class="social-icon-btn" data-social="${escapeHtml(s.id)}" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.label)}" aria-label="${escapeHtml(s.label)}">${svg}${text}</a>`;
        })
        .join("");

      els.heroLinks.innerHTML = linksHtml + socialsHtml;

      els.heroLinks.querySelectorAll("button.social-icon-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = (p.socialIcons || []).find((s) => s.id === btn.dataset.social);
          if (found) openQrModal(found);
        });
      });
    }

    if (els.heroMetrics) {
      els.heroMetrics.innerHTML = (p.metrics || [])
        .map(
          (m) => `<div class="spec-cell">
            <span class="spec-label">${escapeHtml(m.label)}</span>
            <span class="spec-value">${escapeHtml(m.value)}</span>
          </div>`
        )
        .join("");
    }
  }

  /* ========================================================================
     个人项目区域渲染
     ======================================================================== */
  function dateKey(item) {
    return String(item.date || item.year || "");
  }

  function getCategoryLabel(catId) {
    const found = (data.categories || []).find((c) => c.id === catId);
    return found ? found.label : catId;
  }

  function renderCategories() {
    const projects = data.projects || [];
    const cats = data.categories || [{ id: "all", label: "全部" }];

    if (!els.categoryFilters) return;
    const visibleCats = cats.filter(
      (cat) => cat.id === "all" || projects.some((p) => p.category === cat.id)
    );

    els.categoryFilters.innerHTML = visibleCats
      .map((cat) => {
        const count =
          cat.id === "all"
            ? projects.length
            : projects.filter((p) => p.category === cat.id).length;
        const active = state.activeCategory === cat.id ? "is-active" : "";
        return `<button type="button" class="filter-pill ${active}" data-cat="${escapeHtml(cat.id)}">
          <span>${escapeHtml(cat.label)}</span>
          <span class="filter-count">${String(count).padStart(2, "0")}</span>
        </button>`;
      })
      .join("");

    els.categoryFilters.querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCategory = btn.dataset.cat;
        renderCategories();
        renderProjects();
      });
    });
  }

  function getFilteredProjects() {
    const q = state.searchQuery.trim().toLowerCase();
    const list = [...(data.projects || [])];
    list.sort((a, b) => dateKey(b).localeCompare(dateKey(a)));

    return list.filter((item) => {
      const catMatch = state.activeCategory === "all" || item.category === state.activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      const haystack = [
        item.id,
        item.title,
        item.tagline,
        item.description,
        item.status,
        ...(item.stack || [])
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  function renderProjects() {
    const filtered = getFilteredProjects();
    if (!els.projectsContainer) return;

    els.projectsContainer.classList.toggle("is-list", state.viewMode === "list");

    if (filtered.length === 0) {
      els.projectsContainer.innerHTML = "";
      if (els.emptyState) {
        els.emptyState.innerHTML = `
          <p class="mono">NOTHING HERE YET</p>
          <p class="empty-sub">没有匹配的项目，换个关键词看看。</p>
          <button type="button" class="btn-secondary" id="reset-filters-btn">重置筛选</button>
        `;
        els.emptyState.classList.remove("hidden");
        document.getElementById("reset-filters-btn")?.addEventListener("click", () => {
          state.activeCategory = "all";
          state.searchQuery = "";
          if (els.searchInput) els.searchInput.value = "";
          renderCategories();
          renderProjects();
        });
      }
      return;
    }

    if (els.emptyState) {
      els.emptyState.classList.add("hidden");
      els.emptyState.innerHTML = "";
    }

    els.projectsContainer.innerHTML = filtered
      .map((item, idx) => {
        const stackHtml = (item.stack || [])
          .slice(0, 3)
          .map((s) => `<span class="stack-tag">${escapeHtml(s)}</span>`)
          .join("");
        const featuredBadge = item.featured ? `<span class="featured-star" title="精选项目">★</span>` : "";

        const dateText = item.date || item.year || "";
        const hasMedia = Boolean(item.cover);
        const mediaCls = item.coverFit === "contain" ? "card-media is-contain" : "card-media";
        const galleryBadge =
          item.gallery && item.gallery.length > 1
            ? `<span class="media-badge">${item.gallery.length} 图</span>`
            : item.status === "LIVE"
              ? `<span class="media-badge">LIVE</span>`
              : "";
        const mediaHtml = hasMedia
          ? `<div class="${mediaCls}">
              <img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)} 预览图" loading="lazy" />
              ${galleryBadge}
            </div>`
          : "";

        const directAction =
          item.demoUrl && item.status === "LIVE"
            ? `<a class="card-direct-link" href="${escapeHtml(item.demoUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">直达 ↗</a>`
            : `<span class="card-arrow">↗</span>`;

        return `<article class="project-card ${hasMedia ? "" : "no-media"}" data-project-id="${escapeHtml(item.id)}" style="--card-accent:${escapeHtml(item.accent || "#FF4D1A")}; animation-delay:${idx * 45}ms" tabindex="0">
          <div class="card-content">
            <div>
              <div class="card-top">
                <div class="card-id-group">
                  <span class="card-id">${escapeHtml(item.id)}</span>
                  ${dateText ? `<span class="date-chip">${escapeHtml(dateText)}</span>` : ""}
                  ${featuredBadge}
                </div>
                <span class="status-pill" data-status="${escapeHtml(item.status || "ACTIVE")}">${escapeHtml(item.status || "ACTIVE")}</span>
              </div>

              <h3 class="card-title">${escapeHtml(item.title)}</h3>
              <p class="card-tagline">${escapeHtml(item.tagline)}</p>
            </div>

            <div class="card-footer">
              <div class="stack-list">${stackHtml}</div>
              ${directAction}
            </div>
          </div>
          ${mediaHtml}
        </article>`;
      })
      .join("");

    els.projectsContainer.querySelectorAll(".project-card").forEach((card) => {
      const open = () => openProjectDetail(card.dataset.projectId);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function getProjectSlug(item) {
    return encodeURIComponent(
      String(item.slug || item.title || item.id || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
    );
  }

  function findProjectByKey(key) {
    const k = decodeURIComponent(String(key || "")).trim().toLowerCase();
    return (data.projects || []).find(
      (p) =>
        String(p.id || "").toLowerCase() === k ||
        String(p.slug || "").toLowerCase() === k ||
        String(p.title || "").toLowerCase() === k ||
        getProjectSlug(p).toLowerCase() === k
    );
  }

  function openProjectDetail(projectKey, pushHash = true) {
    const item = findProjectByKey(projectKey);
    if (!item) return;

    const slug = getProjectSlug(item);
    const timeMeta = item.updated && item.updated !== item.date
      ? `${item.date || ""}（更新于 ${item.updated}）`
      : (item.date || item.year || "");
    els.detailId.textContent = `${item.id} // ${getCategoryLabel(item.category)}${timeMeta ? ` // ${timeMeta}` : ""}`;

    const highlightsHtml =
      item.highlights && item.highlights.length
        ? `<h4 class="detail-subtitle mono">HIGHLIGHTS</h4>
           <ul class="highlights-list">${item.highlights
             .map((h) => `<li>${escapeHtml(h)}</li>`)
             .join("")}</ul>`
        : "";

    const stackHtml = (item.stack || [])
      .map((s) => `<span class="stack-tag">${escapeHtml(s)}</span>`)
      .join("");

    const links = [];
    if (item.demoUrl) {
      links.push(
        `<a class="btn-primary" href="${escapeHtml(item.demoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.demoLabel || "在线体验")} ↗</a>`
      );
    }
    if (item.repoUrl && item.repoUrl !== item.demoUrl) {
      links.push(
        `<a class="${item.demoUrl ? "btn-secondary" : "btn-primary"}" href="${escapeHtml(item.repoUrl)}" target="_blank" rel="noopener noreferrer">访问 GitHub 仓库 ↗</a>`
      );
    }
    links.push(
      `<button type="button" class="btn-secondary" id="copy-project-link-btn">复制直达链接</button>`
    );

    const galleryList =
      item.gallery && item.gallery.length
        ? item.gallery
        : item.cover
          ? [{ src: item.cover, label: item.title }]
          : [];

    const heroImgCls = item.coverFit === "contain" ? "detail-hero-img" : "detail-hero-img is-cover";
    const thumbCoverCls = item.coverFit === "contain" ? "" : "is-cover";
    const galleryHtml = galleryList.length
      ? `<div class="${heroImgCls}" id="detail-hero-trigger" title="点击查看高清大图">
           <img id="detail-main-preview" src="${escapeHtml(galleryList[0].src)}" alt="${escapeHtml(galleryList[0].label || item.title)}" />
           <span class="zoom-hint-badge">点击查看大图 ⤢</span>
         </div>
         ${
           galleryList.length > 1
             ? `<div class="detail-thumbs">
                 ${galleryList
                   .map(
                     (g, i) => `<button type="button" class="detail-thumb-btn ${thumbCoverCls} ${i === 0 ? "is-active" : ""}" data-idx="${i}" data-src="${escapeHtml(g.src)}" data-label="${escapeHtml(g.label || "")}">
                       <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.label || "")}" />
                       <span>${escapeHtml(g.label || "")}</span>
                     </button>`
                   )
                   .join("")}
               </div>`
             : ""
         }`
      : "";

    els.detailBody.innerHTML = `
      <h2 id="detail-title" class="detail-title">${escapeHtml(item.title)}</h2>
      <p class="detail-tagline">${escapeHtml(item.tagline)}</p>
      ${galleryHtml}
      <div class="detail-desc" style="border-left-color:${escapeHtml(item.accent || "#FF4D1A")}">
        ${escapeHtml(item.description || item.tagline)}
      </div>
      ${highlightsHtml}
      <h4 class="detail-subtitle mono">STACK</h4>
      <div class="stack-list">${stackHtml}</div>
      <div class="detail-links">${links.join("")}</div>
    `;

    const mainImg = document.getElementById("detail-main-preview");
    const heroTrigger = document.getElementById("detail-hero-trigger");
    const thumbBtns = Array.from(els.detailBody.querySelectorAll(".detail-thumb-btn"));
    let activeGalleryIdx = 0;

    function selectGalleryIndex(idx) {
      if (!galleryList[idx]) return;
      activeGalleryIdx = idx;
      if (mainImg) {
        mainImg.src = galleryList[idx].src;
        mainImg.alt = galleryList[idx].label || item.title;
      }
      thumbBtns.forEach((b, i) => b.classList.toggle("is-active", i === idx));
    }

    thumbBtns.forEach((btn) => {
      btn.addEventListener("click", () => selectGalleryIndex(Number(btn.dataset.idx || 0)));
    });

    if (heroTrigger && galleryList.length) {
      heroTrigger.addEventListener("click", () => {
        openLightbox(galleryList, activeGalleryIdx, {
          isDark: item.coverFit !== "contain",
          onSelect: selectGalleryIndex
        });
      });
    }

    const copyProjBtn = document.getElementById("copy-project-link-btn");
    if (copyProjBtn) {
      copyProjBtn.addEventListener("click", async () => {
        const base =
          location.protocol === "http:" || location.protocol === "https:"
            ? `${location.origin}${location.pathname}`
            : "https://zyt0002.github.io/";
        const shareUrl = `${base}#project/${slug}`;
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast(`已复制直链：#project/${slug}`);
        } catch {
          showToast(shareUrl);
        }
      });
    }

    if (pushHash) safeReplaceUrl(`#project/${slug}`);
    els.detailModal.classList.remove("hidden");
  }

  /* ========================================================================
     博客时间线渲染
     ======================================================================== */
  function getSortedPosts() {
    return [...(data.posts || [])].sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
  }

  function splitDateParts(dateStr) {
    const m = String(dateStr || "").match(/^(\d{4})[-./](\d{2})[-./](\d{2})$/);
    if (m) return { year: m[1], md: `${m[2]}.${m[3]}` };
    return { year: "", md: dateStr || "--.--" };
  }

  function renderPosts() {
    const posts = getSortedPosts();
    if (els.postsCount) {
      els.postsCount.textContent = `${String(posts.length).padStart(2, "0")} POSTS`;
    }
    if (!els.postsContainer) return;

    els.postsContainer.innerHTML = posts
      .map((post) => {
        const isExternal = Boolean(post.url);
        const hasThumb = Boolean(post.cover);
        const hasLinks = Boolean(post.links?.length);
        const primaryUrl = post.url || (hasLinks ? post.links[0].url : "");
        const readingLinks = hasLinks
          ? `<div class="post-reading-links" aria-label="选择阅读平台">${post.links
              .map((link) => {
                let host = "";
                try {
                  host = new URL(link.url).hostname;
                } catch {
                  // ignore
                }
                const platform =
                  host === "mp.weixin.qq.com"
                    ? "wechat"
                    : host === "zhuanlan.zhihu.com" || host === "www.zhihu.com"
                      ? "zhihu"
                      : "";
                const clsName = platform ? ` is-${platform}` : "";
                const iconSvg = platform && SOCIAL_SVGS[platform] ? SOCIAL_SVGS[platform] : "";
                return `<a class="post-platform-link${clsName}" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${iconSvg}<span>${escapeHtml(link.label)}</span><span class="post-platform-arrow" aria-hidden="true">↗</span></a>`;
              })
              .join("")}</div>`
          : "";
        const sourceLabel = post.source || (isExternal ? "外链阅读" : "站内阅读");
        const parts = splitDateParts(post.date);

        const thumbHtml = hasThumb
          ? `<div class="post-thumb">
              <img src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.title)}" loading="lazy" />
            </div>`
          : "";

        const titleHtml =
          hasLinks && primaryUrl
            ? `<h3 class="post-title"><a class="post-title-link" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(post.title)}</a></h3>`
            : `<h3 class="post-title">${escapeHtml(post.title)}</h3>`;

        const inner = `
          <div class="post-body">
            <div class="post-meta-row">
              <div class="post-tag-group">
                <span class="post-tag">${escapeHtml(post.tag || "博客")}</span>
                ${hasLinks ? "" : `<span class="post-source">${escapeHtml(sourceLabel)}</span>`}
              </div>
            </div>
            ${titleHtml}
            ${post.summary ? `<p class="post-summary">${escapeHtml(post.summary)}</p>` : ""}
            ${hasLinks ? readingLinks : `<span class="post-cta">阅读原文 ${isExternal ? "↗" : "→"}</span>`}
          </div>
          ${thumbHtml}
        `;

        const cls = `post-item ${hasThumb ? "" : "no-thumb"}`;
        const cardHtml = hasLinks
          ? `<article class="${cls} post-multi-platform">${inner}</article>`
          : isExternal
          ? `<a class="${cls}" href="${escapeHtml(post.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
          : `<article class="${cls}" data-post-id="${escapeHtml(post.id)}" tabindex="0">${inner}</article>`;

        return `<div class="timeline-row">
          <div class="timeline-date-col">
            <span class="timeline-dot" aria-hidden="true"></span>
            <span class="timeline-md">${escapeHtml(parts.md)}</span>
            ${parts.year ? `<span class="timeline-year">${escapeHtml(parts.year)}</span>` : ""}
          </div>
          ${cardHtml}
        </div>`;
      })
      .join("");

    els.postsContainer.querySelectorAll("article.post-item[data-post-id]").forEach((el) => {
      const open = () => openPostModal(el.dataset.postId, true);
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function openPostModal(postId, pushHash = false) {
    const post = (data.posts || []).find((p) => p.id === postId);
    if (!post) return;

    if (post.url) {
      window.open(post.url, "_blank", "noopener,noreferrer");
      return;
    }

    els.postModalMeta.textContent = `${post.tag || "BLOG"}${post.date ? ` // ${post.date}` : ""}`;
    const coverHtml = post.cover
      ? `<div class="post-cover-hero" id="post-cover-trigger" title="点击查看高清大图">
           <img src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.title)}" />
           <span class="zoom-hint-badge">点击查看大图 ⤢</span>
         </div>`
      : "";
    els.postModalBody.innerHTML = `
      <h1 id="post-modal-title">${escapeHtml(post.title)}</h1>
      ${post.summary ? `<p class="article-lead">${escapeHtml(post.summary)}</p>` : ""}
      ${coverHtml}
      <div class="article-content">${renderMarkdown(post.content)}</div>
      <div class="detail-links">
        <button type="button" class="btn-secondary" id="copy-post-link-btn">复制文章直链</button>
      </div>
    `;

    const postCoverTrigger = document.getElementById("post-cover-trigger");
    if (postCoverTrigger && post.cover) {
      postCoverTrigger.addEventListener("click", () => {
        openLightbox([{ src: post.cover, label: post.title }], 0, { isDark: true });
      });
    }

    const copyPostBtn = document.getElementById("copy-post-link-btn");
    if (copyPostBtn) {
      copyPostBtn.addEventListener("click", async () => {
        const base =
          location.protocol === "http:" || location.protocol === "https:"
            ? `${location.origin}${location.pathname}`
            : "https://zyt0002.github.io/";
        const shareUrl = `${base}#post/${post.id}`;
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast(`已复制直链：#post/${post.id}`);
        } catch {
          showToast(shareUrl);
        }
      });
    }

    if (pushHash) safeReplaceUrl(`#post/${post.id}`);
    els.postModal.classList.remove("hidden");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
    if (
      (id === "post-modal" && location.hash.startsWith("#post/")) ||
      (id === "detail-modal" && location.hash.startsWith("#project/"))
    ) {
      safeReplaceUrl(location.pathname + location.search);
    }
  }

  /* ========================================================================
     迷你互动控制台
     ======================================================================== */
  function appendTerm(html, cls = "") {
    if (!els.terminalOutput) return;
    const div = document.createElement("div");
    div.className = `term-line ${cls}`.trim();
    div.innerHTML = html;
    els.terminalOutput.appendChild(div);
    els.terminalOutput.scrollTop = els.terminalOutput.scrollHeight;
  }

  function runTerminalCommand(raw) {
    const cmd = raw.trim();
    if (!cmd) return;
    appendTerm(`<span style="color:#ff774f">guest@caesar:~$</span> ${escapeHtml(cmd)}`);

    const [head, ...rest] = cmd.toLowerCase().split(/\s+/);
    const arg = rest.join(" ");

    switch (head) {
      case "help":
        appendTerm(
          `可用指令：<code>whoami</code>  <code>ls</code>  <code>blog</code>  <code>contact</code>  <code>open PRJ-02</code>  <code>read 1</code>  <code>theme</code>  <code>clear</code>`,
          "muted"
        );
        break;
      case "contact":
        appendTerm(`Email: <code>${escapeHtml(data.profile.email || "")}</code>`, "ok");
        appendTerm(`GitHub: <code>https://github.com/zyt0002</code>`, "muted");
        break;
      case "stats": {
        const umamiUrl = "https://cloud.umami.is/share/lWm9n85CsfTRxxIl";
        window.open(umamiUrl, "_blank", "noopener,noreferrer");
        appendTerm(
          `已打开 Umami Cloud 数据看板：<a href="${umamiUrl}" target="_blank" rel="noopener noreferrer">cloud.umami.is/share ↗</a>`,
          "ok"
        );
        break;
      }
      case "whoami":
        appendTerm(`${escapeHtml(data.profile.name)} — ${escapeHtml(data.profile.role)}`, "ok");
        break;
      case "ls":
        [...(data.projects || [])]
          .sort((a, b) => dateKey(b).localeCompare(dateKey(a)))
          .forEach((p) => {
            appendTerm(`<code>${escapeHtml(p.id)}</code>  [${escapeHtml(p.status)}]  ${escapeHtml(p.title)}`);
          });
        break;
      case "blog":
        getSortedPosts().forEach((p, idx) => {
          appendTerm(`<code>${idx + 1}</code>  [${escapeHtml(p.date || "")}]  [${escapeHtml(p.source || "站内")}]  ${escapeHtml(p.title)}`);
        });
        appendTerm(`输入 <code>read 序号</code> 或关键词直接打开原文。`, "muted");
        break;
      case "read": {
        const posts = getSortedPosts();
        const num = parseInt(arg, 10);
        const target =
          !Number.isNaN(num) && num >= 1 && num <= posts.length
            ? posts[num - 1]
            : posts.find((p) => p.id.toLowerCase() === arg || p.title.toLowerCase().includes(arg));
        if (target) {
          openPostModal(target.id, true);
          appendTerm(`已打开：${escapeHtml(target.title)}`, "ok");
        } else {
          appendTerm(`没找到 "${escapeHtml(arg)}"，输入 blog 看看编号。`, "accent");
        }
        break;
      }
      case "open": {
        const target = (data.projects || []).find(
          (p) => p.id.toLowerCase() === arg || p.title.toLowerCase().includes(arg)
        );
        if (target) {
          openProjectDetail(target.id);
          appendTerm(`已打开 ${escapeHtml(target.title)}`, "ok");
        } else {
          appendTerm(`没找到 "${escapeHtml(arg)}"，输入 ls 看看列表。`, "accent");
        }
        break;
      }
      case "theme":
        toggleTheme();
        appendTerm("已切换主题。", "ok");
        break;
      case "clear":
        els.terminalOutput.innerHTML = "";
        break;
      default:
        appendTerm(`未知指令: ${escapeHtml(head)}，试试输入 <code>help</code>。`, "accent");
    }
  }

  /* ========================================================================
     事件绑定 & 启动
     ======================================================================== */
  function handleHashRoute() {
    const hash = location.hash || "";
    if (hash.startsWith("#post/")) {
      const id = decodeURIComponent(hash.slice(6));
      openPostModal(id, false);
    } else if (hash.startsWith("#project/")) {
      const key = decodeURIComponent(hash.slice(9));
      openProjectDetail(key, false);
    }
  }

  function setMobileMenu(open) {
    if (!els.menuToggle || !els.mobileNav) return;
    els.menuToggle.classList.toggle("is-open", open);
    els.menuToggle.setAttribute("aria-expanded", String(open));
    els.mobileNav.classList.toggle("hidden", !open);
  }

  function bindEvents() {
    els.themeToggle?.addEventListener("click", toggleTheme);

    els.menuToggle?.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = !els.mobileNav.classList.contains("hidden");
      setMobileMenu(!isOpen);
    });

    els.mobileNav?.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => setMobileMenu(false));
    });

    document.addEventListener("click", (e) => {
      if (!els.mobileNav || els.mobileNav.classList.contains("hidden")) return;
      if (!els.mobileNav.contains(e.target) && !els.menuToggle?.contains(e.target)) {
        setMobileMenu(false);
      }
    });

    window.addEventListener("hashchange", handleHashRoute);

    window.addEventListener("resize", () => {
      if (window.innerWidth > 920) setMobileMenu(false);
    });

    els.searchInput?.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderProjects();
    });

    els.resetFiltersBtn?.addEventListener("click", () => {
      state.activeCategory = "all";
      state.searchQuery = "";
      if (els.searchInput) els.searchInput.value = "";
      renderCategories();
      renderProjects();
    });

    els.viewButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        els.viewButtons.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderProjects();
      });
    });

    els.terminalForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      runTerminalCommand(els.terminalInput.value);
      els.terminalInput.value = "";
    });

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.close));
    });
    [els.detailModal, els.postModal, els.qrModal].forEach((modal) => {
      modal?.addEventListener("click", (e) => {
        if (e.target === modal) closeModal(modal.id);
      });
    });

    els.lightboxClose?.addEventListener("click", closeLightbox);
    els.lightboxPrev?.addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(-1);
    });
    els.lightboxNext?.addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(1);
    });
    els.lightbox?.addEventListener("click", (e) => {
      if (e.target === els.lightbox) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      const lightboxOpen = els.lightbox && !els.lightbox.classList.contains("hidden");
      if (lightboxOpen) {
        if (e.key === "Escape") {
          closeLightbox();
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepLightbox(-1);
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          stepLightbox(1);
          return;
        }
      }

      if (e.key === "Escape") {
        setMobileMenu(false);
        closeModal("detail-modal");
        closeModal("post-modal");
        closeModal("qr-modal");
        return;
      }

      if (typing) return;

      if (e.key === "/") {
        e.preventDefault();
        els.searchInput?.focus();
      } else if (e.key.toLowerCase() === "t") {
        toggleTheme();
      }
    });
  }

  initTheme();
  startClock();
  renderProfile();
  renderCategories();
  renderProjects();
  renderPosts();
  bindEvents();
  handleHashRoute();
})();
