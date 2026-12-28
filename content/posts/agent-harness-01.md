---
title: "Agent Harness学习：01-从MiniAgent开始"
date: "2026-08-22"
slug: agent-harness-01
tags: [Agent]
summary: "以极简可运行的 MiniAgent 为切入点，逐层拆解 ACP 协议层、Agent Loop 核心循环（历史瘦身 → 调 LLM → 执行工具）、Tools / Skill / MCP 工具层以及模型适配层的工程骨架。"
links:
  - label: 知乎
    url: https://zhuanlan.zhihu.com/p/2074575129707804200
---

## 引言

已经2026年8月了，距离ReAct这篇引领Agent潮流的论文发布已经过去接近4年。期间模型的能力越来越强，形态也从网页问答助手演变成了各种各样丰富的Agent助手；任务难度上，则从一次对话、简单任务，变成了长上下文的长程任务，越来越追求"可交付"的结果。

但说实话，我观察下来，大多数人（包括之前的我）对"Agent到底是什么"其实没什么概念，只停留在"会用"的阶段：用Claude Code、Codex辅助编程，觉得好用，但里面发生了什么，说不上来。所以我想写一个系列，从MiniMax开源的Mini-Agent项目开始，一步步搞清楚：一个Agent框架的核心原理到底是什么。

选它的理由很简单。虽然这个项目发布于一年前，已经半年没维护了（随着OpenClaw、PI Agent等的爆火，连MiniMax官方都宣布要在PI Agent的基础上二次开发Minimax-Code😂），但核心原理是通用的：Agent Loop、分层架构，这些东西今天看依然成立。而且整个项目只有5600行左右，新手读起来不会有心理压力。

