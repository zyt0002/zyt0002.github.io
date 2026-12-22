/**
 * ============================================================================
 *  CAESAR // 0002 — 站点内容配置
 *  单中文精简版：修改这一个文件即可更新个人简介、项目与博客。
 * ============================================================================
 */

window.SITE_DATA = {
  // 1. 个人信息
  profile: {
    siteCode: "Caesar",
    name: "Caesar",
    avatar: "assets/images/avatar.jpg",
    handle: "@zyt0002",
    role: "AI enthusiast · Curious builder",
    statusText: "VIBING ONLINE",
    location: "UTC+8",
    headline: "Hi, I’m Caesar.",
    bio: [
      "AI enthusiast · Curious builder.",
      "Curious about AI, human cognition, and the future.",
      "Building things, sharing ideas, and occasionally playing basketball."
    ],
    email: "lori8@vip.qq.com",
    metrics: [
      { label: "FOCUS", value: "LLM & Agent Evaluation" },
      { label: "STACK", value: "Python & AI Tools" },
      { label: "MODE", value: "Build & Share" }
    ],
    links: [
      { label: "GitHub", url: "https://github.com/zyt0002", icon: "github" },
      { label: "Email", url: "mailto:lori8@vip.qq.com", icon: "mail", title: "lori8@vip.qq.com" }
    ],
    socialIcons: [
      {
        id: "wechat",
        shortLabel: "公众号",
        label: "微信公众号：头大网络",
        qrKicker: "WECHAT OFFICIAL ACCOUNT",
        qrImage: "assets/images/wechat-qr.jpg",
        qrTitle: "头大网络",
        qrDesc: "微信扫一扫，关注我的公众号"
      },
      {
        id: "channels",
        shortLabel: "视频号",
        label: "微信视频号：头大网络",
        qrKicker: "WECHAT CHANNELS",
        qrImage: "assets/images/wechat-channels-qr.jpg",
        qrTitle: "头大网络",
        qrDesc: "微信扫一扫，关注我的视频号"
      },
      {
        id: "zhihu",
        shortLabel: "知乎",
        label: "知乎主页",
        url: "https://www.zhihu.com/people/111-41-34-70"
      }
    ]
  },

  // 2. 项目分类
  categories: [
    { id: "all", label: "全部" },
    { id: "ai", label: "AI 实验" },
    { id: "skill", label: "Agent Skill" },
    { id: "tool", label: "小工具" }
  ],

  // 3. 个人项目列表（双栏横扁左文右图，按时间倒序）
  projects: [
    {
      id: "PRJ-03",
      title: "automation-QD",
      tagline: "把日常重复的手机操作交给电脑自动跑 — 连上安卓真机，支持自动切应用分身、离线识图防卡住，无线连接、边玩游戏挂机也不卡。",
      description:
        "一个给自己写的安卓真机自动化小工具（仅供个人学习与自用参考）。起初试过电脑模拟器，发现不少页面加载受限，干脆直接接上一台备用安卓手机来跑：电脑通过 USB 或同一局域网 Wi-Fi 控制手机，自动在主应用和系统分身之间切换，读不到页面按钮时自动用本地离线 OCR 识别画面接着点。顺手做了降 CPU 优化，后台挂着的时候照常打游戏也不掉帧；遇到需要人工确认的验证弹窗会自动停下来响铃提醒，手动处理完它再接着往下跑。",
      category: "tool",
      status: "ACTIVE",
      date: "2026-12-19",
      updated: "2026-12-19",
      featured: true,
      accent: "#2563EB",
      cover: "assets/images/automation-qd-overview.jpg",
      coverFit: "cover",
      gallery: [
        { src: "assets/images/automation-qd-overview.jpg", label: "实机总览与日志" },
        { src: "assets/images/automation-qd-architecture.jpg", label: "系统架构图" },
        { src: "assets/images/automation-qd-flow.jpg", label: "真机实拍链路" },
        { src: "assets/images/automation-qd-benchmark.png", label: "低 CPU 性能实测" }
      ],
      stack: ["Python", "uiautomator2", "RapidOCR"],
      highlights: [
        "真机主身 + 应用分身自动切换：跑完一个账号自动切到系统分身继续跑，跳转外部应用后再切回也不会串号",
        "控件识别 + 本地离线 OCR 兜底：正常页面直接读控件，遇到网页或弹窗读不到按钮时自动截屏识图定位，很少卡死",
        "免插线无线跑 + 后台不抢电脑：手机和电脑连同一 Wi-Fi 即可自动发现连接（换 IP 也能自动找回）；限制了 CPU 线程与进程优先级，边打游戏边挂机不卡顿"
      ],
      repoUrl: "https://github.com/zyt0002/automation-QD"
    },
    {
      id: "PRJ-02",
      title: "llm-playground",
      tagline: "中文大语言模型交互可视化学习实验室 — 9 大模块、34 个纯前端交互实验，浏览器直接调参上手玩。",
      description:
        "从词元到智能体，在浏览器里亲手调参数、看懂大模型每一步计算。涵盖 BPE 分词、Transformer / RoPE / MoE / MLA / FlashAttention、LoRA / DPO / GRPO / RLVR 以及智能体与评测共 34 个独立交互实验，免显卡、免 API Key，纯前端打开即玩。",
      category: "ai",
      status: "LIVE",
      date: "2026-12-20",
      updated: "2026-12-20",
      featured: true,
      accent: "#00A86B",
      cover: "assets/images/llm-playground-home.jpg",
      coverFit: "cover",
      gallery: [
        { src: "assets/images/llm-playground-home.jpg", label: "首页 / 3D 采样" },
        { src: "assets/images/llm-playground-decoder.jpg", label: "Transformer 解码器" },
        { src: "assets/images/llm-playground-mla.jpg", label: "MLA 注意力" },
        { src: "assets/images/llm-playground-grpo.jpg", label: "GRPO 强化学习" }
      ],
      stack: ["JavaScript", "Interactive Lab", "LLM"],
      highlights: [
        "9 大核心模块，34 个独立交互实验，从 3D 采样曲面、自注意力热力图到 DPO/GRPO 与智能体全链路覆盖",
        "联动 11 张经典学术论文原图与本地 KaTeX 公式，滑块调参实时观察张量数值变化",
        "纯前端零依赖运行，支持 GitHub Pages 在线体验与单文件 HTML 离线运行"
      ],
      demoUrl: "https://zyt0002.github.io/llm-playground/",
      demoLabel: "在线体验",
      repoUrl: "https://github.com/zyt0002/llm-playground"
    },
    {
      id: "PRJ-01",
      title: "diagram-skill",
      tagline: "16 套独立可运行的科研与数据分析绘图模板 / Agent Skill 库，复制替换数据即可出图。",
      description:
        "一套面向科研分析与 Agent 复用的 Python 绘图代码画廊。内置 16 个零共享框架的独立绘图示例，附带代表性预览图——直接浏览预览、复制目录并替换数据即可出图，也非常适合直接喂给 AI Agent 当作画图 Skill 使用。",
      category: "skill",
      status: "ACTIVE",
      date: "2026-09-29",
      updated: "2026-12-07",
      featured: true,
      accent: "#FF4D1A",
      cover: "assets/images/diagram-benchmark-heatmap.png",
      coverFit: "contain",
      gallery: [
        { src: "assets/images/diagram-benchmark-heatmap.png", label: "能力热力图" },
        { src: "assets/images/diagram-pareto-frontier.png", label: "Pareto 前沿" },
        { src: "assets/images/diagram-radial-fan.png", label: "径向全景图" },
        { src: "assets/images/diagram-bar-higher.png", label: "分组柱状图" }
      ],
      stack: ["Python", "Matplotlib", "Agent Skill"],
      highlights: [
        "涵盖分组柱状图、雷达图、Pareto 前沿、带置信区间排行榜、能力热力图、消融面板、参数敏感性等 16 种经典图表",
        "每个示例完全独立运行，不绑定重型绘图框架，改数据就能直接出图",
        "每个模板均配有完整预览图与任务索引表，人看和给 Agent 调用都顺手"
      ],
      repoUrl: "https://github.com/zyt0002/diagram-skill",
      demoUrl: "https://github.com/zyt0002/diagram-skill#gallery",
      demoLabel: "预览画廊"
    }
  ],

  // 4. 博客时间线（按发布日期倒序：填 url 外跳，填 content 站内 Markdown 弹窗阅读）
  posts: [
    {
      id: "anthropic-agent-evals",
      date: "2026-12-22",
      title: "Anthropic 工程实践：如何从零构建可靠的智能体评测体系？",
      tag: "Agent Evaluation",
      source: "公众号 · 知乎",
      summary: "如何从零构建一套可靠的 AI 智能体评测体系？本文深度解读 Anthropic 的工程实践，结合办公自动化案例，系统拆解评测架构、评分机制、可靠性指标、四类智能体评测方案及工程落地路线，并探讨一个容易被忽视的问题：评测智能体的尺子，本身是否可靠？",
      cover: "assets/images/post-anthropic-agent-evals.jpg",
      url: "https://mp.weixin.qq.com/s/w1UiGUHDiQ58Y5pG7NreYA",
      links: [
        { label: "公众号", url: "https://mp.weixin.qq.com/s/w1UiGUHDiQ58Y5pG7NreYA" },
        { label: "知乎", url: "https://zhuanlan.zhihu.com/p/2118611826543947843" }
      ]
    },
    {
      id: "hello-world",
      date: "2026-12-20",
      title: "Hello World：终于有了自己的个人主页",
      tag: "随笔",
      source: "站内博客",
      summary:
        "汇总散落在各处的博客、文章与 Vibe 项目，记录一下，也聊聊模型越来越强之后对 idea 和 taste 的一点感受。",
      cover: "assets/images/post-hello-world.jpg",
      content: `
终于有了自己的个人主页，虽然以前折腾过无数个主页，~~但这么正经的还是第一次~~。

建立这个主页也是希望能够汇总自己散落在各处的博客、文章、Vibe 的项目等，记录一下，等老了慢慢欣赏（笑），不过后面应该会以公众号为主。

最近越来越觉得，模型越来越强，从一个天马行空的想法到一个真正可以运行的东西，中间的距离被大大缩短了，idea 和 taste 会变得越来越重要，还有人判断方向的能力（尤其是看了 [xQc Vibe 做出可玩的游戏](https://www.bilibili.com/video/BV1TsUgz2ER4) 的视频后）。将来会怎么样谁也不清楚，至于现在，就多探索、多实践、多记录吧。

> Anyway, hello world again!

\`Vibed into existence with Antigravity.\`
      `.trim()
    },
    {
      id: "terminal-bench-research-agent",
      date: "2026-12-18",
      title: "把 AI 关进命令行做科研：深度拆解 Terminal-Bench 家族与科研 Agent 的真实边界",
      tag: "Research Agent",
      source: "公众号 · 知乎",
      summary:
        "深度拆解 Terminal-Bench 4.1 与 Terminal-Bench-Science 0.1 评测体系，结合真实终端考场架构，系统分析科研 Agent 在文献、仿真、代码验证与长程迭代中的真实能力边界与常见失误。",
      cover: "assets/images/post-terminal-bench-cover.jpg",
      url: "https://mp.weixin.qq.com/s/elU5BetIllPJcmItAyhjtA",
      links: [
        { label: "公众号", url: "https://mp.weixin.qq.com/s/elU5BetIllPJcmItAyhjtA" },
        { label: "知乎", url: "https://zhuanlan.zhihu.com/p/2118753189919052430" }
      ]
    },
    {
      id: "llm-quantization-qwen",
      date: "2026-12-15",
      title: "大模型量化入门：以千问为例",
      tag: "LLM 量化",
      source: "公众号 · 知乎",
      summary:
        "从「同一个千问模型，为什么 IQ3_XXS / IQ4_XS / Q4_K_XL 体积差这么多」这一直观问题切入，讲清楚权重压缩、位宽取舍、MoE 架构特点与本地部署时的实用选型思路。",
      cover: "assets/images/post-llm-quant-cover.jpg",
      url: "https://mp.weixin.qq.com/s/x_PsFAXHj3dRMcv9EFZXFA",
      links: [
        { label: "公众号", url: "https://mp.weixin.qq.com/s/x_PsFAXHj3dRMcv9EFZXFA" },
        { label: "知乎", url: "https://zhuanlan.zhihu.com/p/2116302953204270651" }
      ]
    },
    {
      id: "agent-harness-01",
      date: "2026-08-22",
      title: "Agent Harness学习：01-从MiniAgent开始",
      tag: "Agent",
      source: "知乎",
      summary:
        "以极简可运行的 MiniAgent 为切入点，逐层拆解 ACP 协议层、Agent Loop 核心循环（历史瘦身 → 调 LLM → 执行工具）、Tools / Skill / MCP 工具层以及模型适配层的工程骨架。",
      cover: "assets/images/post-agent-harness.jpg",
      url: "https://zhuanlan.zhihu.com/p/2074575129707804200"
    }
  ]
};
