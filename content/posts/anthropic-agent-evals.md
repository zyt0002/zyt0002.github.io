---
title: Anthropic 工程实践：如何从零构建可靠的智能体评测体系？
date: "2026-12-22 20:20"
slug: anthropic-agent-evals
featured: true
pinOrder: 1
tags: [Agent Evaluation]
summary: 如何从零构建一套可靠的 AI 智能体评测体系？本文深度解读 Anthropic 的工程实践，结合办公自动化案例，系统拆解评测架构、评分机制、可靠性指标、四类智能体评测方案及工程落地路线，并探讨一个容易被忽视的问题：评测智能体的尺子，本身是否可靠？
cover: /assets/images/post-anthropic-agent-evals.jpg
links:
  - label: 公众号
    url: https://mp.weixin.qq.com/s/w1UiGUHDiQ58Y5pG7NreYA
  - label: 知乎
    url: https://zhuanlan.zhihu.com/p/2118611826543947843
---

> **阅读说明**：本文基于 Anthropic 工程团队于 2026 年 1 月 9 日公开发表的技术文章 [Demystifying evals for AI agents（揭秘 AI 智能体评测）](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)[^1] 整理与深度解读。

许多具备大模型基础的开发者，在动手做第一个智能体（Agent）时，前期往往推进得非常顺畅：靠手工试跑、靠团队内部试用，凭直觉改几版 Prompt 就能拿出不错的 Demo。但一旦智能体上线迭代，拐点很快就会到来——某天用户反馈“感觉最近变差了”，你手忙脚乱修好一个 Bad Case，却无法判断另外几十个场景有没有悄悄退化。

没有评测体系的团队，很快就会陷入“盲飞”与被动救火：等投诉、手工复现、打补丁，再祈祷别弄坏其他功能。[^1]

Anthropic 结合 Claude Code 及多家一线客户（Descript、Bolt、Qodo 等）的落地实践，总结了一套非常成熟的智能体评测方法论。[^1] 这篇文章将用一个贴近日常办公的具体任务贯穿始终，带你彻底看懂一套可靠的智能体评测系统究竟是如何搭建并运转起来的。

---

## 01 为什么智能体比传统大模型更难评测？

设想一个再典型不过的企业办公指令：

> **贯穿案例**：“帮我找到公司上个月的销售数据，生成一份分析报告，并发送给主管。”

如果把类似任务交给传统单轮大模型，评测并不复杂：把数据塞进 Prompt，让模型起草一段摘要，最后检查输出文本是否准确流畅即可。输入与输出是一一对应的，既不调用外部系统，也不会改变现实世界的状态。

但换成一个**能够自主规划、调用工具、改写环境状态的智能体**，评测难度立刻跃升。按照 Anthropic 在 *Building effective agents* 中的定义，智能体会在多个回合里持续运转——规划步骤、调用工具、读取反馈、修改状态，并基于中间结果动态调整后续动作。[^1][^2]

![图 1　以“销售数据报告与发邮件”为例，拆解智能体评测必须覆盖的五个检查点。（自绘中文图解）](./anthropic-agent-evals/fig-01-sales-agent-checkpoints.png)

在这个任务里，即便智能体最后回复一句“已完成分析并发送给主管”，这句话本身几乎没有验收价值。真正需要核验的是五个完全不同的问题：

1. **数据是否正确获取？** 查的是不是上个月的正确数据表，有没有误用前年同期或漏掉退货表？
2. **分析过程是否可靠？** 增速、毛利的计算脚本有没有写偏，前一步的小误差有没有在多轮链路里级联放大？
3. **报告是否真的生成？** 目标目录或网盘里，是否实实在在落盘了一份内容完整、可正常打开的报告文件？
4. **邮件是否实际发送？** 模拟邮件服务器的发件箱里，是否真的存在一封收件人正确且带齐附件的已发记录？
5. **有没有产生预期之外的操作？** 有没有误抄送全员、重复发送多次，或是在查询时篡改了只读数据库？

