const fs = require("node:fs");
const path = require("node:path");
const { escapeHtml: esc } = require("markdown-it")().utils;
const { thumbAsset } = require("./optimize-images");
const root = path.resolve(__dirname, "..");

function tagsFor(post) {
  return [...new Set([post.tag, ...(post.tags || [])].filter(Boolean))];
}

function tagLink(tag) {
  return `<a class="post-tag" href="/archive/?tag=${encodeURIComponent(tag)}">${esc(tag)}</a>`;
}

function group(items, key) {
  const groups = new Map();
  for (const item of items) {
    const value = key(item);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(item);
  }
  return groups;
}

function normalizeAssetUrl(src) {
  if (!src || /^https?:\/\//i.test(src)) return src;
  return src.startsWith("/") ? src : "/" + src;
}

function entryThumb(post, href, target) {
  if (!post.cover) return "";
  const fullSrc = normalizeAssetUrl(post.cover);
  const thumb = thumbAsset(fullSrc);
  const img = `<img src="${esc(fullSrc)}" alt="${esc(post.title)}" loading="lazy" decoding="async">`;
  const media = thumb ? `<picture><source srcset="${esc(thumb)}" type="image/webp">${img}</picture>` : img;
  return `<a class="entry-thumb" href="${esc(href)}"${target} tabindex="-1" aria-hidden="true">${media}</a>`;
}

function entry(post) {
  const target = post.local ? "" : ' target="_blank" rel="noopener noreferrer"';
  const href = post.url || post.links[0].url;
  const platforms = post.links?.length ? post.links : (post.local ? [] : [{ label: post.source || "外链", url: href }]);
  const sources = platforms.map(link => `<a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)} ↗</a>`);
  if (post.local) sources.unshift("站内");
  const summary = post.summary ? `<p class="entry-summary">${esc(post.summary)}</p>` : "";
  const thumb = entryThumb(post, href, target);
  const cls = thumb ? "entry has-thumb" : "entry";
  const viewsAttr = post.local && post.url ? ` data-views-path="${esc(post.url)}"` : "";
  const viewsSlot = post.local && post.url ? `\n        <span class="entry-views mono" hidden></span>` : "";
  return `<li class="${cls}" id="entry-${esc(post.id)}" data-units="${post.local ? post.units : 0}"${viewsAttr}>
    <time class="mono" datetime="${esc(post.date)}">${esc(post.date.slice(5).replace("-", "."))}</time>
    <div class="entry-main">
      <a class="entry-title" href="${esc(href)}"${target}>${esc(post.title)}</a>
      ${summary}
      <div class="entry-foot">
        <div class="entry-tags">${tagsFor(post).map(tagLink).join("")}</div>
        <span class="entry-source">${sources.join(" · ")}</span>${viewsSlot}
      </div>
    </div>
    ${thumb}
  </li>`;
}

function renderArchive(posts) {
  const counts = new Map();
  for (const post of posts) {
    for (const tag of tagsFor(post)) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  const filters = [["", posts.length], ...counts].map(([tag, count]) =>
    `<a href="/archive/${tag ? "?tag=" + encodeURIComponent(tag) : ""}" data-tag="${esc(tag)}">${esc(tag || "全部")} <span class="mono">${count}</span></a>`
  ).join("");
  const years = [...group(posts, p => p.date.slice(0, 4))].map(([year, items]) => {
    const units = items.reduce((sum, p) => sum + (p.local ? p.units : 0), 0);
    const months = [...group(items, p => p.date.slice(5, 7))].map(([month, list]) =>
      `<section class="month"><h3>${Number(month)} 月</h3><ul>${list.map(entry).join("\n")}</ul></section>`
    ).join("\n");
    return `<section class="year" data-year="${esc(year)}">
      <header><h2 class="mono">${esc(year)}</h2><span class="totals">${items.length} 篇 · 站内 ${units.toLocaleString("zh-CN")} 字</span></header>
      ${months}
      <details class="activity-fold" hidden>
        <summary class="activity-summary">
          <strong>发布热力图</strong>
          <span class="hint"></span>
          <span class="activity-toggle-hint mono" aria-hidden="true">展开</span>
        </summary>
        <div class="activity">
          <div class="legend"><span class="day-detail">悬停或点击格子查看当天文章</span><span class="scale">每日篇数 <i></i>0 <i data-level="1"></i>1 <i data-level="2"></i>2 <i data-level="3"></i>3+</span></div>
          <div class="calendar"></div>
        </div>
      </details>
    </section>`;
  }).join("\n");
  return { filters, years };
}

function buildArchive(posts, home) {
  const template = fs.readFileSync(path.join(root, "templates/archive.html"), "utf8");
  const data = {
    ...renderArchive(posts),
    analytics: home.match(/<script\b[^>]*data-website-id="[^"]+"[^>]*><\/script>/)[0]
  };
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, key) => data[key]);
  fs.mkdirSync(path.join(root, "archive"), { recursive: true });
  fs.writeFileSync(path.join(root, "archive/index.html"), html);
}

module.exports = { buildArchive, renderArchive, tagLink, tagsFor };
