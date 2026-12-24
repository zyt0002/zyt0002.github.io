# Caesar // Homepage

主页、项目和博客由 GitHub Pages 直接提供静态文件。Node.js 20 或更高版本用于本地构建和预览。

## 本地运行

```powershell
npm ci
npm run preview
```

打开 [主页文章列表](http://127.0.0.1:4173/#blog)。预览服务只监听本机，按 Ctrl+C 结束。在另一个终端运行 `npm run build` 后刷新浏览器即可查看正文或数据变更。指定其他端口可用 `$env:PORT=4174`。

## 写文章

在 `content/posts/` 新建 Markdown 文件，例如 `my-note.md`。同名文件夹存放插图。可以参考 [回望来时路](content/posts/looking-back.md) 和 [Hello World](content/posts/hello-world.md)。

```markdown
---
title: 我的第一篇笔记
date: 2026-12-24
slug: my-note
tags: [随笔, 技术]
summary: 这是一篇示例笔记。
---

正文从这里开始。

## 第一节

继续写正文。
```

- 必填项为 `title`、`date` 和 `slug`。使用小写英文字母、数字和中划线组成唯一的 slug，发布后保持不变。示例地址为 `/posts/my-note/`。
- `date` 可精确到分钟，例如 `date: "2026-12-24 18:35"`。如需另外展示修改时间，填写 `updated: "2026-12-25 09:08"`。时分均按北京时间（UTC+8）解释，只写日期时不会补零点。站内文章按发布时间生成上一篇、下一篇。
- 封面可填 `cover: ./my-note/cover.jpg`，同时用作文章页横幅和主页缩略图。省略时只在列表和分享卡片中使用正文首图，避免正文重复展示。无图时主页使用纯文字卡片。省略 `summary` 时构建脚本从正文提取摘要。
- 单独成段的 `![图注](./my-note/photo.jpg)` 会生成图注，支持点击放大。本地图片路径从 Markdown 文件所在目录起算，也可使用 `/assets/` 开头的站内路径。
- 正文从二级标题开始。正文段落每个汉字或英文单词计 1 字，按每分钟 350 字估算。至少 1000 字且有 3 个二级标题时生成目录，宽屏靠右显示并高亮当前章节，窄屏默认折叠。代码块标注语言可启用高亮，行内公式用 `$x^2$`，独立公式用 `$$` 包围。原始 HTML 会转义。
- 同步发布时，把实际发布地址放到文章元数据中的 `links`。主页标题和封面仍然进入本站，平台按钮单独打开外链。

```yaml
links:
  - label: 知乎
    url: https://zhuanlan.zhihu.com/p/123456
  - label: 公众号
    url: https://mp.weixin.qq.com/s/example
```

## 阅读与归档

- [文章归档](http://127.0.0.1:4173/archive/) 从时间线生成，按年、月列出站内与外链文章。发布热力图根据发布日期计数，同一条记录有多个平台也只计一次。站内字数只统计本站 Markdown 的正文段落。
- 标题旁的链接按钮可复制章节地址。浏览器在本机记录未读完的正文位置，下次打开时点击提示继续阅读。关闭提示或读完后清除记录。带章节锚点的直链优先定位到章节。
- `tags` 数组里的标签可从文章、主页或归档点击筛选。外链也支持原有的 `tag` 字段。归档筛选结果可以直接分享，例如 `/archive/?tag=随笔`。
- 若要关联项目，在文章 YAML 或外链记录中加入 `projects: ["PRJ-02"]`，使用 `data/content.js` 的项目 ID。站内文末显示项目和仓库入口，项目弹窗反向列出相关文章。
- 引用可用标准 Markdown 脚注。桌面端悬停脚注编号可预览，点击前往文末，再点击回箭头返回。

```markdown
这里引用一篇论文。[^paper]

[^paper]: 作者，论文题目，年份。[原文](https://example.org/)
```

## 构建与发布

1. 仅有外链的文章、项目和个人简介维护在 `data/content.js`。站内正文只维护 Markdown。
2. 运行 `npm run build` 和 `npm test`。构建入口 `scripts/prerender.js` 调用 `scripts/build-posts.js`、`scripts/archive.js`，同步生成 `posts/<slug>/index.html`、`archive/index.html`、首页预渲染内容和 `sitemap.xml`。有公式时还会复制 KaTeX 样式和字体到 `assets/katex/`。
3. 预览文章页和主页，核对外链、封面、目录、手机布局与明暗主题。迷你终端 `blog` 列出文章，`read 1` 打开最新一篇。旧的 `#post/hello-world` 会跳转到独立页。
4. 正式发布时将源文件、引用的资源和构建产物一起提交到现有 GitHub Pages 发布分支。仓库保留 `.nojekyll`。仓库根目录内的 Markdown 和图片也可能通过公开地址访问，请先检查隐私，不要把私人草稿放进发布目录。
5. 文章页从主页继承 Umami 的站点 ID 和域名限制。生产域名为 `zyt0002.github.io`，本地预览不会用来验证线上统计。

正文模板、样式和交互分别位于 `templates/article.html`、`css/article.css`、`js/article.js`。主页交互和示波器分别由 `js/app.js` 与 `js/oscilloscope.js` 管理。