- 项目地址：[https://github.com/MiniMax-AI/Mini-Agent](https://github.com/MiniMax-AI/Mini-Agent)
- 官方博客：[https://platform.minimaxi.com/docs/solutions/mini-agent](https://platform.minimaxi.com/docs/solutions/mini-agent)

---

## 一句话总结

> Agent 的核心其实很简单，就是一个不断“感知→思考→行动→反馈”的循环；真正复杂的，是如何围绕这个循环，把工具、记忆、上下文和任务执行等能力工程化，最终形成一个健壮的 Harness。

## 整体架构

在钻进细节之前，先把全貌放出来。Mini-Agent约5600行代码、12个模块，听起来不少，但拆开看其实只有四样东西：**一个循环、一份契约、一层工具、一组适配器**。

![Agent 系统架构图：协议层（ACP）、核心骨架（Agent Loop）、工具层（tools/）与适配层](./agent-harness-01/01-architecture.png)

这个结构的关键在于**依赖单向、职责清晰**：改工具不需要动循环，换模型不需要动工具。Agent Loop只跟"契约"对话——它不知道LLM是OpenAI还是Anthropic，也不在乎工具是本地的还是MCP接进来的。这正是"关注点分离"的教科书示范。

下面我们从上往下，逐层拆解。

---

## 核心骨架：Agent Loop

Agent的心脏是 `agent.py` 里的一个 `async def run()`。剥掉所有细节，它就是一个while循环：

```python
step = 0
while step < max_steps:               # ① 步数上限内循环
    if 被取消: return "Task cancelled"
    await 总结历史(防上下文爆掉)      # ② 记忆瘦身
    response = await llm.generate(    # ③ 把整个历史发给大脑
        messages=self.messages, tools=工具列表)
    assistant消息 = 组装(response)
    塞进历史                           # ④ 记录大脑的话
    if 没有工具调用:
        return response.content       # ⑤ 完事了，返回最终回答
    for 每个工具调用:                  # ⑥ 逐个执行工具
        result = await 工具.execute(参数)
        塞进历史                       # ⑦ 记录工具结果
    step += 1                         # ⑧ 步数+1，回到①
return "超出最大步数"
```

这就是ReAct论文的落地形态：**感知→思考→行动→反馈（再思考）**，循环往复，直到LLM不再要求调用任何工具。

理解这个循环，有四个关键点：

**第一，async是必要的方法。** 整个循环是 `async def`，每一步都可能await——等LLM回复、等工具执行完。一个Agent的大部分时间都在"等"，同步阻塞模型根本撑不起这种场景。

**第二，"做完"的判断标准是没有工具调用，而不是LLM嘴上说做完了。** 如果LLM输出了回答但还要求调工具，就不算完。这个设计把"是否结束"的决定权从LLM的语言表达转移到了结构化信号上，可靠得多。

**第三，消息历史是LLM的记忆。** LLM是无状态的，为了让LLM拥有本次对话记忆，需要把每轮的历史都送进去。例如：LLM回答 → 塞进历史 → 工具结果 → 塞进历史 → 再发给LLM。每一步都基于上一步的完整上下文，形成一个消息闭环。

**第四，步数上限是兜底机制。** LLM可能陷入"调工具→失败→再调"的死循环，`max_steps` 保证它不会烧光你的API额度。

### 把一次指令跑完

光看循环结构还是有点抽象，把"你输入一句话，到Agent给出回答"的整个过程串一遍：

![一次指令在 Mini-Agent 中的完整执行流程：从用户请求到记忆瘦身、LLM 决策与工具调用闭环](./agent-harness-01/02-agent-loop-flow.png)

### 按下取消之后

取消这条路径容易被人忽略，但它值得单独说。Mini-Agent的取消是这样工作的：

1. 宿主（终端按Ctrl+C、或者ACP宿主发来cancel消息）调用 `agent.cancel()`，Agent 在 3 个检查点检测到后会安全停止：
2. 每步开始前 — 在调用 LLM 之前
3. 执行工具前 — LLM 返回了 `tool_calls` 但还没执行
4. 每个工具执行后 — 刚执行完一个工具，即将进入下一步

发生时的行为：

- 调用 `_cleanup_incomplete_messages()`（`agent.py:100`）：**从后往前找到最后一个 assistant 消息，把它及之后所有不完整的 tool 结果消息一起删掉，保证消息历史一致**（已完成步骤保留）
- 打印 `⚠️ Task cancelled by user.`
- `run()` 返回字符串 `"Task cancelled by user."`，agent 循环立即结束

设计意图是"安全停止"：不在工具执行中途打断，而是等当前工具跑完才停，避免消息错乱。注意：取消只在上述检查点生效，正在执行的工具本身不会被中断。

这个现在看起来已经out了，目前流行的是随时中断的做法，例如：opencode 的 cancel 是"中断式"：它用 `AbortSignal` 把取消信号直接传给正在进行的 LLM HTTP 请求（流式 fetch 中途 abort）。所以哪怕模型正在生成文字、或工具正在跑，按下 Esc 请求立刻被掐断，马上生效。

可以说，**市面上所有Agent框架——无论LangGraph还是Claude Code，核心都是这么一个循环**，区别只在于往里面塞了多少工程化手段（后面会讲到Mini-Agent缺了什么）。

## 数据契约：schema.py

定义好了Agent Loop，接下来要解决的就是模块之间怎么通信。schema的**55行代码，定义了整个项目的数据流动格式**：

```python
@dataclass
class Message:      role, content, tool_calls          # 对话消息
@dataclass
class ToolCall:     id, type, function(name, arguments)  # 一次工具调用
@dataclass
class ToolResult:   success, content, error            # 工具执行结果
@dataclass
class LLMResponse:  content, tool_calls                # LLM的回复
@dataclass
class TokenUsage:   input_tokens, output_tokens        # token账单
```

所有模块之间只用这几个类型通信。拿一次真实的工具调用串一遍，它们各自出现在哪一步就清楚了。比如你让Agent"读一下 config.yaml 第一行"：

1. 你这句话变成一个 `Message(role="user", content="读一下 config.yaml 第一行")` 进入历史
2. LLM看完历史，决定调工具，返回 `LLMResponse(content=None, tool_calls=[ToolCall(...)])`，这条作为 `Message(role="assistant", tool_calls=[...])` 塞回历史
3. Agent Loop拿到 `tool_calls`，调用 `read_file` 工具，工具返回 `ToolResult(success=True, content="...第一行内容...")`
4. 工具结果再包成 `Message(role="tool", content="...")` 塞回历史，连同 `TokenUsage` 一起，下一轮发给LLM

一轮下来，从用户指令到工具结果，全是这几个类型在传递。

改一个类型，所有模块自动适配；加一个新模块，只要遵守契约就能即插即用。这是Mini-Agent虽然小、却不显得乱的根本原因。

## 工具层：一份合同，七种实现

### 工具合同：Tool基类

工具层的第一份文件不是任何具体工具，而是一份"合同"—— `tools/base.py`，同样只有55行：

```python
class Tool(ABC):
    name: str           # 工具名（LLM看到的名字）
    description: str    # 描述（LLM据此决定用不用）
    parameters: dict    # OpenAI tool schema

    @abstractmethod
    async def execute(**kwargs) -> ToolResult: ...
```

任何工具只要继承Tool、实现execute，就能无缝接入Agent循环。注意 `description` 的注释，**工具的描述不是写给人看的，是写给LLM看的**，LLM靠它决定"这个活该不该用这个工具"。这个认知转变很重要：在Agent时代，接口文档的第一读者是模型。

### 文件工具：给LLM用的读写改

`file_tools.py`（285行）提供读、写、改三个工具，共享一个 `workspace/` 目录。三个设计细节值得说：

- **文件操作限死在workspace/目录**，不能越狱去读 `/etc/passwd`——给LLM放权的第一课就是划边界；
- **ReadTool做智能截断**：文件太长时只保留前N行+后M行，中间提示"已截断，想看中间请调offset"，把分页的主动权交给LLM；
- **EditTool本质上是"给LLM用的sed"**——LLM提供 `old_string`/`new_string`，工具做精确替换。今天Claude Code的Edit工具依然是这个思路。

### Bash工具：最复杂的工具

`bash_tool.py` 有617行，是全项目最复杂的工具——因为**执行shell命令这件事，天然伴随着失控的风险**。它的设计全是在防失控：

- **超时+强杀**：命令跑超60秒就杀，而且要递归杀掉子进程，防止shell拉起的大进程变成孤儿；
- **后台执行（亮点功能）**：`background=True` 时返回一个 `bash_id`，后续用专门的会话工具轮询输出，这样就可以同时干别的事，不阻塞主Agent；
- **exit_code容错**：命令失败不抛异常，而是把 `exit_code` 和 `stderr` 原样放进 `ToolResult`，**让LLM自己判断怎么善后**。

最后一点尤其有代表性：工具的职责是"如实汇报"，决策权始终留给LLM。

### 笔记工具：最粗暴的记忆系统

`note_tool.py`（213行）实现了Mini-Agent的"记忆系统"——**两个工具类，一个JSON文件，没了**。`RecordNoteTool` 往 `.agent_memory.json` 里追加一条 `{timestamp, category, content}`，`RecallNoteTool` 按 `category` 过滤后读出来。

没有数据库，没有向量检索，没有LRU，category是唯一的检索维度。它用最粗暴的方式实现了"持久化"这个需求——够教学，但应付不了真实场景，这也是它后来被Box-Agent用双文件+自动提取方案取代的原因。

## 外部能力：MCP透明接入

工具层最亮眼的设计是 `mcp_loader.py`（433行）。MCP（Model Context Protocol）被称为"AI界的USB-C"，让Agent能接入任意外部工具。Mini-Agent在2024年底、MCP还没火的时候就支持了它，相当有前瞻性。

加载流程是一条标准流水线：

```text
读 mcp.json → 启动server子进程（stdio）
→ initialize握手 → tools/list发现工具
→ 包装成本地Tool对象塞进工具表
→ LLM调用时转发 tools/call，结果原样返回
```

点睛之笔在于：**MCPTool继承了本地Tool基类**，只是execute内部把调用转发给了MCP server。于是Agent循环完全不需要感知"这个工具是本地的还是外部的"——这就是开闭原则的实践：对扩展开放（新工具随便接），对修改关闭（循环一行不动）。

## 领域知识：Skill系统

MCP解决"接外部工具"，`skill_loader.py`（340行）解决"注领域知识"。

**在本项目实现中，Skill不是可执行代码，而是一段给LLM看的Markdown指令**——比如"写Python脚本时先用mypy做类型检查"，LLM读到后自觉遵守。启动时系统扫描 `skills/` 目录下所有SKILL.md，但**只把name+description注入系统提示词**，全文留在磁盘上；LLM工作中发现需要某个技能，再调 `get_skill` 工具按需加载全文。

这是经典的token优化策略：**元数据常驻，正文按需**。今天各家Agent产品的Skills机制，基本还是这个配方，但是附带了一些可能的复用脚本、工作流编排等等，使得能力更广泛、更场景垂直化。

例如：PPT-Skill：先调用搜索工具，获取事实；生成大纲Outline，包括要哪些插图，页面规划，这里可能有一些可能生图服务导致的fallback，模型画SVG兜底；然后分配给子agent任务；同时等等。

## 模型适配层：LLM门面

Agent不能绑死在某一家模型上，`llm/` 目录用两个经典设计模式解决这件事：

**门面模式** —— LLMClient作为统一入口，根据模型名路由到具体client（Anthropic/OpenAI），上层调谁都一样：

```python
class LLMClient:
    def __init__(self, config):
        if "anthropic" in config.model:
            self.client = AnthropicClient(config)
        else:
            self.client = OpenAIClient(config)
```

**适配器模式** —— 每个具体client负责双向翻译：把内部Message转成厂商API格式发出去，把厂商响应转回统一的LLMResponse。

```text
LLMClient.generate()         # 门面，谁调都一样
  → OpenAIClient.generate()  # 适配器，转格式
      → OpenAI SDK           # 真实API调用
```

效果就是"换模型不换代码"——循环层永远只跟 `schema.py` 里的契约打交道。

## 协议层：ACP，Agent与宿主分离

最上层的 `acp/__init__.py`（197行）回答了一个产品化问题：**Agent的能力怎么交付给真正的用户界面？**

ACP（Agent Communication Protocol）把Agent循环从"print到终端"改成"通过网络推送给宿主程序"：宿主发来prompt，ACP层调原来的 `agent.run()`，再把结果推回去。可以类比UberEats的商家端与用户端——Agent是后厨，ACP是出餐口，CLI、Web、IDE都是点餐的客人。

这意味着**一个Agent可以同时服务多个前端**。这个"host loop"思想和今天OpenAI Agents SDK的设计是一致的，Mini-Agent在2024年就这么做了。

---

## 小结：经典在哪，差在哪

通读完全部12个模块，我的结论是：

**经典在哪——**

1. **极简主义示范**：5600行讲清楚Agent是什么，每个模块都是"刚好够用"的体量；
2. **分层架构教科书**：循环、契约、工具、适配、协议各层职责清晰，依赖单向；
3. **接口驱动的可扩展性**：Tool抽象、LLM门面、MCP透明集成，是最值得抄的三个设计；
4. **前瞻性**：MCP没火的时候就支持了，ACP与今天的host loop思想一致。

**差在哪——** 用今天的眼光看，它的缺失是系统性的：

| 能力维度 | Mini-Agent | 现代 Harness |
| :--- | :--- | :--- |
| 子 Agent 委派 | ❌ | ✅ 多 Agent 协作是核心能力 |
| 上下文管理 | 一次性总结 | 分层压缩、按步骤防止上下文爆炸 |
| 任务调度 | 同步轮询 | 事件驱动、事件总线 + 流式输出 |
| 人类在环 | ❌ | ✅ 审批门、暂停 / 继续 |
| 并行执行 | 工具串行 | 并行执行，避免工具间冲突 |
| 工具可观测性 | ❌ | ✅ Tracing、结构化日志 |

下一篇，我们进入Box-Agent——Mini-Agent的产品级进化版，看一个生产级Harness如何逐项解决上面这些问题：六层架构、四层上下文压缩流水线、子Agent委派、事件驱动循环。敬请期待。

---

## 参考资料

- Lilian Weng, *LLM Powered Autonomous Agents*：[https://lilianweng.github.io/posts/2023-06-23-agent/](https://lilianweng.github.io/posts/2023-06-23-agent/)