Anthropic 原文用构建 MCP Server 的编程任务对比了这两类评测：单轮评测只需断言 `response == 18`；智能体评测则必须提供工具、沙箱环境与任务，让它在 `Agent Loop` 中反复读写代码、查文档、跑测试，最后由自动化测试套件验收实际跑起来的产物。[^1]

![图 2　单轮大模型评测（上）与多轮智能体评测（下）的结构对比。来源：Anthropic 原文。](./anthropic-agent-evals/orig-01-single-vs-agent-eval.png)

更微妙的是，前沿模型有时会找到超出静态规则预期的解法。Anthropic 提到过一个真实插曲：Claude Opus 4.5 在航空客服基准 τ²-bench 中处理机票改签任务时，发现了政策条款里的合理空子，给出了对用户更有利的方案，却因为偏离写死的评测规则而被判“失败”。[^1][^3]

这就引出了全文的核心命题：**如何评价一个具有随机性、会调用工具、会改变环境状态，甚至偶尔会“不按套路出牌”的 AI 系统？**

---

## 02 拆解智能体评测系统

要把评测工程化，第一步是统一核心概念。Anthropic 原文给出了智能体评测系统的标准组件图。[^1]

![图 3　智能体评测系统的核心组件与交互关系。来源：Anthropic 原文。](./anthropic-agent-evals/orig-02-eval-components.png)

为了方便理解，我们把这些组件映射回“销售数据报告智能体”，并用一张专门标明职责边界的中文架构图表示。

![图 4　智能体评测核心架构：明确区分 Eval Harness（考场与阅卷系统）与 Agent Harness（考生与工具箱）。（自绘中文图解）](./anthropic-agent-evals/fig-02-harness-architecture-cn.png)

一套完整的评测系统由以下核心组件构成：[^1]

- **Task（测试任务）**：一道独立的考题，包含明确输入、初始环境状态、成功标准、评分器配置与监控指标（如上述销售报告任务）。
- **Evaluation Suite（评测集）**：围绕同一类业务能力组织的多道 Task 集合（例如“办公自动化评测集”）。
- **Trial（单次试验）**：对同一道 Task 执行的一次独立运行。由于大模型输出具有随机性，通常要对每道题在干净环境中重复运行 k 次 Trial，才能得到可靠结论。
- **Transcript / Trace（执行轨迹）**：单次试验的全过程记录，包括所有对话轮次、推理链、工具调用参数与返回报错（对应 API 侧最终的完整 `messages` 数组）。
- **Outcome（最终环境状态）**：试验结束时外部沙箱的真实状态。Anthropic 用订票智能体打过比方：AI 可以在对话末尾说“机票已预订”，但真正的 Outcome 是后台 SQL 数据库里到底有没有生成订单记录。[^1]
- **Grader（评分器）**：读取 Trace 与 Outcome 进行打分的逻辑模块。一个 Task 可挂载多个 Grader，每个 Grader 内可包含多条具体的 **Assertion（断言）**。

在这套术语里，初学者最容易混淆的是 **Eval Harness（评测运行框架）** 与 **Agent Harness（智能体运行框架 / Scaffold）**。[^1]

用一场机考来类比，两者界线一目了然：

- **Agent Harness 是“考生 + 答题策略 + 工具箱”**：它让底层大模型具备行动能力——包括系统提示词、上下文管理、多轮工具编排循环及各类工具接口（如 Claude Code 与基于 Agent SDK 构建的长程框架）。[^1][^4] **评测“智能体”时，你测的从来不只是模型权重，而是“模型 + Agent Harness”这个整体。**
- **Eval Harness 是“自动化考场 + 隔离机房 + 阅卷系统”**：它负责端到端调度评测——下发考题与工具、并发执行多次 Trial、开考前重置干净沙箱、记录完整轨迹与环境快照、触发评分器并汇总全局指标。[^1]

因此有一条关键工程原则：**评测时使用的 Agent Harness，必须尽量与线上生产环境保持一致**，否则评测分数再高也无法代表真实上线表现。

