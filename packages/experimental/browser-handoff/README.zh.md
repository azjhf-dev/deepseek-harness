---
description: "实验性的共享标签页控制（智能体、人类接管、交还）与元素标注数据包，用于 dsh 内置浏览器。"
kind: "package-library"
---

# @deepseek-ai/dsh-experimental-browser-handoff

[English](README.md) | 中文

> 分支状态：此包只存在于 `azjhf-dev/deepseek-harness`，不在上游 `deepseek-ai/deepseek-harness` 中。
> 它是分支新增内容，没有提交给上游的计划。

## Which branch is which

两个集成分支携带同一个包，逐字节相同，只有基础提交不同。

| 分支 | 基础 | 适用场景 |
|---|---|---|
| `build/builtin-browser` | 上游 `master` 的 `841f76d`（0.2.3-alpha.3 版本） | 只想要上游 dsh 加浏览器交接，不要其他内容。 |
| `build/builtin-browser-on-best-of-both` | `build/best-of-both`（本身基于上游 `841f76d`） | 还想要规则即测试、本体 skill、3k 工具预算和精简版 AGENTS.md。 |

两个分支上该包都位于 `packages/experimental/browser-handoff/`。上游固定点：两者都是 `841f76d3c5`。未重新运行下面的测试前，不要变基到更新的上游。

## What it does

dsh 已经有两半互不相通的浏览器能力：给人用的右侧栏浏览器标签页（`ui-sidebar-browser`），以及给智能体用的 browser-use 提供方（Playwright MCP、Chrome DevTools MCP、Stagehand）。这个包是连接两者的胶水，Kimi Code Desktop 和 Antigravity 都有类似能力。

1. **控制状态**（`ControlRegistry`）。每个标签页只有一个驱动者：`agent` 或 `human`。接管会在本轮剩余时间内让智能体停手；交还会排入一条备注；智能体只有在下一轮开始后才能再次操作。除非设置 `allowSubagents`，否则拒绝子智能体（对标 Kimi，默认关闭）。登录和支付主机（Google、Microsoft、Apple、Okta、Auth0、Stripe、PayPal、Adyen、Braintree、Google Pay）一律拒绝智能体导航（对标 Antigravity），非 HTTP(S) 协议和不在可选允许列表中的地址也一样。
2. **工具守卫**（`guardBrowserTool`）。判断一次 `mcp__playwright-mcp__*` 调用能否执行。人类驾驶时，它拒绝所有浏览器工具（包括只读工具），因为人类可能正在输入机密。
3. **标注数据包**（`buildPacket`、`AnnotationTray`、`renderPackets`）。包含选择器、标签、类名、文本、清理后的 HTML、少量计算样式、矩形、页面 URL 和标题、评论以及可选的截图句柄。有严格的大小限制，每轮最多 8 个。密码、隐藏、邮箱、电话、数字和银行卡自动填充输入框的文本和 HTML 会被隐去。形似机密的属性（`value`、`on*`、`data-token*` 等）和查询参数会被丢弃或脱敏。渲染出的文本块会告诉模型页面数据不可信，并转义尖括号，使页面无法提前闭合该块。
4. **页面标注器**（`src/annotator-page.js`，由 `HandoffBridge` 注入）。悬停高亮、点击选择元素、拖拽选择区域（必须截图）、评论框、“添加到输入框”、Esc 取消，以及状态标签（“智能体正在控制此标签页” / “你正在控制此标签页”）。使用封闭的 shadow root，不联网，`window.__dshAnnotator` 被冻结。
5. **桥接**（`HandoffBridge`）。适用于任何形状类似 Playwright `Page` 的对象：暴露绑定、在每次导航时注入标注器、截取截图区域并构建数据包。
6. **Host 插件**（`@deepseek-ai/dsh-experimental-browser-handoff/host`，`src/host.ts`）。围绕 `HostGuard`（`src/host-logic.ts`）的 Cordis 接线：在 `tools/pre-execute` 上拒绝守卫不放行的 `mcp__playwright-mcp__*` 调用；在 `agent/pre-step` 上，若存在用户消息则开始新一轮，并把排队的交还备注作为 `browser-handoff` 通知追加。每个 Session 一个 `ControlRegistry`，一个标签页（`agent-browser`）。`HostGuard` 有单元测试（5 个）；Cordis 接线未编译也未运行。

