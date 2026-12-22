# Caesar // Homepage

纯静态个人主页（支持零框架预渲染与 Hash 深链分享）。

## 文件结构

- `index.html` — 主页面（含静态预渲染内容，对 SEO / AI 爬虫直接可读）
- `data/content.js` — 个人简介、个人项目与博客配置
- `scripts/prerender.js` — 零依赖静态预渲染脚本（修改 `data/content.js` 后运行 `node scripts/prerender.js` 同步写入 `index.html`）
- `css/style.css` — 浅色/深色双主题与响应式样式
- `js/oscilloscope.js` — ECG 心电监护（4 档心率 + 血条）与波形示波器
- `js/app.js` — 筛选、画廊弹窗、`#project/<slug>` / `#post/<id>` 深链与迷你终端
- `.nojekyll` / `robots.txt` / `sitemap.xml` — GitHub Pages 纯静态与 SEO 配置

文章同步发布到多个平台时，在 `data/content.js` 对应文章中填写 `links: [{ label: "公众号", url: "..." }, { label: "知乎", url: "..." }]`，即可展示并列阅读入口；`url` 保留为默认阅读地址（点击标题/封面默认跳转）。修改后运行 `node scripts/prerender.js`。