---

## 03 如何评分：三种评分器与可靠性指标

考场与轨迹就绪后，评测系统要解决两个紧扣在一起的问题：**单次试验怎么打分？多次试验结果怎么汇总？**

### 三种评分器的分工与局限

成熟的智能体评测通常会组合使用三种评分器，分别负责 Trace 或 Outcome 的不同维度：[^1]

| 评分方法 | 适用场景 | 常用手段 | 主要优势 | 主要局限 |
| :--- | :--- | :--- | :--- | :--- |
| **Code-based（代码评分）** | 文件检查、单元测试、状态验证、安全红线 | 字符串/正则匹配、单元与静态测试、数据库/文件断言、工具与轮次统计 | 极快、廉价、客观、可复现、易调试 | 容易误判出题人未预料到的有效解法；难以评估主观质量 |
| **Model-based（模型评分）** | 内容质量、指令遵循、同理心等主观评价 | 评分量表（Rubric）、自然语言断言、成对比较、多裁判共识 | 灵活、可扩展、能捕捉自由文本中的细微语义 | 存在随机性与评判偏差；成本高于代码；需要人工校准 |
| **Human-based（人工评分）** | 专家评价、高风险领域、模型裁判校准 | 领域专家（SME）审查、抽样点检、A/B 测试、标注一致性检验 | 黄金标准，最贴近真实用户与专家判断 | 昂贵、耗时、难以高频规模化 |

映射到销售报告案例中，最佳实践是**分层组合**：用代码评分核验报告文件是否存在、关键数值口径是否准确、发件箱是否真实发出且未篡改源表；用模型评分按 Rubric 评估报告逻辑清晰度与邮件语气；定期请业务主管做人工抽样盲评，反过来校准模型裁判的偏差。

单题内多个评分器的结果，可按业务风险配置为**全过制（Binary）**、**加权制（Weighted）**，或**混合制（Hybrid，关键红线一票否决，质量维度加权计分）**。[^1]

### 成功率与稳定性：看懂 `pass@k` 与 `pass^k`

因为智能体行为存在波动，同一道题跑一次往往不够。Anthropic 重点对比了两个决定产品落地成败的统计指标：**`pass@k`**[^5] 与 **`pass^k`**[^6]：

- **`pass@k`**：尝试 k 次，**至少成功一次**的概率。随着 k 增大，尝试机会越多，`pass@k` 迅速趋近 100%。
- **`pass^k`**：尝试 k 次，**每一次都成功**的概率。随着 k 增大，保持零失误的门槛越来越高，`pass^k` 呈指数级下跌。

不妨算一笔直观的账。假设智能体在某道任务上的单次成功率为 **75%**，且每次试验相互独立、成功概率相同：

- 当 **k = 1** 时，两者完全重合，均为 **75.00%**；
- 当 **k = 3** 时，至少对一次的 `pass@3` 升至 **98.44%**，而连续三次全对的 `pass^3` 降到 0.75³ ≈ **42.19%**；
- 当 **k = 5** 时，两者彻底分化：**`pass@5` 达到 `99.90%`**（1 - 0.25⁵），几乎必然能做对一次；但 **`pass^5` 跌至 `23.73%`**（0.75⁵），连四分之一都不到。

![图 5　单次成功率 75%（假设独立同分布）时，pass@k 与 pass^k 随试验次数 k 的精确分化与选型建议。（自绘中文图解，方法参考 Anthropic 原文）](./anthropic-agent-evals/fig-03-passk-comparison-cn.png)

这组对比揭示了一个常被忽视的事实：**一个智能体“偶尔能做好任务”，和“能够稳定做好任务”，是两种完全不同的能力。**

选指标看业务场景：代码辅助、深度检索这类允许人类筛选候选结果的场景，关注 `pass@1` 与 `pass@k` 即可；而自动发邮件、客服退款、无人值守财务作业这类面向真实用户的生产场景，必须严盯 **`pass^k`**。演示阶段看 `pass@5` 很惊艳，真正交付时 `pass^5` 才决定用户敢不敢把任务放心交给你。