与 Kimi Code Desktop 和 Antigravity 的逐项对比，包括尚未构建的部分：[docs/SPEC.md](docs/SPEC.md)。

## Design decisions (made without asking Ash, per his standing rule)

**react-grab：跳过。** aidenybai/react-grab（MIT，7.7k 星）超过“1k 星可作基础”的门槛，但它是一个 React 开发依赖，为开发者自己的应用复制元素和 React 组件上下文。它无法标注智能体或用户访问的任意页面，没有评论、区域、截图数据包，也没有交接。以它为基础就得围绕它重做一切。只借鉴了思路（元素上下文的形状），没有使用代码。agentation（5.6k 星）被避开：PolyForm Shield 不是开源许可证。若 Ash 不同意，可以推翻。

**标签页共享：独立的智能体浏览器，而不是 CDP 代理。** 备选方案是 (a) 通过本地回环 CDP 端点或代理，把侧栏 guest 暴露给智能体的 Playwright MCP，或 (b) 让智能体保留自己的浏览器，侧栏留给人类。
- (a) Electron 的 `remote-debugging-port` 会把所有 WebContents（包括应用窗口）暴露给本机任何进程。过滤代理必须足够完整地模拟浏览器级 CDP（Target.* 域）才能让 Playwright 附加，而在 Electron 和 Playwright 升级时保持其不被破坏是长期成本。既有安全面，又有维护成本。
- (b) 使用上游已有的能力（Playwright MCP 启动或附加到自己的 Chrome）。`HandoffBridge` 和 `guardBrowserTool` 无需修改即可用于该 Playwright 页面；真实 Chrome 测试走的就是这条路径。接管和交还会限制智能体的工具调用，页面内的状态标签和标注器会注入那个浏览器。侧栏标签页仍是人类的浏览器，通过 `DebuggerPage` 使用同一个标注器。
- 选择：(b)。代价：智能体和侧栏 guest 并不是字面意义上的同一个标签页，人类需要使用智能体的（有界面的）浏览器窗口来接管，而不是侧栏标签页。以后若需要真正共享的侧栏标签页，可以在可选开关后面加上 (a)，无需改动核心。

## Use it

```ts
import { AnnotationTray, ControlRegistry, HandoffBridge, guardBrowserTool, renderPackets } from '@deepseek-ai/dsh-experimental-browser-handoff'

const control = new ControlRegistry()
const tray = new AnnotationTray()
const bridge = new HandoffBridge(page, { control, tray, tabId, newId, saveScreenshot })
await bridge.attach()          // page: a Playwright Page on the shared CDP browser
control.beginTurn()            // call at the start of every agent turn
control.takeOver(tabId)        // Take over button
await bridge.setAnnotating(true)  // Annotate button
// before each agent browser tool call:
const verdict = guardBrowserTool(control, tabId, toolName, args)
// when the user sends the next message:
const text = renderPackets(tray.drain(), control.consumeNote())
```

要让人类标签页和智能体共用一个浏览器，请以 `attach` 模式（`--cdp-endpoint`）运行 Playwright MCP 提供方（上游已支持，并且只为一个 Session 保留），并让桥接使用的 Playwright 指向同一个端点。

## Tests

```sh
pnpm vitest run packages/experimental/browser-handoff/tests/control.spec.ts packages/experimental/browser-handoff/tests/annotation.spec.ts packages/experimental/browser-handoff/tests/host-logic.spec.ts
DSH_BROWSER_EXECUTABLE=/usr/bin/google-chrome pnpm vitest run packages/experimental/browser-handoff/tests/bridge.e2e.ts packages/experimental/browser-handoff/tests/electron-adapter.e2e.ts
```

