const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const sharp = require("sharp");
const { parsePost, renderCopyright, renderPage, thumbAsset, watermarkAsset } = require("../scripts/build-posts");
const { generateCardThumbs } = require("../scripts/optimize-images");
const {
  WATERMARK_VERSION,
  buildWatermarkSvg,
  generateWatermarks,
  shouldWatermark
} = require("../scripts/watermark");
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
  assert.equal(post.minutes, 3);
  for (let i = 1; i <= 3; i++) {
    assert.ok(post.toc.includes(`href="#section-${i}"`));
    assert.ok(post.html.includes(`id="section-${i}"`));
  }
});

test("预计阅读时间按 500 字/分钟 + 每张配图 15 秒加权计算", () => {
  const textOnly = parsePost(article("正文".repeat(500))); // 1000 字 -> 2 min
  assert.equal(textOnly.minutes, 2);
  const withImages = parsePost(
    article(
      "正文".repeat(500) + "\n\n![图1](/assets/images/avatar.jpg)\n\n![图2](/assets/images/avatar.jpg)",
      "cover: /assets/images/avatar.jpg"
    )
  ); // 1000 字 + 3 张图 (0.75 min) -> ceil(2.75) = 3 min
  assert.equal(withImages.minutes, 3);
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

test("同一脚注高频引用（> 3 次）折叠为单个带计数徽章的回链", () => {
  const refs = Array.from({ length: 8 }, (_, i) => `第${i + 1}处[^hot]`).join("、");
  const post = parsePost(article(`${refs}。\n\n[^hot]: [高频参考文献](https://example.org/hot)`));
  assert.equal(post.html.match(/class="footnote-ref"/g).length, 8);
  assert.equal(post.html.match(/class="footnote-backref\b/g).length, 1);
  assert.match(
    post.html,
    /<a href="#fnref1" class="footnote-backref footnote-backref-grouped" title="返回正文首次引用处（全文共引用 8 处）" aria-label="返回正文首次引用处（全文共引用 8 处）">↩<span class="fn-ref-count mono">×8<\/span><\/a>/
  );
  assert.doesNotMatch(post.html, /href="#fnref1:1"/);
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

test("shouldWatermark 精准识别原创技术图并跳过第三方原图、排除项与非技术随笔", () => {
  assert.equal(
    shouldWatermark(
      "/content/posts/anthropic-agent-evals/fig-01-sales-agent-checkpoints.png",
      "图 1 以销售数据报告为例。（自绘中文图解）"
    ),
    true
  );
  assert.equal(
    shouldWatermark(
      "/content/posts/anthropic-agent-evals/fig-03-passk-comparison-cn.png",
      "图 5 pass@k 对比。（自绘中文图解，方法参考 Anthropic 原文）"
    ),
    true
  );

  // 跳过 orig-* 前缀与已知第三方原图文件名
  assert.equal(shouldWatermark("/content/posts/anthropic-agent-evals/orig-01-single-vs-agent-eval.png", "图解"), false);
  assert.equal(shouldWatermark("/content/posts/llm-quantization-qwen/moe.png", "架构图"), false);
  assert.equal(shouldWatermark("/content/posts/llm-quantization-qwen/kv.png", "缓存图"), false);

  // 跳过图注中含第三方原图出处特征词的图片
  assert.equal(shouldWatermark("/content/posts/demo/chart-1.png", "系统结构。来源：Anthropic 原文。"), false);
  assert.equal(shouldWatermark("/content/posts/demo/chart-2.png", "某模型的键值缓存原图节选。"), false);
  assert.equal(shouldWatermark("/content/posts/demo/chart-3.png", "论文《Switch Transformers》图 2 节选"), false);
  assert.equal(shouldWatermark("/content/posts/demo/chart-4.png", "来自 Hugging Face 官方博客图示"), false);

  // 跳过非正文路径、封面图与外链图
  assert.equal(shouldWatermark("/assets/images/post-hello-world.jpg", "封面"), false);
  assert.equal(shouldWatermark("/content/posts/looking-back/cover.png", "封面"), false);
  assert.equal(shouldWatermark("https://example.com/content/posts/demo/fig.png", "外链"), false);

  // 支持 watermarkExclude（按文件名或相对路径）与 watermark: false / 非技术随笔 tags 控制
  assert.equal(
    shouldWatermark("/content/posts/demo/custom-fig.png", "自绘图", ["custom-fig.png"]),
    false
  );
  assert.equal(
    shouldWatermark("/content/posts/demo/custom-fig.png", "自绘图", ["demo/custom-fig.png"]),
    false
  );
  assert.equal(
    shouldWatermark("/content/posts/demo/custom-fig.png", "自绘图", [], { enabled: false }),
    false
  );
  assert.equal(
    shouldWatermark("/content/posts/looking-back/qq-profile.png", "老照片", [], { tags: ["随笔", "成长记录"] }),
    false
  );
  assert.equal(
    shouldWatermark("/content/posts/looking-back/qq-profile.png", "老照片", [], { enabled: true, tags: ["随笔", "成长记录"] }),
    true
  );
});

test("generateWatermarks 增量生成右下角水印图，支持跳过、版本失效与清理，且原图字节不变", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "caesar-wm-"));
  try {
    const postImgDir = path.join(tmp, "content", "posts", "demo");
    fs.mkdirSync(postImgDir, { recursive: true });
    const origFig = path.join(postImgDir, "fig-01.png");
    const thirdParty = path.join(postImgDir, "orig-01.png");
    const coverImg = path.join(postImgDir, "cover.png");

    await sharp({
      create: { width: 1200, height: 640, channels: 4, background: { r: 245, g: 247, b: 250, alpha: 1 } }
    }).png().toFile(origFig);
    await sharp({
      create: { width: 800, height: 450, channels: 3, background: { r: 30, g: 40, b: 55 } }
    }).png().toFile(thirdParty);
    await sharp({
      create: { width: 1200, height: 675, channels: 3, background: { r: 20, g: 20, b: 24 } }
    }).png().toFile(coverImg);

    const beforeBytes = fs.readFileSync(origFig);
    const mdSource = article(
      "![自绘架构图](./demo/fig-01.png)\n\n![第三方原图](./demo/orig-01.png)",
      "cover: ./demo/cover.png\ntags: [Agent Evaluation]"
    );

    // 水印未生成前：parsePost 同步优雅回退原图，并收集 watermarkTargets
    const beforePost = parsePost(mdSource, { root: tmp });
    assert.deepEqual(beforePost.watermarkTargets, [
      { src: "/content/posts/demo/fig-01.png", alt: "自绘架构图" }
    ]);
    assert.match(beforePost.html, /src="\/content\/posts\/demo\/fig-01\.png"/);
    assert.equal(watermarkAsset("/content/posts/demo/fig-01.png", { root: tmp }), null);

    // 首次生成水印
    const first = await generateWatermarks(
      [
        { src: "/content/posts/demo/fig-01.png", alt: "自绘架构图" },
        { src: "/content/posts/demo/orig-01.png", alt: "第三方原图" },
        { src: "/content/posts/demo/cover.png", alt: "封面" }
      ],
      { root: tmp }
    );
    assert.equal(first.generated, 1);
    assert.equal(first.skipped, 0);
    assert.equal(first.removed, 0);

    // 原图字节完全不变
    assert.deepEqual(fs.readFileSync(origFig), beforeBytes);
    assert.equal(watermarkAsset("/content/posts/demo/orig-01.png", { root: tmp }), null);
    assert.equal(watermarkAsset("/content/posts/demo/cover.png", { root: tmp }), null);

    const wmUrl = watermarkAsset("/content/posts/demo/fig-01.png", { root: tmp });
    assert.equal(wmUrl, "/assets/watermarked/content/posts/demo/fig-01.png");
    const wmFile = path.join(tmp, wmUrl.slice(1));
    const wmMeta = await sharp(wmFile).metadata();
    assert.equal(wmMeta.width, 1200);
    assert.equal(wmMeta.height, 640);
    assert.notDeepEqual(fs.readFileSync(wmFile), beforeBytes);

    // 水印存在后：parsePost 仅替换正文原创图，保留宽高，封面图与第三方原图保持原图
    const afterPost = parsePost(mdSource, { root: tmp });
    assert.match(
      afterPost.html,
      /src="\/assets\/watermarked\/content\/posts\/demo\/fig-01\.png"[^>]*width="1200" height="640"/
    );
    assert.match(afterPost.html, /src="\/content\/posts\/demo\/orig-01\.png"/);
    assert.equal(afterPost.cover, "/content/posts/demo/cover.png");
    const rendered = renderPage(template, afterPost, "");
    assert.match(rendered, /class="article-hero" src="\/content\/posts\/demo\/cover\.png"/);

    // frontmatter watermark: false 或 watermarkExclude 可跳过水印
    const disabledPost = parsePost(article("![自绘架构图](./demo/fig-01.png)", "watermark: false"), { root: tmp });
    assert.equal(disabledPost.watermarkTargets.length, 0);
    assert.match(disabledPost.html, /src="\/content\/posts\/demo\/fig-01\.png"/);

    const excludedPost = parsePost(
      article("![自绘架构图](./demo/fig-01.png)", "watermarkExclude: [fig-01.png]"),
      { root: tmp }
    );
    assert.equal(excludedPost.watermarkTargets.length, 0);
    assert.match(excludedPost.html, /src="\/content\/posts\/demo\/fig-01\.png"/);

    assert.throws(() => parsePost(article("正文", "watermark: yes"), { root: tmp }), /watermark/);
    assert.throws(() => parsePost(article("正文", "watermarkExclude: fig-01.png"), { root: tmp }), /watermarkExclude/);

    // 增量跳过
    const second = await generateWatermarks(["/content/posts/demo/fig-01.png"], { root: tmp });
    assert.equal(second.generated, 0);
    assert.equal(second.skipped, 1);

    // 配置版本变化时重新生成
    assert.equal(WATERMARK_VERSION, "v2");
    const lightSvg = buildWatermarkSvg(1200, 640, "zyt0002.github.io", { luminance: 240 }).toString("utf8");
    const darkSvg = buildWatermarkSvg(1200, 640, "zyt0002.github.io", { luminance: 30 }).toString("utf8");
    assert.doesNotMatch(lightSvg, /<rect\b/);
    assert.doesNotMatch(darkSvg, /<rect\b/);
    assert.match(lightSvg, /rgba\(22, 23, 26, 0\.44\)/);
    assert.match(lightSvg, /rgba\(255, 255, 255, 0\.78\)/);
    assert.match(darkSvg, /rgba\(244, 245, 247, 0\.54\)/);
    assert.match(darkSvg, /rgba\(15, 17, 20, 0\.6\)/);

    const bumped = await generateWatermarks(["/content/posts/demo/fig-01.png"], { root: tmp, version: "v3" });
    assert.equal(bumped.generated, 1);
    assert.equal(bumped.skipped, 0);

    // 孤儿清理
    const pruned = await generateWatermarks([], { root: tmp });
    assert.equal(pruned.removed, 1);
    assert.equal(watermarkAsset("/content/posts/demo/fig-01.png", { root: tmp }), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("版权声明区块包含作者、发布/更新时间、干净永久链接与完整声明文案并正确转义", () => {
  const tplWithCopyright = template.includes("{{copyright}}")
    ? template
    : template.replace("{{related}}", "{{related}}\n{{copyright}}");

  const basicPost = parsePost(article("正文"));
  const basicPage = renderPage(tplWithCopyright, basicPost, "");
  assert.match(basicPage, /<section class="article-copyright" aria-label="版权声明">/);
  assert.match(basicPage, /<h2>版权声明<\/h2>/);
  assert.match(basicPage, /<dt>作者<\/dt><dd>Caesar<\/dd>/);
  assert.match(basicPage, /<dt>首次发布<\/dt><dd><time datetime="2026-12-24">2026\.12\.24<\/time><\/dd>/);
  assert.doesNotMatch(basicPage, /最后更新/);
  assert.match(
    basicPage,
    /<a class="copyright-permalink" href="https:\/\/zyt0002\.github\.io\/posts\/sample\/">https:\/\/zyt0002\.github\.io\/posts\/sample\/<\/a>/
  );
  assert.match(basicPage, /class="copy-permalink"/);
  assert.doesNotMatch(basicPage, /utm_source/i);
  assert.match(
    basicPage,
    /本文原创内容保留所有权利。欢迎分享原文链接，未经授权，请勿全文转载、搬运或改编发布。合理引用请注明作者及原文出处。第三方引用素材的权利归原权利人所有。/
  );
  assert.match(
    basicPage,
    /个人主页：<a href="https:\/\/zyt0002\.github\.io\/">https:\/\/zyt0002\.github\.io\/<\/a>/
  );

  // 有更新日期时渲染最后更新
  const updatedPost = parsePost(
    article("正文", "updated: 2026-12-25 09:30").replace("date: 2026-12-24", "date: 2026-12-24 18:00")
  );
  const updatedHtml = renderPage(tplWithCopyright, updatedPost, "");
  assert.match(updatedHtml, /<dt>首次发布<\/dt><dd><time datetime="2026-12-24T18:00:00\+08:00">2026\.12\.24 18:00<\/time><\/dd>/);
  assert.match(updatedHtml, /<dt>最后更新<\/dt><dd><time datetime="2026-12-25T09:30:00\+08:00">2026\.12\.25 09:30<\/time><\/dd>/);

  // 特殊字符正确转义
  const escaped = renderCopyright({
    ...basicPost,
    author: 'Caesar & <script>"x"</script>',
    url: '/posts/a&b"c/'
  });
  assert.match(escaped, /Caesar &amp; &lt;script&gt;&quot;x&quot;&lt;\/script&gt;/);
  assert.match(escaped, /https:\/\/zyt0002\.github\.io\/posts\/a&amp;b&quot;c\//);
  assert.doesNotMatch(escaped, /<script>/);
});

test("中文全角标点与汉字紧邻的加粗和斜体能正常解析，不影响纯 ASCII 语法", () => {
  const md = [
    "通常用**单元测试（正确性）+ LLM Rubric（代码质量）**打底。",
    "**去掉大模型裁判并不自动等于客观可靠。**确定性的验证器代码。",
    "粗磨带来的**微吸收偏差（microabsorption）**与 XRF。",
    "强调**“关键引用”**和**「专有名词」**再接正文。",
    "半角括号**单元测试(正确性)**打底与前括号**(提示)**说明。",
    "**甲**、**乙**、**丙**。",
    "保留 foo_bar_baz 和 2 * 3 * 4 原样。"
  ].join("\n\n");
  const post = parsePost(article(md));
  assert.doesNotMatch(post.html, /\*\*/);
  assert.match(post.html, /<strong>单元测试（正确性）\+ LLM Rubric（代码质量）<\/strong>打底/);
  assert.match(post.html, /<strong>去掉大模型裁判并不自动等于客观可靠。<\/strong>确定性/);
  assert.match(post.html, /<strong>微吸收偏差（microabsorption）<\/strong>与/);
  assert.match(post.html, /<strong>“关键引用”<\/strong>和<strong>「专有名词」<\/strong>再接正文/);
  assert.match(post.html, /<strong>单元测试\(正确性\)<\/strong>打底与前括号<strong>\(提示\)<\/strong>说明/);
  assert.match(post.html, /<strong>甲<\/strong>、<strong>乙<\/strong>、<strong>丙<\/strong>/);
  assert.match(post.html, /foo_bar_baz/);
  assert.match(post.html, /2 \* 3 \* 4/);
});