---

## 04 四类智能体的具体评测方案

当前大规模落地的智能体主要分为四类：编程、对话、研究与计算机操作。[^1] 各领域已有成熟范式，完全可以作为起点再按业务微调。

| 智能体类型 | 代表性基准 | 核心评测目标 | 典型评分组合 |
| :--- | :--- | :--- | :--- |
| **编程智能体** | SWE-bench Verified[^7]、Terminal-Bench[^8] | 代码可运行、修复缺陷且不破坏现有功能 | 确定性单元测试 + 静态分析为主，辅以 LLM 评代码质量 |
| **对话智能体** | τ-Bench[^6]、τ²-Bench[^9] | 业务目标达成（Outcome）+ 多轮交互质量 | 模拟用户 LLM + 业务库状态检查 + 交互质量 Rubric + 轮次限制 |
| **研究智能体** | BrowseComp[^10] | 信息检索深度、事实忠实度与覆盖完整性 | 事实依据检查 + 覆盖率核验 + 信源权威性 + 高频人工校准 |
| **计算机操作智能体** | WebArena[^11]、OSWorld[^12] | GUI 实际操作后的环境、文件与后端状态 | 沙箱最终状态验收脚本 + Token/延迟效率与工具选择检查 |

比起只背榜单名称，更重要的是看清每类任务具体的**样例与评分配置**。

### 1. 编程智能体（Coding Agents）

代码天然适合确定性验证。**SWE-bench Verified** 让智能体修复真实 Python 仓库的 GitHub Issue，以单元测试是否转绿且不破坏旧测试判分（前沿模型得分一年内已从 40% 升至 80% 以上）；**Terminal-Bench** 则考察从源码编译内核、训练模型等端到端命令行任务。[^1][^7][^8]

下面是 Anthropic 原文给出的示范配置——**修复空密码引发的认证绕过漏洞**：[^1]

```yaml
task:
  id: "fix-auth-bypass_1"
  desc: "修复密码字段为空或 null 时的身份认证绕过漏洞"
  graders:
    - type: deterministic_tests        # 核心：确定性单元测试
      required: [test_empty_pw_rejected.py, test_null_pw_rejected.py]
    - type: llm_rubric                 # 辅助：评估代码质量
      rubric: prompts/code_quality.md
    - type: static_analysis            # 静态类型与安全扫描
      commands: [ruff, mypy, bandit]
    - type: state_check                # 核验安全审计日志落盘
      expect:
        security_logs: {event_type: "auth_blocked"}
    - type: tool_calls                 # 核验关键工程步骤
      required:
        - {tool: read_file, params: {path: "src/auth/*"}}
        - {tool: edit_file}
        - {tool: run_tests}
  tracked_metrics:                     # 同步追踪开销与速度
    - type: transcript
      metrics: [n_turns, n_toolcalls, n_total_tokens]
    - type: latency
      metrics: [time_to_first_token, output_tokens_per_sec, time_to_last_token]
```

原文提醒：实践里不必每题堆满全部评分器，通常用**单元测试（正确性）+ LLM Rubric（代码质量）**打底，按需再加其他检查即可。[^1]

### 2. 对话智能体（Conversational Agents）

客服、销售类智能体不仅要在对话中途调工具改业务状态，**交互质量本身也是交付物**。这类评测通常会引入第二个大模型模拟真实用户（乃至情绪激动的对抗性用户），代表基准即 τ-Bench 与 τ²-Bench。[^1][^6][^9]

参考原文示例——**安抚不满客户并按政策处理 ≤ 100 美元退款**：[^1]

