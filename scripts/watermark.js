const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://zyt0002.github.io";
const WATERMARK_DIR_REL = "assets/watermarked";
const WATERMARK_TEXT = "zyt0002.github.io";
const WATERMARK_VERSION = "v2";
const LUMINANCE_THRESHOLD = 135;
const META_FILENAME = ".watermark-meta.json";

const SUPPORTED_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif"]);
const THIRD_PARTY_PREFIXES = ["orig-"];
const THIRD_PARTY_FILENAMES = new Set(["moe.png", "kv.png"]);
const THIRD_PARTY_ALT_PATTERNS = [
  /来源\s*[:：]\s*Anthropic\s*原文/i,
  /原图节选/,
  /Switch\s+Transformers/i,
  /Hugging\s+Face/i,
  /论文原图/,
  /原文原图/,
  /来源\s*[:：]\s*(?:论文|官方|原文)/i
];
const NON_TECH_TAGS = new Set(["随笔", "成长记录", "生活", "杂谈", "日记"]);

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isNonTechTags(tags) {
  if (!Array.isArray(tags) || tags.length === 0) return false;
  return tags.every((tag) => NON_TECH_TAGS.has(String(tag).trim()));
}

function normalizeLocalPath(src, basePath) {
  if (!src || typeof src !== "string" || /^(?:https?:|data:|mailto:)/i.test(src)) return null;
  const effectiveBase =
    basePath ?? (/^\.\.?\//.test(src) ? "/content/posts/" : "/");
  let url;
  try {
    url = new URL(src, SITE + effectiveBase);
  } catch {
    return null;
  }
  if (url.origin !== SITE) return null;
  const decoded = decodeURIComponent(url.pathname);
  const rel = decoded.replace(/^\/+/, "");
  if (!rel || rel.startsWith(WATERMARK_DIR_REL + "/")) return null;
  return rel;
}

function watermarkRelPath(src, basePath) {
  const rel = normalizeLocalPath(src, basePath);
  if (!rel) return null;
  const ext = path.posix.extname(rel).toLowerCase();
  if (!SUPPORTED_EXTS.has(ext)) return null;
  return `${WATERMARK_DIR_REL}/${rel}`;
}

function matchesExclude(rel, base, excludeList) {
  if (!Array.isArray(excludeList) || excludeList.length === 0) return false;
  const relLower = rel.toLowerCase();
  const baseLower = base.toLowerCase();
  for (const entry of excludeList) {
    if (typeof entry !== "string" || !entry.trim()) continue;
    const clean = entry.trim().replace(/\\/g, "/").replace(/^\.?\//, "").toLowerCase();
    if (!clean) continue;
    if (clean === baseLower || clean === relLower || relLower.endsWith("/" + clean)) {
      return true;
    }
  }
  return false;
}

/**
 * 判断正文插图是否应叠加个人网站水印。
 * 仅对站内 content/posts/ 下的原创技术正文图返回 true，自动跳过封面图、外链图、
 * orig-* / 第三方原图、含第三方出处特征词的图注、watermarkExclude 与 watermark: false。
 */
function shouldWatermark(src, altText = "", excludeList = [], options = {}) {
  if (options.enabled === false || options.isCover === true) return false;
  if (options.enabled == null && isNonTechTags(options.tags)) return false;

  const rel = normalizeLocalPath(src, options.basePath);
  if (!rel || !rel.startsWith("content/posts/")) return false;

  const ext = path.posix.extname(rel).toLowerCase();
  if (!SUPPORTED_EXTS.has(ext)) return false;

  const base = path.posix.basename(rel);
  const baseLower = base.toLowerCase();
  const stemLower = baseLower.slice(0, -ext.length);

  // 跳过封面图（如 content/posts/<slug>/cover.png）
  if (stemLower === "cover") return false;

  // 跳过第三方原图前缀与已知第三方原图文件名
  if (THIRD_PARTY_PREFIXES.some((prefix) => baseLower.startsWith(prefix))) return false;
  if (THIRD_PARTY_FILENAMES.has(baseLower)) return false;

  // 跳过文章 frontmatter watermarkExclude 显式排除项
  if (matchesExclude(rel, base, excludeList)) return false;

  // 跳过图注中带第三方原图出处特征词的图片
  const alt = String(altText || "").trim();
  if (alt && THIRD_PARTY_ALT_PATTERNS.some((pattern) => pattern.test(alt))) {
    return false;
  }

  return true;
}

/**
 * 同步查询对应的已生成水印图路径；若不存在则返回 null（供 parsePost 优雅回退原图）。
 */
function watermarkAsset(src, { root = ROOT, basePath } = {}) {
  const wmRel = watermarkRelPath(src, basePath);
  if (!wmRel) return null;
  const resolvedRoot = path.resolve(root);
  const file = path.resolve(resolvedRoot, wmRel);
  if (!file.startsWith(resolvedRoot + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    return null;
  }
  return src.startsWith("/") ? "/" + wmRel : wmRel;
}

/**
 * 计算右下角出版级图纸签名水印的字号、外描边、留白与 SVG 覆盖尺寸。
 */
function measureWatermarkLayout(imgWidth, imgHeight, text = WATERMARK_TEXT) {
  const maxWidth = Math.max(40, Math.floor(imgWidth * 0.44));
  const maxHeight = Math.max(16, Math.floor(imgHeight * 0.18));

  const targetByWidth = imgWidth * 0.0135;
  const targetByHeight = imgHeight * 0.028;
  let fontSize = Math.round(Math.max(11, Math.min(19, targetByWidth, targetByHeight)));

  const measure = (fsPx) => {
    const strokeWidth = +(Math.max(2.2, fsPx * 0.19)).toFixed(1);
    const strokePad = Math.ceil(strokeWidth) + 2;
    const prefix = "// ";
    const fullLen = prefix.length + text.length;
    const textWidth = Math.ceil(fullLen * fsPx * 0.67);
    const textHeight = Math.ceil(fsPx * 1.32);
    const marginX = Math.round(Math.max(12, Math.min(28, imgWidth * 0.018)));
    const marginY = Math.round(Math.max(10, Math.min(24, imgHeight * 0.018)));
    const svgW = Math.min(imgWidth, strokePad + textWidth + marginX);
    const svgH = Math.min(imgHeight, strokePad + textHeight + marginY);
    return { fsPx, strokeWidth, strokePad, textWidth, textHeight, marginX, marginY, svgW, svgH };
  };

  let m = measure(fontSize);
  while (
    fontSize > 8 &&
    (m.strokePad + m.textWidth + m.marginX > maxWidth ||
      m.strokePad + m.textHeight + m.marginY > maxHeight)
  ) {
    fontSize -= 1;
    m = measure(fontSize);
  }

  return m;
}

/**
 * 采样右下角水印覆盖区域的感知平均亮度（0~255），自动区分亮底科研图表与暗底图。
 */
async function sampleCornerLuminance(imageInput, imgWidth, imgHeight, layout) {
  const m = layout || measureWatermarkLayout(imgWidth, imgHeight);
  const width = Math.max(1, Math.min(imgWidth, m.svgW));
  const height = Math.max(1, Math.min(imgHeight, m.svgH));
  const left = Math.max(0, imgWidth - width);
  const top = Math.max(0, imgHeight - height);

  const stats = await sharp(imageInput)
    .extract({ left, top, width, height })
    .stats();

  const ch = stats.channels || [];
  let lum = 255;
  if (ch.length >= 3) {
    lum = 0.2126 * ch[0].mean + 0.7152 * ch[1].mean + 0.0722 * ch[2].mean;
  } else if (ch.length >= 1) {
    lum = ch[0].mean;
  }

  // 若存在透明通道，按浅色页面底色做混合估算，避免透明底图被误判为暗底
  if (ch.length === 2 || ch.length === 4) {
    const alphaMean = ch[ch.length - 1].mean / 255;
    if (alphaMean < 0.99) {
      lum = lum * alphaMean + 245 * (1 - alphaMean);
    }
  }

  return lum;
}

/**
 * 构造右下角通透自适应 SVG 图纸签名水印：无笨重实底胶囊，
 * 依据右下角实际亮度自动切换亮底/暗底柔和等宽文字、柔光外描边与品牌信号橙双斜杠。
 */
function buildWatermarkSvg(imgWidth, imgHeight, text = WATERMARK_TEXT, options = {}) {
  const m = measureWatermarkLayout(imgWidth, imgHeight, text);
  const safeText = escapeXml(text);
  const isLight = options.tone
    ? options.tone === "light"
    : typeof options.luminance === "number"
      ? options.luminance >= LUMINANCE_THRESHOLD
      : true;

  const palette = isLight
    ? {
        textFill: "rgba(22, 23, 26, 0.44)",
        stroke: "rgba(255, 255, 255, 0.78)",
        accent: "rgba(255, 77, 26, 0.62)"
      }
    : {
        textFill: "rgba(244, 245, 247, 0.54)",
        stroke: "rgba(15, 17, 20, 0.6)",
        accent: "rgba(255, 108, 61, 0.72)"
      };

  const textX = Math.max(m.strokePad, m.svgW - m.marginX);
  const textY = Math.max(
    m.fsPx,
    +(m.svgH - m.marginY - Math.ceil(m.fsPx * 0.22)).toFixed(1)
  );
  const textStyle = `paint-order: stroke; stroke: ${palette.stroke}; stroke-width: ${m.strokeWidth}px; stroke-linejoin: round; stroke-linecap: round;`;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${m.svgW}" height="${m.svgH}" viewBox="0 0 ${m.svgW} ${m.svgH}">`,
    `  <text x="${textX}" y="${textY}" text-anchor="end" font-family="JetBrains Mono, Cascadia Code, Consolas, Menlo, Monaco, Courier New, monospace" font-size="${m.fsPx}" font-weight="500" letter-spacing="0.06em" paint-order="stroke" stroke="${palette.stroke}" stroke-width="${m.strokeWidth}" stroke-linejoin="round" stroke-linecap="round" style="${textStyle}" fill="${palette.textFill}"><tspan fill="${palette.accent}" font-weight="600">//</tspan>&#160;${safeText}</text>`,
    `</svg>`
  ].join("\n");

  return Buffer.from(svg, "utf8");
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

function readMeta(metaFile) {
  try {
    return JSON.parse(fs.readFileSync(metaFile, "utf8"));
  } catch {
    return null;
  }
}

function writeFormat(pipeline, ext) {
  if (ext === ".jpg" || ext === ".jpeg") {
    return pipeline.jpeg({ quality: 92, mozjpeg: true });
  }
  if (ext === ".webp") {
    return pipeline.webp({ quality: 90, effort: 5 });
  }
  if (ext === ".avif") {
    return pipeline.avif({ quality: 75 });
  }
  return pipeline.png({ compressionLevel: 9 });
}

/**
 * 增量生成带右下角水印的原创技术图，统一输出到 assets/watermarked/<相对路径>。
 * 绝对不修改原始图片；自动跳过已最新且水印配置版本未变的文件，并清理不再引用的孤儿水印文件。
 */
async function generateWatermarks(
  items = [],
  {
    root = ROOT,
    text = WATERMARK_TEXT,
    version = WATERMARK_VERSION,
    prune = true
  } = {}
) {
  const resolvedRoot = path.resolve(root);
  const wmRoot = path.join(resolvedRoot, WATERMARK_DIR_REL);
  const metaFile = path.join(wmRoot, META_FILENAME);
  const prevMeta = readMeta(metaFile);
  const configChanged = !prevMeta || prevMeta.version !== version || prevMeta.text !== text;

  const expected = new Set();
  const seenSrc = new Set();
  let generated = 0;
  let skipped = 0;

  for (const rawItem of items || []) {
    if (!rawItem) continue;
    const item = typeof rawItem === "string" ? { src: rawItem } : rawItem;
    const { src, alt = "", excludeList = [], enabled, tags, isCover } = item;
    if (!shouldWatermark(src, alt, excludeList, { enabled, tags, isCover })) continue;

    const rel = normalizeLocalPath(src);
    const wmRel = watermarkRelPath(src);
    if (!rel || !wmRel || seenSrc.has(rel)) continue;
    seenSrc.add(rel);

    const srcFile = path.resolve(resolvedRoot, rel);
    if (!srcFile.startsWith(resolvedRoot + path.sep) || !fs.statSync(srcFile, { throwIfNoEntry: false })?.isFile()) {
      continue;
    }

    const destFile = path.resolve(resolvedRoot, wmRel);
    if (!destFile.startsWith(resolvedRoot + path.sep)) continue;
    expected.add(destFile);

    const srcStat = fs.statSync(srcFile);
    const destStat = fs.statSync(destFile, { throwIfNoEntry: false });
    if (!configChanged && destStat && destStat.isFile() && destStat.mtimeMs >= srcStat.mtimeMs) {
      skipped++;
      continue;
    }

    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    const { data: rotatedBuf, info } = await sharp(srcFile)
      .rotate()
      .toBuffer({ resolveWithObject: true });

    const layout = measureWatermarkLayout(info.width, info.height, text);
    const luminance = await sampleCornerLuminance(rotatedBuf, info.width, info.height, layout);
    const overlay = buildWatermarkSvg(info.width, info.height, text, { luminance });
    const ext = path.extname(destFile).toLowerCase();
    const pipeline = sharp(rotatedBuf).composite([
      { input: overlay, gravity: "southeast" }
    ]);
    await writeFormat(pipeline, ext).toFile(destFile);
    generated++;
  }

  let removed = 0;
  if (prune && fs.existsSync(wmRoot)) {
    for (const file of walkFiles(wmRoot, (f) => path.basename(f) !== META_FILENAME)) {
      if (!expected.has(file)) {
        fs.unlinkSync(file);
        removed++;
      }
    }
    if (expected.size === 0 && fs.existsSync(metaFile)) {
      fs.unlinkSync(metaFile);
    }
    removeEmptyDirs(wmRoot, wmRoot);
    if (expected.size === 0 && fs.existsSync(wmRoot) && fs.readdirSync(wmRoot).length === 0) {
      fs.rmdirSync(wmRoot);
    }
  }

  if (expected.size > 0 && (configChanged || generated > 0 || !fs.existsSync(metaFile))) {
    fs.mkdirSync(wmRoot, { recursive: true });
    fs.writeFileSync(
      metaFile,
      JSON.stringify({ version, text }, null, 2) + "\n",
      "utf8"
    );
  }

  return { generated, skipped, removed, total: expected.size };
}

module.exports = {
  WATERMARK_DIR_REL,
  WATERMARK_TEXT,
  WATERMARK_VERSION,
  LUMINANCE_THRESHOLD,
  NON_TECH_TAGS,
  isNonTechTags,
  shouldWatermark,
  watermarkAsset,
  watermarkRelPath,
  measureWatermarkLayout,
  sampleCornerLuminance,
  buildWatermarkSvg,
  generateWatermarks
};