最近一次运行（Chrome 157、Playwright core 1.61.1、Vitest 4.1.11、临时安装环境中的 Node 22）：24 个通过。`tests/electron-adapter.e2e.ts` 通过一个包装成 `webContents.debugger` 形状的 Playwright CDPSession，在真实 Chrome 上运行 Electron CDP 适配器（`DebuggerPage`），并检查没有每次附加随机数的绑定调用会被忽略。端到端测试驱动真实 Chrome 完成悬停、点击、输入和“添加”按钮，覆盖元素、区域和密码输入框，并检查数据包、被隐去的机密和控制状态的拒绝行为。

## Dependencies

仅 `playwright-core@1.61.1` 作为开发依赖。它已在上游锁文件中（完整性哈希相同），没有安装脚本和依赖，带有 SLSA 来源证明，由微软 Playwright 维护者发布。Host 插件对 `@deepseek-ai/cordis`、`dsh-agent`、`dsh-llm`、`dsh-tools` 和 `schemastery` 增加了对等依赖，它们都已在单体仓库中（工作区链接，因此需要刷新锁文件）。

## Known limits

- **桌面接线是盲写的。** 主进程模块（`apps/desktop/src/browser-handoff-main.ts`）、IPC 通道、preload 桥、`ui-sidebar-browser` 的 frame/controller/工具栏/输入框接收端，以及每种语言四个语言键都已作为源码存在，但从未编译或运行：仓库需要 Node 24、pnpm 11 和完整安装，而这里没有可启动的桌面应用。只有核心包和 CDP 适配器（针对真实 Chrome）经过测试。首次真实构建时预期会有类型或 lint 错误。新的语言键在 ja/es/fr/de/ru/pt 和 zh 中为机器翻译，需要母语者检查。
- **工具栏到 Host 的路由已写好，但从未构建。** `src/remote.ts` 是一个 Typert Remote 服务（`ctx.remote.browserHandoff`，方法为 `setDriver` 和 `getState`），作用于守卫所读取的同一个注册表。`ui-sidebar-browser` 挂载其生成的 `/remote` 客户端，并在“接管 / 交还”时调用它。未验证之处：Typert 生成器必须能找到该服务（可能需要从包入口导出，且 `lib/typert.*` 文件在构建时生成）；`ctx.remote.$mount` 的调用方式仿照 `api-remotes`；两个插件都没有加入任何 bundle 的 `cordis.patch.yml`（要启用，请把 `@deepseek-ai/dsh-experimental-browser-handoff/host` 和 `.../remote-service` 加入某个 Host bundle）。交还目前不带备注（工具栏没有文本框）。在 Web 载体上，“标注”按钮会显示但不起作用。`allowSubagents` 可以配置，但所有调用方都被当作主智能体。
- **依赖修改需要刷新锁文件。** `apps/desktop` 和 `ui-sidebar-browser` 新增了工作区依赖（本包和 `ui-conversation`）。`pnpm-lock.yaml` 未改动。
- **未使用 Creator 模式构建。** Creator 模式需要 DeepSeek API key 和运行中的应用。本包按仓库约定和 `dsh-doc` skill 的插件指引手写而成。
- **未在完整单体仓库中运行。** 仓库需要 Node 24、pnpm 11 和完整安装。测试在 Node 22 的小型临时安装中运行，`tsc --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes` 对 `src/` 通过。由于没有重新生成锁文件，`pnpm-lock.yaml` 未改动；运行 `pnpm run hygiene` 前请先执行 `pnpm install`。
- `README.zh.md` 是手写翻译，`README.i18n.yaml` 保存其配对哈希；建议母语者审阅中文。
- 智能体光标动画、录制、按子智能体并行的标签页、设备工具栏、历史记录和下载界面均未构建。