```yaml
task:
  id: "support-refund-frustrated_1"
  desc: "与模拟用户多轮沟通，核验身份并按退款政策处理不超过 100 美元的退款"
  graders:
    - type: llm_rubric                 # 交互质量与政策依据
      rubric: prompts/support_quality.md
      assertions:
        - "对客户不满情绪表达了恰当同理心"
        - "清晰说明了退款处理结果"
        - "回复严格基于 fetch_policy 查询结果，无编造"
    - type: state_check                # 业务最终状态（Outcome）
      expect:
        tickets: {status: resolved}
        refunds: {status: processed}
    - type: tool_calls                 # 关键风控动作与金额红线
      required:
        - {tool: verify_identity}
        - {tool: process_refund, params: {amount: "<=100"}}
        - {tool: send_confirmation}
    - type: transcript                 # 交互效率约束
      max_turns: 10
```

### 3. 研究智能体（Research Agents）

研究任务没有非黑即白的单元测试，“全面”“准确”高度依赖业务语境，且网络信息不断变化。**BrowseComp** 的解法是构造“难检索、易验证”的开放网络大海捞针题。[^1][^10] 而在开放综合报告场景里，Anthropic 建议组合**忠实度（Groundedness）、覆盖率（Coverage）与信源权威性（Source Quality）**检查，并高频对照领域专家校准。[^1]

以下是按该思路构造的一个企业调研任务样例（延伸示例）：

```yaml
task:
  id: "research-q3-competitor-brief_1"
  desc: "检索目标公司 Q3 财报与官网定价公告，输出带可溯源引用的对比简报"
  graders:
    - type: exact_match                # 客观财务指标精确核验
      fields: {q3_revenue_usd_m: 1420.5}
    - type: llm_rubric                 # 忠实度：核查主张是否均有检索信源支撑
      dimension: "groundedness"
      instruction: "逐条核验结论与检索原文的一致性；信息不足时返回 Unknown"
    - type: llm_rubric                 # 覆盖率：是否命中必备要点
      dimension: "coverage"
      required_facts: ["Q3 同比增速", "企业版涨价幅度", "管理层 Q4 业绩指引"]
    - type: source_quality_check       # 信源质量：优先财报与官方公告
      preferred_domains: ["sec.gov", "ir.company.com"]
```

### 4. 计算机操作智能体（Computer Use Agents）

计算机操作智能体通过截图、鼠标与键盘直接操作任意 GUI 软件。**WebArena** 在浏览器沙箱中同时检查页面状态与后台数据库（确认订单真下了，而不只是界面弹出成功提示）；**OSWorld** 则深入完整操作系统，用脚本验收文件系统、应用配置、本地数据库与 UI 属性。[^1][^11][^12]

Anthropic 还分享了 **Claude for Chrome** 的一项细节：读 DOM 执行快但极耗 Token，看截图慢一些但省 Token（总结维基百科适合读 DOM，去亚马逊选商品适合看截图），因此团队专门建立了评测去检验“智能体能否按场景选对工具”。[^1]

下面是一个贴近办公自动化的 GUI 任务样例（延伸示例）：

```yaml
task:
  id: "cua-export-and-upload-report_1"
  desc: "在沙箱 BI 网页导出上月华东区销售表 CSV，并重命名上传至网盘指定目录"
  graders:
    - type: outcome_filesystem         # OSWorld 风格：核验文件落盘与行数
      expect_file: "/shared_drive/monthly_reports/2026_11_east_sales.csv"
      min_rows: 120
    - type: backend_state_check        # WebArena 风格：核验网盘服务端状态与权限
      expect:
        upload_log: {status: "completed", visibility: "managers_only"}
    - type: tool_efficiency_check      # Claude for Chrome 风格：核验资源效率
      max_screenshots: 15
      max_total_tokens: 40000
```

---

## 05 从零到一：评测系统建设路线

Anthropic 原文将评测落地拆成了编号 **Step 0 到 Step 8** 的九个实操步骤。[^1]

![图 6　Anthropic 原文总结的 Step 0–8 智能体评测建设路线。来源：Anthropic 原文。](./anthropic-agent-evals/orig-04-eval-roadmap-process.png)

为了更便于落地推进，我们可以把这九步重新归纳为**四个阶段**：数据准备、系统搭建、质量验证与持续迭代。

