---
description: "ctx.web 的自托管 Jina Reader 抓取后端：部署如何把 web_fetch 指向本地 Jina Reader。"
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-jina-reader

[English](README.md) | 中文

## 概述

`dsh-web-fetch-jina-reader` 让模型通过自托管的 [Jina Reader](https://github.com/jina-ai/reader) 部署抓取页面，Reader 在其捆绑的无头 Chrome 中渲染 JavaScript 并返回干净的 markdown。当部署已经在运行 Reader 容器并希望 `web_fetch` 使用它时选择本包；它是本地 web 栈的基线阅读器，也是 `dsh-web-fetch-firecrawl-local` 的对照点。它需要运行中的 Reader 容器，且比匿名 HTTP 抓取器更重。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [已知限制与待定工作](#known-limitations-and-deferred-work)

-----

## 使用本包

在已经挂载 web 服务的组合中加载本包；它注册 `jina-reader` 抓取提供程序，当 web 接缝的 `fetchProvider` 选中它后，`web_fetch` 即使用它。

### 何时选择它

当 `web_fetch` 应通过已有的本地 Reader 读取页面时选择本包：提供程序 GET `{baseURL}/{url}` 并把 markdown 映射为 `text` 正文。Reader 对非 2xx 页面返回上游状态和说明性正文，此提供程序把该状态保留为资源状态，符合接缝的规则：抓取到的非 2xx 响应是结果，不是错误。

### 最小配置

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-fetch-jina-reader'
- name: '@deepseek-ai/dsh-tool-web'
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseURL` | `http://127.0.0.1:3000` | Jina Reader 基础 URL；请求 URL 作为路径追加 |
| `timeoutMs` | `60000` | 抓取超时（毫秒）；渲染比普通抓取慢 |
| `maxBodyChars` | `100000` | markdown 正文字符上限 |
| `maxResponseBytes` | `5000000` | 响应体大小上限 |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | 发送给本地 Reader 的 `User-Agent` |

固定提供程序使其赢得选择：

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    fetchProvider: jina-reader
```

### 服务器设置

```bash
docker run -d -p 3000:8081 ghcr.io/jina-ai/reader:oss
# then: curl http://localhost:3000/https://example.com
```

映射 HTTP/1.1 端口（`8081`）；h2c 端口（`8080`）需要 HTTP/2 客户端。

### 失败与恢复

Reader 停止或传输故障会使抓取以 `WEB_PROVIDER_ERROR` 失败。按照接缝的稳定注册规则，工具在任一情况下都保持注册。

-----

## 理解实现

<details>
<summary>实现内部 — 点击展开</summary>

### 源码地图

| 文件 | 角色 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：配置模式、断言、注册 |
| [`src/provider.ts`](src/provider.ts) | 提供程序：请求构造、响应映射、错误转换 |

### 抓取流程

`fetch()` 对配置做一次快照，GET `{baseURL}/{url}`，并按字节上限读取响应。文本正文映射为 `text` 结果，超过 `maxBodyChars` 时截断；HTTP 状态原样传入 `statusCode`。

</details>

-----

## 进一步探索

- [Web 子系统](../../../docs/subsystems/web.zh.md) — 搜索/抓取的请求与结果、提供程序可用性和错误码。
- [Web 包地图](../README.zh.md) — 包族及各自角色。
- [dsh-web](../web/README.zh.md) — 此提供程序注册到的 web 服务。

## 已知限制与待定工作

- Reader 的请求头（`x-responded-by`、代理、缓存控制）未暴露；提供程序发送普通 GET。
- 未使用 Reader 的流式（SSE）模式；读取完整正文后才返回结果。

<details>
<summary>开发说明 — 点击展开</summary>

在 `build/searxng-firecrawl-local` 分支上添加（上游固定版本：见仓库根目录的 PIN.md）。

</details>
