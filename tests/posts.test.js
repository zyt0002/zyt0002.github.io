const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const sharp = require("sharp");
const { parsePost, renderPage, thumbAsset } = require("../scripts/build-posts");
const { generateCardThumbs } = require("../scripts/optimize-images");
const { renderArchive } = require("../scripts/archive");
const template = fs.readFileSync(path.join(__dirname, "../templates/article.html"), "utf8");

function article(body, extra = "") {
  return `---\ntitle: 测试 & 分享\ndate: 2026-12-24\nslug: sample\n${extra}\n---\n${body}`;
}

test("短文可自动提取摘要、首图、图注和尺寸", () => {
  const post = parsePost(article("一段**正文**。\n\n![我的头像](/assets/images/avatar.jpg)").replaceAll("\n", "\r\n"));
  assert.equal(post.summary, "一段正文。");
  assert.equal(post.cover, "/assets/images/avatar.jpg");
  assert.equal(post.toc, "");
  assert.equal(post.units, 4);
  assert.doesNotMatch(renderPage(template, post, ""), /class="article-hero"|class="adjacent"|article:modified_time|00:00/);
  assert.match(post.html, /<figure><img .*width="\d+" .*<figcaption>我的头像<\/figcaption>/);
});

test("发布和更新有具体时刻时使用北京时间，显式封面渲染为横幅", () => {
  const source = article("正文", "updated: 2026-12-25 09:08\ncover: /assets/images/avatar.jpg")
    .replace("date: 2026-12-24", "date: 2026-12-24 18:35");
  const post = parsePost(source);
  const html = renderPage(template, post, "");
  assert.equal(post.date, "2026-12-24");
  assert.match(html, /datetime="2026-12-24T18:35:00\+08:00">2026\.12\.24 18:35/);
  assert.match(html, /article:modified_time" content="2026-12-25T09:08:00\+08:00"/);
  assert.match(html, /class="article-hero" src="\/assets\/images\/avatar.jpg"/);
  assert.throws(() => parsePost(source.replace("18:35", "24:00")), /日期/);
  assert.throws(() => parsePost(source.replace("12-25", "12-24")), /早于/);
});

test("相邻文章按方向链接到站内页，列表首尾各显示一篇", () => {
  const post = parsePost(article("正文"));
  const prev = parsePost(article("前文").replace("sample", "previous"));
  const next = parsePost(article("后文").replace("sample", "next"));
  const page = renderPage(template, post, "", prev, next);
  assert.match(page, /rel="prev" href="\/posts\/previous\/"/);
  assert.match(page, /rel="next" href="\/posts\/next\/"/);
  assert.doesNotMatch(renderPage(template, post, "", prev), /下一篇/);
  assert.doesNotMatch(renderPage(template, post, "", null, next), /上一篇/);
});

test("长文生成目录，重复标题也能分别跳转", () => {
  const post = parsePost(article(("## 标题\n\n" + "正文".repeat(200) + "\n\n").repeat(3)));
  assert.equal(post.minutes, 4);
  for (let i = 1; i <= 3; i++) {
    assert.ok(post.toc.includes(`href="#section-${i}"`));
    assert.ok(post.html.includes(`id="section-${i}"`));
  }
});

test("多平台文章保留站内永久链接，平台、标签和标题均转义", () => {
  const post = parsePost(article("正文 <script>alert(0)</script>",
    'tags: ["<AI>"]\nlinks: [{ label: "知乎 & 专栏", url: "https://zhuanlan.zhihu.com/p/1" }]'));
  const page = renderPage(template, post, "<script data-website-id=\"sample\"></script>");
  assert.match(page, /<title>测试 &amp; 分享 · Caesar<\/title>/);
  assert.match(page, /canonical" href="https:\/\/zyt0002.github.io\/posts\/sample\/"/);
  assert.match(page, /知乎 &amp; 专栏/);
  assert.match(page, /&lt;AI&gt;/);
  assert.match(page, /data-website-id="sample"/);
  assert.doesNotMatch(page, /<script>alert|katex.min.css/);
});

test("构建时渲染公式、高亮代码，未知语言回退为纯文本", () => {
  const post = parsePost(article("行内 $x^2$。\n\n$$\nx=2\n$$\n\n~~~js\nconst x = 2;\n~~~\n\n~~~zzz\n<a>\n~~~"));
  assert.equal(post.html.match(/class="katex"/g).length, 2);
  assert.match(post.html, /class="katex-display"/);
  assert.match(post.html, /class="hljs-keyword"/);
  assert.match(post.html, /&lt;a&gt;/);
  assert.match(renderPage(template, post, ""), /\/assets\/katex\/katex.min.css/);
});

test("无效日期、路径、链接、缺失图片在构建时报错", () => {
  assert.throws(() => parsePost(article("正文").replace("12-24", "02-30")), /日期/);
  assert.throws(() => parsePost(article("正文").replace("sample", "../other")), /slug/);
  assert.throws(() => parsePost(article("正文", 'links: [{label: bad, url: "javascript:void(0)"}]')), /links/);
  assert.throws(() => parsePost(article("![图片](./missing.png)")), /图片不存在/);
});

test("脚注复用正文引文、生成回链，脚注不计入摘要和正文字数", () => {
  const post = parsePost(article("依据[^ref]与引用[^ref]。\n\n[^ref]: [一篇论文](https://example.org/)"));
  assert.equal(post.units, 5);
  assert.equal(post.summary, "依据与引用。");
  assert.equal(post.html.match(/class="footnote-ref"/g).length, 2);
  assert.equal(post.html.match(/class="footnote-backref"/g).length, 2);
  assert.match(post.html, /脚注与参考文献/);
  assert.match(post.html, /href="https:\/\/example.org\/"/);
});

test("二级与下级标题分别生成锚点，文章列出指定项目和仓库", () => {
  const post = parsePost(article("## 标题\n\n### 小节\n\n正文", "projects: [PRJ-02]"));
  assert.deepEqual(post.projects, ["PRJ-02"]);
  const project = { id: "PRJ-02", title: "演示 & 实验", tagline: "工具", repoUrl: "https://github.com/example/test" };
  const html = renderPage(template, post, "", null, null, [project]);
  assert.match(html, /<h3 id="section-1-1">/);
  assert.match(html, /href="\/#project\/PRJ-02"/);
  assert.match(html, /演示 &amp; 实验/);
  assert.match(html, /href="https:\/\/github.com\/example\/test"/);
  assert.throws(() => parsePost(article("正文", "projects: PRJ-02")), /projects/);
});

test("归档按年、月聚合，外链保留多平台入口且不计站内字数", () => {
  const local = parsePost(article("正文", 'tags: ["C++", 随笔]\ncover: /assets/images/post-hello-world.jpg'));
  const external = {
    id: "ext", date: "2026-11-01", title: "外部文章", tag: "C++",
    summary: "外部摘要", cover: "assets/images/post-anthropic-agent-evals.jpg", units: 500, links: [
      { label: "知乎", url: "https://example.org/a" },
      { label: "公众号", url: "https://example.org/b" }
    ]
  };
  const { years, filters } = renderArchive([local, external, { ...external, id: "older", date: "2025-01-01" }]);
  assert.match(years, /2 篇 · 站内 2 字/);
  assert.match(years, /1 篇 · 站内 0 字/);
  assert.equal(years.match(/class="month"/g).length, 3);
  assert.match(years, /https:\/\/example\.org\/b/);
  assert.match(filters, /tag=C%2B%2B/);
  assert.match(filters, /C\+\+ <span class="mono">3/);
  assert.match(years, /class="entry-summary">外部摘要/);
  assert.match(years, /class="entry-thumb"/);
  assert.match(years, /assets\/thumbs\/assets\/images\/post-hello-world\.webp/);
});

test("assets/thumbs 缩略图仅用于文章预览映射，文章页保持原图", () => {
  assert.equal(
    thumbAsset("/content/posts/looking-back/cover.png"),
    "/assets/thumbs/content/posts/looking-back/cover.webp"
  );
  assert.equal(
    thumbAsset("assets/images/post-hello-world.jpg"),
    "assets/thumbs/assets/images/post-hello-world.webp"
  );
  assert.equal(thumbAsset("/assets/images/avatar.jpg"), null);
  const post = parsePost(article("正文", "cover: /assets/images/post-hello-world.jpg"));
  assert.equal(post.cardCover, "/assets/thumbs/assets/images/post-hello-world.webp");
  const prev = parsePost(article("前文", "cover: /assets/images/post-hello-world.jpg").replace("sample", "previous"));
  const page = renderPage(template, post, "", prev);
  assert.doesNotMatch(page, /assets\/thumbs/);
  assert.match(page, /<img src="\/assets\/images\/post-hello-world\.jpg"/);
});

test("增量缩略图脚本仅向 assets/thumbs 生成小图并支持跳过与清理，保留原图不变", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "caesar-img-"));
  try {
    const imgDir = path.join(tmp, "assets", "images");
    fs.mkdirSync(imgDir, { recursive: true });
    const srcPng = path.join(imgDir, "hero.png");
    await sharp({
      create: { width: 1200, height: 675, channels: 3, background: { r: 40, g: 80, b: 120 } }
    }).png().toFile(srcPng);

    const first = await generateCardThumbs(["assets/images/hero.png"], { root: tmp });
    assert.equal(first.generated, 1);
    assert.equal(first.skipped, 0);
    assert.equal(fs.existsSync(srcPng), true);
    assert.equal(thumbAsset("assets/images/hero.png", { root: tmp }), "assets/thumbs/assets/images/hero.webp");

    const second = await generateCardThumbs(["assets/images/hero.png"], { root: tmp });
    assert.equal(second.generated, 0);
    assert.equal(second.skipped, 1);

    const pruned = await generateCardThumbs([], { root: tmp });
    assert.equal(pruned.removed, 1);
    assert.equal(thumbAsset("assets/images/hero.png", { root: tmp }), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