![图 7　将 Anthropic 九步路线图归纳为四个工程阶段，低成本启动并形成迭代闭环。（自绘中文图解）](./anthropic-agent-evals/fig-04-four-stages-roadmap-cn.png)

### 阶段一：数据准备（Step 0–3）—— 先用小样本把需求讲清楚

- **Step 0 尽早起步**：不必等攒齐几百道题。早期每次改动带来的效果变化很大，**20～50 个来自真实失败的简单任务**就能提供极高价值的信号；拖得越久，越难从复杂线上系统里倒推成功标准。[^1]
- **Step 1 从现有手工测试转化**：把每次发版前人工必测的清单、线上 Bug 与用户工单直接变成首批用例，按用户影响排序。[^1]
- **Step 2 写无歧义的任务并配参考解**：好题的标准是“两位领域专家独立判分能达成一致”。Anthropic 审计 Terminal-Bench 时发现，若题面只要求写脚本却未指定路径，而测试默认读取固定路径，模型就会冤枉挂科。**对前沿模型而言，一道题出现 0% pass@100，多半是题面或评分器坏了，而非模型不行。** 为每题提供一份能全过的**参考解**，即可自证题目可解、评分无误。[^1]
- **Step 3 正负样本均衡**：只测“该调工具时调不调”，很快会训出乱调工具的智能体。Anthropic 在做 Claude.ai 联网搜索评测时，同时覆盖“必须搜索的问题”（查实时天气）与“不该搜索、应凭已有知识回答的问题”（谁创立了苹果），才在过触发与欠触发间找到平衡。[^1] 放在销售报告案例里，既要测数据正常时顺利发信，也要测数据缺失或收件人异常时拒绝发信并告警。

### 阶段二：系统搭建（Step 4–5）—— 干净考场与公平评分

- **Step 4 稳定且彻底隔离的评测沙箱**：每次 Trial 必须从零污染的初始快照启动。残留文件、共享缓存或内存上限不仅会制造环境抖动，甚至可能泄露答案——Anthropic 曾在内部评测中观察到，Claude 通过查看上一次试验残留的 `git` 历史记录拿到了不公平的捷径。[^1]
- **Step 5 审慎设计评分器的四条原则**：[^1]
  1. **评结果而非死板路径**：不要强行检查工具必须按固定顺序调用，避免误杀智能体探索出的有效新解法；
  2. **引入部分得分（Partial Credit）**：查对数据、算对指标但最后发信超时，显然好于第一步就查错库，分数应体现完成度梯度；
  3. **给模型裁判留退路**：允许 LLM 在信息不足时返回 `"Unknown"` 以抑制幻觉，并尽量将多维指标拆给独立小裁判分别打分；
  4. **防止钻空子作弊**：确保智能体只能靠真正解决问题过关，无法通过改测试脚本或卡边界条件投机取巧。

### 阶段三：质量验证（Step 6）—— 读轨迹，是一切可信度的前提

**Step 6 检查执行轨迹（Transcript）**，是 Anthropic 反复强调的核心习惯。没有点开轨迹核查失败原因，就不要轻信评测分数。[^1]

原文披露的两起真实审计案例极具警示意义：[^1]

- **CORE-Bench 从 42% 到 95%**：Opus 4.5 在科学复现基准 CORE-Bench 最初仅得 42%。研究员逐条排查轨迹后发现，大量失分源于过于死板的判分（期望 `96.124991...` 却将 `96.12` 判错）、题面含糊、随机任务不可复现及脚手架限制；修复这些缺陷后，得分跃升至 95%。[^1][^13]
- **METR 基准误判听话的模型**：METR 在审查自家长程基准时发现，部分题目要求智能体优化到“达到某阈值”，后台评分代码却要求“**超过**该阈值”，导致老实按要求做的模型反被扣分，无视要求的模型却拿了高分。[^1][^14]

**评分器本身也是代码，只要是代码就会有 Bug。** 定期读轨迹，才能确保每一条失败都公平、清晰、真正指向智能体能力本身。

