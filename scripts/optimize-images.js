const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://zyt0002.github.io";
const THUMBS_DIR_REL = "assets/thumbs";
const THUMB_MAX_WIDTH = 640;
const THUMB_WEBP_QUALITY = 82;

function normalizeLocalPath(src, basePath = "/") {
  if (!src || /^https?:\/\//i.test(src)) return null;
  const url = new URL(src, SITE + basePath);
  if (url.origin !== SITE) return null;
  const decoded = decodeURIComponent(url.pathname);
  const rel = decoded.replace(/^\/+/, "");
  if (!rel || rel.startsWith(THUMBS_DIR_REL + "/")) return null;
  return rel;
}

function thumbRelPath(src, basePath = "/") {
  const rel = normalizeLocalPath(src, basePath);
  if (!rel) return null;
  const ext = path.extname(rel);
  if (!ext) return null;
  return `${THUMBS_DIR_REL}/${rel.slice(0, -ext.length)}.webp`;
}

function thumbAsset(src, { root = ROOT, basePath = "/" } = {}) {
  const thumbRel = thumbRelPath(src, basePath);
  if (!thumbRel) return null;
  const file = path.resolve(root, thumbRel);
  if (!file.startsWith(root + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    return null;
  }
  return src.startsWith("/") ? "/" + thumbRel : thumbRel;
}

function walkFiles(dir, predicate) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full, predicate));
    else if (!predicate || predicate(full)) results.push(full);
  }
  return results;
}

function removeEmptyDirs(dir, stopAt) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    removeEmptyDirs(path.join(dir, entry.name), stopAt);
  }
  if (dir !== stopAt && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

/**
 * 为首页卡片与相邻文章缩略图增量生成 640px 宽的 WebP 缩略图，统一存放到 assets/thumbs/。
 * 保留所有原图不改动。
 */
async function generateCardThumbs(
  sources,
  { root = ROOT, maxWidth = THUMB_MAX_WIDTH, quality = THUMB_WEBP_QUALITY, prune = true } = {}
) {
  const thumbsRoot = path.join(root, THUMBS_DIR_REL);
  const expected = new Set();
  let generated = 0;
  let skipped = 0;

  for (const src of new Set(sources.filter(Boolean))) {
    const rel = normalizeLocalPath(src);
    const thumbRel = thumbRelPath(src);
    if (!rel || !thumbRel) continue;

    const srcFile = path.resolve(root, rel);
    if (!srcFile.startsWith(root + path.sep) || !fs.statSync(srcFile, { throwIfNoEntry: false })?.isFile()) {
      continue;
    }

    const destFile = path.resolve(root, thumbRel);
    expected.add(destFile);

    const srcStat = fs.statSync(srcFile);
    const destStat = fs.statSync(destFile, { throwIfNoEntry: false });
    if (destStat && destStat.isFile() && destStat.mtimeMs >= srcStat.mtimeMs) {
      skipped++;
      continue;
    }

    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    await sharp(srcFile)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality, effort: 5 })
      .toFile(destFile);
    generated++;
  }

  let removed = 0;
  if (prune && fs.existsSync(thumbsRoot)) {
    for (const file of walkFiles(thumbsRoot, (f) => f.endsWith(".webp"))) {
      if (!expected.has(file)) {
        fs.unlinkSync(file);
        removed++;
      }
    }
    removeEmptyDirs(thumbsRoot, thumbsRoot);
  }

  return { generated, skipped, removed };
}

module.exports = {
  THUMBS_DIR_REL,
  generateCardThumbs,
  thumbAsset,
  thumbRelPath
};
