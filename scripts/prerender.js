// npm run build：先增量生成卡片缩略图与原创图水印，再构建文章、归档、统计页并预渲染 index.html。
const { buildPosts, collectWatermarkTargets, parsePost, thumbAsset } = require("./build-posts");
const { buildArchive, tagsFor, tagLink } = require("./archive");
const { buildStats } = require("./stats");
const { generateCardThumbs } = require("./optimize-images");
const { generateWatermarks } = require("./watermark");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const YAML = require("yaml");

const ROOT = path.resolve(__dirname, "..");
const CONTENT_PATH = path.join(ROOT, "data", "content.js");
const INDEX_PATH = path.join(ROOT, "index.html");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dateKey(item) {
  return String(item.date || item.year || "");
}

function splitDateParts(dateStr) {
  const m = String(dateStr || "").match(/^(\d{4})[-./](\d{2})[-./](\d{2})$/);
  if (m) return { year: m[1], md: `${m[2]}.${m[3]}` };
  return { year: "", md: dateStr || "--.--" };
}

const ICONS = { github: "↗", mail: "✉", globe: "◎", link: "⌘" };
const SOCIAL_SVGS = {
  wechat: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.5 4C5.36 4 2 6.86 2 10.4c0 2.02 1.1 3.82 2.82 5L4.1 17.6l2.46-1.23c.92.28 1.9.43 2.94.43.28 0 .56-.02.83-.05a5.65 5.65 0 0 1-.33-1.92c0-3.32 3.04-6.02 6.8-6.02.3 0 .6.02.89.06C16.95 6.06 13.56 4 9.5 4zm-2.4 4.8a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm4.8 0a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zm4.9 1.3c-3.2 0-5.8 2.16-5.8 4.82 0 2.66 2.6 4.82 5.8 4.82.78 0 1.52-.13 2.2-.36l1.94.97-.56-1.76c1.3-.9 2.12-2.22 2.12-3.67 0-2.66-2.6-4.82-5.7-4.82zm-1.95 3.6a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zm3.8 0a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7z"/></svg>`,
  channels: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 13.8C9.8 17 7.6 18.8 5.8 18.2 3.8 17.5 3 14.3 3.9 10.6 4.7 7.2 6.6 5.2 8.2 5.8 9.9 6.4 11.1 9.5 12 13.8z"/><path d="M12 13.8C14.2 17 16.4 18.8 18.2 18.2 20.2 17.5 21 14.3 20.1 10.6 19.3 7.2 17.4 5.2 15.8 5.8 14.1 6.4 12.9 9.5 12 13.8z"/></svg>`,
  zhihu: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5.72 5.56h3.95v1.6H7.96c-.12 1.24-.26 2.25-.44 3.08h2.66v1.6H7.22c-.04.24-.08.47-.13.71l2.86 3.55-1.26 1.15-2.06-2.85c-.62 1.55-1.58 2.86-2.88 3.92l-1.15-1.22c1.73-1.46 2.74-3.28 3.06-5.26H3v-1.6h2.85c.16-.86.28-1.88.38-3.08H4.68c-.28.86-.63 1.62-1.05 2.29L2.35 8.6c.88-1.37 1.51-3.13 1.9-5.27l1.64.26c-.14.7-.31 1.36-.52 1.97h.35zm6.57-.26h8.7v13.26h-3.66l-1.92 1.44-.74-1.44h-2.38V5.3zm1.65 1.62v10.02h1.68l.45.82 1.07-.82h2.2V6.92h-5.4z"/></svg>`
};

// 加载 data/content.js
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(CONTENT_PATH, "utf8"), sandbox);
const data = sandbox.window.SITE_DATA;
if (!data) throw new Error("Failed to read window.SITE_DATA from data/content.js");

const p = data.profile || {};

// 1. Headline
const rawHeadline = p.headline || "";
const hm = rawHeadline.match(/^(.+?)\s*(\([^)]+\)\.?)$/);
const headlineHtml = hm
  ? `${escapeHtml(hm[1])} <span class="hero-subname">${escapeHtml(hm[2])}</span>`
  : escapeHtml(rawHeadline);

// 2. Bio
const bioLines = Array.isArray(p.bio)
  ? p.bio
  : String(p.bio || "").split(/\r?\n/).filter(Boolean);
const bioHtml = bioLines
  .map((line) => `<span class="hero-bio-line">${escapeHtml(line)}</span>`)
  .join("");