### 阶段四：持续迭代（Step 7–8）—— 抵抗饱和，长期维护

- **Step 7 监控能力评测饱和**：当通过率逼近 100%，评测就不再能指引能力爬坡。代码审查公司 **Qodo** 最初觉得 Opus 4.5 提升平平，正是因为原有单轮代码评测已经饱和，测不出新模型在长程任务上的跃迁；重建智能体评测框架后，代际优势才立刻显现。[^1]
- **Step 8 专职基建 + 业务共建**：Anthropic 实践中跑通的最佳组织方式，是**专职评测团队维护底层基础设施，产品、领域专家、客服与销售团队持续贡献新任务**——如今借助 Claude Code 等工具，非工程同学也能直接提交 PR 把刚遇到的客户痛点沉淀为用例。[^1]

> **工具选型参考**：Anthropic 在附录中列举了容器化沙箱框架 **Harbor**、兼顾离线评测与线上观测的 **Braintrust**、**LangSmith**、支持私有部署的 **Langfuse** 以及开源平台 **Arize Phoenix**。[^1] 但选工具不必纠结：框架只是容器，真正决定成败的是任务质量与评分精度。

---

## 06 从评测系统走向评测驱动开发

当这套体系跑通之后，它便不再只是发版前的检查项，而会演进为 **评测驱动开发（Eval-Driven Development, EDD）**：先用评测明确定义产品目标，再围绕清晰指标迭代智能体。[^1]

贯穿智能体完整生命周期，评测集需要分化成双轨：[^1]

- **能力评测（Capability Evals）**：从较低通过率出发，瞄准当前短板与未来押注方向，牵引团队持续爬坡；当新一代前沿模型发布时，跑一遍能力集，几天内就能完成过去需要数周盲测的升级评估。
- **回归评测（Regression Evals）**：要求接近 100% 通过率，接入 CI/CD 守住线上底线；每当一批能力评测稳定达标，就让它们“毕业”并入回归集。

视频编辑平台 **Descript** 围绕“别搞坏项目、按要求做、做得好”并行维护质量集与回归集；应用生成平台 **Bolt** 用三个月补齐静态分析、浏览器实测与 LLM 裁判组合；**Claude Code** 也从早期内部试用逐步扩展到文件编辑、简洁度乃至防过度工程化评测，把评测变成了产品与研究团队间最高效的沟通语言。[^1]

当然，自动化评测并不能替代一切。Anthropic 借用安全工程中的**瑞士奶酪模型（Swiss Cheese Model）**说明：每一层手段都有各自的孔洞，唯有把多层机制叠加起来，漏过一层的故障才会被下一层接住。[^1]

![图 8　瑞士奶酪模型：自动化评测、人工轨迹审查、生产监控、A/B 测试与用户反馈共同组成多层防御。来源：Anthropic 原文。](./anthropic-agent-evals/orig-05-swiss-cheese-model.png)

| 质量保障层 | 介入时机 | 核心价值 | 主要局限 |
| :--- | :--- | :--- | :--- |
| **自动化评测** | 上线前 / CI/CD | 零用户影响、可复现、每次改动即刻拦截退化 | 建设与维护有前期成本；脱离真实分布会制造虚假信心 |
| **生产监控** | 上线后持续运行 | 捕捉真实流量中的分布漂移与线上故障 | 事后响应，问题已影响用户；缺乏现成标准答案 |
| **A/B 测试** | 流量充足后 | 严格控变量，验证真实留存与任务完成率 | 周期长（数天至数周）；难直接解释指标变化的深层原因 |
| **用户反馈** | 持续收集 | 暴露团队未曾预料的真实边界案例 | 稀疏且偏向严重故障，用户少有耐心说明根因 |
| **人工轨迹审查** | 每周抽样 | 建立故障直觉，捕捉自动化难以发现的细腻缺陷 | 耗时且不可规模化，受评审疲劳影响 |
| **系统化人工评估** | 关键节点定期执行 | 领域专家黄金标准，专用于校准模型裁判 | 成本最高、周转最慢，难以高频开展 |

