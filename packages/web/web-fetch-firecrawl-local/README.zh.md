---
description: "ctx.web 的 Firecrawl Local 抓取后端：部署如何把 web_fetch 指向 firecrawl-local serve 进程。"
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-firecrawl-local

[English](README.md) | 中文

## 概述

`dsh-web-fetch-firecrawl-local` 让模型通过 [Firecrawl Local](https://docs.firecrawl.dev/quickstarts/firecrawl-local) 抓取页面。Firecrawl Local 是单个二进制文件，在其运行的主机上完成抓取、用本机 Chrome 渲染 JavaScript，并把页面清理为 markdown。当部署希望有一个能处理 JavaScript 密集页面、且不需要 Firecrawl 账户的自托管阅读器时选择它；它需要运行中的 `firecrawl-local serve`，且比匿名 HTTP 抓取器更重。用 `FIRECRAWL_CLOUD=off` 运行服务器可实现完全本地运行——该服务器端设置才是把 URL 留在本机的控制手段；此提供程序只能在事后检测并拒绝云端抓取的响应。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [已知限制与待定工作](#known-limitations-and-deferred-work)

-----

## 使用本包

在已经挂载 web 服务的组合中加载本包；它注册 `firecrawl-local` 抓取提供程序，当 web 接缝的 `fetchProvider` 选中它后，`web_fetch` 即使用它。

### 何时选择它

当 `web_fetch` 应读取需要 JavaScript 的页面、且不把 URL 发给托管阅读器时选择本包：`firecrawl-local serve` 在回环地址上应答 Firecrawl v2 API，此提供程序每次抓取发起一次 scrape 请求。返回的 markdown 作为 `text` 正文；`dsh-tool-web` 会在其不可信内容提示下呈现它。

### 最小配置

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-fetch-firecrawl-local'
- name: '@deepseek-ai/dsh-tool-web'
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseURL` | `http://127.0.0.1:3002` | Firecrawl Local 服务器基础 URL；追加 `/v2/scrape` |
| `timeoutMs` | `60000` | 抓取超时（毫秒）；渲染比普通抓取慢 |
| `maxBodyChars` | `100000` | markdown 正文字符上限 |
| `maxResponseBytes` | `5000000` | 响应体大小上限 |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | 发送给本地服务器的 `User-Agent` |
| `allowCloudFallback` | `false` | 是否接受 Firecrawl Cloud 作为被拦页面回退抓取的页面 |

固定提供程序使其赢得选择：

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    fetchProvider: firecrawl-local
```

### 服务器设置

```bash
cargo install firecrawl-local --version 0.1.1   # pinned; see PIN.md
FIRECRAWL_CLOUD=off firecrawl-local serve        # http://127.0.0.1:3002
```

同一台机器上的 Chrome 或 Chromium 可解锁 JavaScript 渲染；没有它静态页面仍然可用。`serve` 绑定 `127.0.0.1`，除非以 `--allow-private` 启动，否则拒绝私有地址目标。

### 云端回退契约

Firecrawl Local 把三类请求转发给 Firecrawl Cloud：搜索、Alexandria 数据提供程序，以及纯抓取和本地浏览器都被拒绝的页面。云端抓取的页面在响应元数据中带有 `"source": "firecrawl-cloud"`。服务器端的 `FIRECRAWL_CLOUD=off` 才是控制手段：有了它，服务器绝不会进行这种移交。此提供程序还会检查响应元数据，除非设置了 `allowCloudFallback`，否则云端抓取的页面以 `WEB_CLOUD_FALLBACK` 失败——这是检测报警，不是遏制，因为当响应到达时，服务器已经把 URL 发给了 Firecrawl Cloud。如果报警触发，要修复的是服务器的环境，而不是被拒绝的响应。

### 失败与恢复

服务器停止、非 2xx 响应或抓取失败会使抓取以 `WEB_PROVIDER_ERROR` 失败；被站点拒绝的页面以 `WEB_FETCH_BLOCKED` 失败。按照接缝的稳定注册规则，工具在任一情况下都保持注册。

-----

## 理解实现

<details>
<summary>实现内部 — 点击展开</summary>

### 源码地图

| 文件 | 角色 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：配置模式、断言、注册 |
| [`src/provider.ts`](src/provider.ts) | 提供程序：scrape 请求、响应映射、错误转换 |

### 抓取流程

`fetch()` 对配置做一次快照，向 `{baseURL}/v2/scrape` 提交 `{url, formats: ["markdown"]}`，并按字节上限读取响应。成功的 scrape 把 `data.markdown` 映射为 `text` 正文，把 `data.metadata.statusCode` / `data.metadata.url` 映射到结果；正文超过 `maxBodyChars` 时被截断。

</details>

-----

## 进一步探索

- [Web 子系统](../../../docs/subsystems/web.zh.md) — 搜索/抓取的请求与结果、提供程序可用性和错误码。
- [Web 包地图](../README.zh.md) — 包族及各自角色。
- [dsh-web](../web/README.zh.md) — 此提供程序注册到的 web 服务。
- [Firecrawl Local 文档](https://docs.firecrawl.dev/quickstarts/firecrawl-local) — 安装、命令和 `FIRECRAWL_CLOUD` 开关。

## 已知限制与待定工作

- 只请求 `markdown` 格式；链接、HTML 和截图不会被映射。
- 不使用 v2 API 的 crawl、map 和 batch 路由；一次 `web_fetch` 就是一次 scrape。
- 本地 scrape 跳过 Firecrawl 的 `json` 和 `summary` 格式，并忽略浏览器 `actions`（Firecrawl Local 的限制）。

<details>
<summary>开发说明 — 点击展开</summary>

在 `build/searxng-firecrawl-local` 分支上添加（上游固定版本：见仓库根目录的 PIN.md）。

</details>