// 3. Links + Socials
const linksHtml = (p.links || [])
  .map((item, idx) => {
    const icon = ICONS[item.icon] || "↗";
    const cls = idx === 0 ? "link-chip primary-chip" : "link-chip";
    const titleAttr = item.title ? ` title="${escapeHtml(item.title)}"` : "";
    const targetAttr = String(item.url || "").startsWith("mailto:")
      ? ""
      : ' target="_blank" rel="noopener noreferrer"';
    return `<a class="${cls}" href="${escapeHtml(item.url)}"${targetAttr}${titleAttr}><span>${escapeHtml(item.label)}</span><span class="mono">${icon}</span></a>`;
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

// 4. Metrics
const metricsHtml = (p.metrics || [])
  .map(
    (m) =>
      `<div class="spec-cell"><span class="spec-label">${escapeHtml(m.label)}</span><span class="spec-value">${escapeHtml(m.value)}</span></div>`
  )
  .join("");

// 5. Categories
const projects = [...(data.projects || [])].sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
const cats = (data.categories || []).filter(
  (c) => c.id === "all" || projects.some((pr) => pr.category === c.id)
);
const categoriesHtml = cats
  .map((cat) => {
    const count =
      cat.id === "all" ? projects.length : projects.filter((pr) => pr.category === cat.id).length;
    const active = cat.id === "all" ? "is-active" : "";
    return `<button type="button" class="filter-pill ${active}" data-cat="${escapeHtml(cat.id)}"><span>${escapeHtml(cat.label)}</span><span class="filter-count">${String(count).padStart(2, "0")}</span></button>`;
  })
  .join("");

function pictureImg(src, alt, explicitCard) {
  const card = explicitCard || thumbAsset(src);
  const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" />`;
  return card ? `<picture><source srcset="${escapeHtml(card)}" type="image/webp" />${img}</picture>` : img;
}

function collectLocalCovers() {
  const postsDir = path.join(ROOT, "content", "posts");
  if (!fs.existsSync(postsDir)) return [];
  return fs
    .readdirSync(postsDir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => parsePost(fs.readFileSync(path.join(postsDir, file), "utf8")).cover)
    .filter(Boolean);
}

function readLocalPinMeta() {
  const postsDir = path.join(ROOT, "content", "posts");
  const metaMap = new Map();
  if (!fs.existsSync(postsDir)) return metaMap;
  for (const file of fs.readdirSync(postsDir).filter((f) => f.endsWith(".md"))) {
    const raw = fs.readFileSync(path.join(postsDir, file), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) continue;
    try {
      const fm = YAML.parse(m[1]) || {};
      if (fm.slug) {
        metaMap.set(fm.slug, {
          featured: Boolean(fm.featured),
          pinned: fm.pinned ?? false,
          pinOrder: fm.pinOrder
        });
      }
    } catch {
      // ignore invalid yaml here; parsePost validates strictly
    }
  }
  return metaMap;
}

function loadLocalPostsOnly() {
  const postsDir = path.join(ROOT, "content", "posts");
  if (!fs.existsSync(postsDir)) return [];
  return fs
    .readdirSync(postsDir)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => parsePost(fs.readFileSync(path.join(postsDir, file), "utf8")));
}

function isPinnedPost(post) {
  return Boolean(post && (post.featured || post.pinned));
}

function pinSortOrder(post) {
  if (typeof post?.pinOrder === "number" && Number.isFinite(post.pinOrder)) return post.pinOrder;
  if (typeof post?.pinned === "number" && Number.isFinite(post.pinned)) return post.pinned;
  return Infinity;
}

async function main() {
  const indexOnly = process.argv.includes("--index-only");
  const external = data.posts || [];
  if (!indexOnly) {
    const allCovers = [
      ...external.map((post) => post.cover),
      ...collectLocalCovers()
    ];
    const thumbs = await generateCardThumbs(allCovers);
    if (thumbs.generated || thumbs.removed) {
      console.log(`Thumbs updated: +${thumbs.generated} / -${thumbs.removed} (skipped ${thumbs.skipped})`);
    }
    const watermarks = await generateWatermarks(collectWatermarkTargets());
    if (watermarks.generated || watermarks.removed) {
      console.log(`Watermarks updated: +${watermarks.generated} / -${watermarks.removed} (skipped ${watermarks.skipped})`);
    }
  }

  // 6. Projects
  const projectsHtml = projects
    .map((item) => {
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
        ? `<div class="${mediaCls}"><img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)} 预览图" loading="lazy" decoding="async" />${galleryBadge}</div>`
        : "";
      const directAction =
        item.demoUrl && item.status === "LIVE"
          ? `<a class="card-direct-link" href="${escapeHtml(item.demoUrl)}" target="_blank" rel="noopener noreferrer">直达 ↗</a>`
          : item.repoUrl
            ? `<a class="card-arrow" href="${escapeHtml(item.repoUrl)}" target="_blank" rel="noopener noreferrer">↗</a>`
            : `<span class="card-arrow">↗</span>`;

      return `<article class="project-card ${hasMedia ? "" : "no-media"}" data-project-id="${escapeHtml(item.id)}" style="--card-accent:${escapeHtml(item.accent || "#FF4D1A")}" tabindex="0"><div class="card-content"><div><div class="card-top"><div class="card-id-group"><span class="card-id">${escapeHtml(item.id)}</span>${dateText ? `<span class="date-chip">${escapeHtml(dateText)}</span>` : ""}${featuredBadge}</div><span class="status-pill" data-status="${escapeHtml(item.status || "ACTIVE")}">${escapeHtml(item.status || "ACTIVE")}</span></div><h3 class="card-title">${escapeHtml(item.title)}</h3><p class="card-tagline">${escapeHtml(item.tagline)}</p></div><div class="card-footer"><div class="stack-list">${stackHtml}</div>${directAction}</div></div>${mediaHtml}</article>`;
    })
    .join("\n        ");

  // 7. Posts（首页：桌面三列置顶 / 移动端统一紧凑置顶 + 最新文章小图卡；完整归档在 /archive/）
  let html = fs.readFileSync(INDEX_PATH, "utf8");
  const localPosts = indexOnly ? loadLocalPostsOnly() : buildPosts(html, external, projects);
  const localPinMeta = readLocalPinMeta();
  const posts = [...localPosts, ...external]
    .map((post) => {
      const extra = post.local ? localPinMeta.get(post.id) : null;
      return extra ? { ...post, ...extra } : post;
    })
    .sort((a, b) => dateKey(b).localeCompare(dateKey(a)));
  if (!indexOnly) {
    buildArchive(posts, html);
    buildStats(posts, html);
  }

  function renderCardActions(post, isPinned = false) {
    const isExternal = !post.local;
    if (post.links?.length) {
      const localPill = post.local
        ? `<a class="bcard-plink is-local" href="${escapeHtml(post.url)}"><span>站内</span><span class="bcard-plink-arrow mono" aria-hidden="true">→</span></a>`
        : "";
      const extPills = post.links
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
          return `<a class="bcard-plink${clsName}" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="在${escapeHtml(link.label)}阅读" aria-label="在${escapeHtml(link.label)}阅读">${iconSvg}<span>${escapeHtml(link.label)}</span><span class="bcard-plink-arrow mono" aria-hidden="true">↗</span></a>`;
        })
        .join("");
      return `<div class="bcard-actions" aria-label="选择阅读平台">${localPill}${extPills}</div>`;
    }
    const readLabel = isExternal ? (post.source || "外链") : (isPinned ? "站内全文" : "站内");
    const arrow = isExternal ? "↗" : "→";
    return `<div class="bcard-actions"><span class="bcard-read-hint">${escapeHtml(readLabel)} <span class="bcard-read-arrow mono" aria-hidden="true">${arrow}</span></span></div>`;
  }

  function renderBlogCard(post, role = "recent") {
    if (!post) return "";
    const isPinned = role === "featured" || role === "pinned-sub";
    const isExternal = !post.local;
    const hasThumb = Boolean(post.cover);
    const hasLinks = Boolean(post.links?.length);
    const primaryUrl = post.url || (hasLinks ? post.links[0].url : "");
    const target = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
    const sourceLabel = post.source || (isExternal ? "外链阅读" : "站内阅读");
    const parts = splitDateParts(post.date);
    const inlineDate = parts.year ? `${parts.year}.${parts.md}` : (post.date || "");
    const projectIds = escapeHtml((post.projects || []).join(" "));
    const tagsHtml = tagsFor(post).map(tagLink).join("");
    const pinHtml = isPinned ? `<span class="bcard-pin">★ 置顶</span>` : "";
    const summaryHtml = post.summary ? `<p class="bcard-summary">${escapeHtml(post.summary)}</p>` : "";
    const actionsHtml = renderCardActions(post, isPinned);
    const thumbHtml = hasThumb
      ? `<div class="bcard-thumb"><a class="bcard-thumb-link" href="${escapeHtml(primaryUrl)}"${target} tabindex="-1" aria-hidden="true">${pictureImg(post.cover, post.title, post.cardCover)}</a></div>`
      : "";
    const cls = [
      "bcard",
      isPinned ? "is-pinned" : "is-recent",
      role === "featured" ? "is-featured" : "",
      role === "pinned-sub" ? "is-pinned-sub" : "",
      hasThumb ? "has-thumb" : "no-thumb",
      hasLinks ? "post-multi-platform" : "is-single-source"
    ]
      .filter(Boolean)
      .join(" ");

    return `<article class="${cls}" data-post-id="${escapeHtml(post.id)}" data-projects="${projectIds}" data-date="${escapeHtml(post.date)}" data-source="${escapeHtml(sourceLabel)}"><time class="bcard-date mono" datetime="${escapeHtml(post.date)}"><span class="bcard-date-md">${escapeHtml(parts.md)}</span>${parts.year ? `<span class="bcard-date-year">${escapeHtml(parts.year)}</span>` : ""}</time><div class="bcard-main"><div class="bcard-body"><div class="bcard-meta">${pinHtml}<time class="bcard-meta-date mono" datetime="${escapeHtml(post.date)}">${escapeHtml(inlineDate)}</time></div><h3 class="bcard-title"><a class="post-title-link" href="${escapeHtml(primaryUrl)}"${target}>${escapeHtml(post.title)}</a></h3>${summaryHtml}<div class="bcard-foot">${tagsHtml ? `<div class="bcard-tags">${tagsHtml}</div>` : ""}${actionsHtml}</div></div>${thumbHtml}</div></article>`;
  }

  let pinnedPosts = posts
    .filter(isPinnedPost)
    .sort((a, b) => {
      const oa = pinSortOrder(a);
      const ob = pinSortOrder(b);
      if (oa !== ob) return oa - ob;
      return dateKey(b).localeCompare(dateKey(a));
    })
    .slice(0, 3);
  if (pinnedPosts.length === 0 && posts.length > 0) {
    pinnedPosts = [posts[0]];
  }
  const pinnedIds = new Set(pinnedPosts.map((post) => post.id));
  const recentPosts = posts.filter((post) => !pinnedIds.has(post.id)).slice(0, 3);

  const pinnedCardsHtml = pinnedPosts
    .map((post, idx) => renderBlogCard(post, idx === 0 ? "featured" : "pinned-sub"))
    .filter(Boolean)
    .join("\n            ");
  const recentCardsHtml = recentPosts
    .map((post) => renderBlogCard(post, "recent"))
    .filter(Boolean)
    .join("\n              ");

  const pinnedSectionHtml = pinnedCardsHtml
    ? `<div class="blog-pinned-grid" data-count="${pinnedPosts.length}">\n            ${pinnedCardsHtml}\n          </div>`
    : "";
  const recentSectionHtml = recentCardsHtml
    ? `<div class="blog-recent-section" id="blog-recent-section">
            <div class="blog-recent-head">
              <div class="blog-recent-heading">
                <span class="blog-recent-mark" aria-hidden="true"></span>
                <h3 class="blog-recent-title">最新文章</h3>
                <span class="blog-recent-kicker mono">RECENT</span>
              </div>
            </div>
            <div class="blog-recent-list">
              ${recentCardsHtml}
            </div>
          </div>`
    : "";

  const totalPostsLabel = String(posts.length).padStart(2, "0");
  const postsHtml = (pinnedSectionHtml || recentSectionHtml)
    ? `<div class="blog-feed" id="blog-feed" data-pinned-count="${pinnedPosts.length}">\n          ${pinnedSectionHtml}${recentSectionHtml ? `\n          ${recentSectionHtml}` : ""}\n        </div>\n        <div class="blog-feed-foot"><a class="blog-all-link" href="/archive/">浏览全部 ${totalPostsLabel} 篇文章归档 <span aria-hidden="true">→</span></a></div>`
    : "";

  function replaceSlot(sourceHtml, slotName, content) {
    const re = new RegExp(`(<!-- SSR:${slotName} -->)[\\s\\S]*?(<!-- /SSR:${slotName} -->)`, "m");
    if (!re.test(sourceHtml)) throw new Error(`Missing SSR slot: ${slotName}`);
    return sourceHtml.replace(re, (_, start, end) => start + content + end);
  }

  html = html.replace(/(id="posts-count">)\d+ POSTS/, (_, start) => start + String(posts.length).padStart(2, "0") + " POSTS");
  html = replaceSlot(html, "HEADLINE", headlineHtml);
  html = replaceSlot(html, "BIO", bioHtml);
  html = replaceSlot(html, "LINKS", linksHtml + socialsHtml);
  html = replaceSlot(html, "METRICS", metricsHtml);
  html = replaceSlot(html, "CATEGORIES", categoriesHtml);
  html = replaceSlot(html, "PROJECTS", projectsHtml);
  html = replaceSlot(html, "POSTS", postsHtml);

  fs.writeFileSync(INDEX_PATH, html, "utf8");
  console.log("Prerendered index.html successfully!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