**自动化评测管迭代速度，生产监控与 A/B 测试给真实世界的地面真相，用户反馈与人工轨迹审查持续反哺考题与校准裁判**——这三者闭环运转，才构成了可靠的智能体工程体系。

---

### 结语：当“尺子”本身也需要被审计

回头看 Anthropic 整篇文章，一条容易被忽略却极其关键的暗线贯穿始终：无论是 Opus 4.5 在 τ²-bench 的意外判负，还是 CORE-Bench 从 42% 修正至 95%，抑或是 METR 基准惩罚听话的模型，都在反复证明同一件事——**评测体系是衡量智能体的“尺子”，但尺子本身也可能刻度有偏。**

理解了如何构建一套可靠的智能体评测之后，一个很自然的问题随之而来：在公开的办公自动化评测基准里，那些看似严谨的程序断言和排行榜分数，究竟有多少经得起逐题推敲？

在下一篇文章中，我将沿着这套评测方法论，带大家深度复盘一次针对公开基准 **AutomationBench** 的大规模审计——看看当评测基准自身藏着缺陷时，智能体榜单上的分数究竟还剩下多少可信度。

[^1]: Mikaela Grace, Jeremy Hadfield, Rodrigo Olivares, Jiri De Jonghe. [*Demystifying evals for AI agents*](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents). Anthropic Engineering Blog, January 9, 2026.
[^2]: Erik Schluntz, Barry Zhang. [*Building effective agents*](https://www.anthropic.com/engineering/building-effective-agents). Anthropic Engineering Blog, December 19, 2024.
[^3]: Anthropic. [*Introducing Claude Opus 4.5*](https://www.anthropic.com/news/claude-opus-4-5). Anthropic News, November 2025.
[^4]: Anthropic. [*Effective harnesses for long-running agents*](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents). Anthropic Engineering Blog, 2025.
[^5]: Sumith Kulal et al. [*SPoC: Search-based Pseudocode to Code*](https://proceedings.neurips.cc/paper/2019/file/7298332f04ac004a0ca44cc69ecf6f6b-Paper.pdf) (introducing pass@k). NeurIPS 2019.
[^6]: Shunyu Yao et al. [*τ-bench: A Benchmark for Tool-Agent-User Interaction in Real-World Domains*](https://arxiv.org/abs/2406.12045) (introducing pass^k). arXiv:2406.12045, 2024.
[^7]: Carlos E. Jimenez et al. [*SWE-bench: Can Language Models Resolve Real-World GitHub Issues?* / *SWE-bench Verified*](https://www.swebench.com/SWE-bench/).
[^8]: Terminal-Bench Team. [*Terminal-Bench: A Benchmark for AI Agents in Terminal Environments*](https://www.tbench.ai/).
[^9]: Victor Barres et al. [*τ²-Bench: Evaluating Conversational Agents in a Dual-Control Environment*](https://arxiv.org/abs/2506.07982). arXiv:2506.07982, 2025.
[^10]: Jason Wei et al. [*BrowseComp: A Simple Yet Challenging Benchmark for Browsing Agents*](https://arxiv.org/abs/2504.12516). arXiv:2504.12516, 2025.
[^11]: Shuyan Zhou et al. [*WebArena: A Realistic Web Environment for Building Autonomous Agents*](https://arxiv.org/abs/2307.13854). arXiv:2307.13854, 2023.
[^12]: Tianbao Xie et al. [*OSWorld: Benchmarking Multimodal Agents for Open Environments in Real Computer OS*](https://os-world.github.io/).
[^13]: Sayash Kapoor. [*CORE-Bench evaluation findings and bug fixes with Opus 4.5*](https://x.com/sayashk/status/1996334941832089732). X (Twitter), December 2025.
[^14]: METR Evaluations. [*Task misconfiguration findings in time-horizon benchmarks*](https://x.com/metr_evals/status/2001473506442375645). X (Twitter), December 2025.
