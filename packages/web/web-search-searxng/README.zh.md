---
description: "ctx.web 的 SearXNG 搜索后端：部署如何把 web_search 指向自托管的 SearXNG 实例。"
kind: "package-reference"
---

# @deepseek-ai/dsh-web-search-searxng

[English](README.md) | 中文

## 概述

`dsh-web-search-searxng` 让模型通过自托管的 [SearXNG](https://docs.searxng.org/) 实例搜索网络，而不是通过供应商 API。当部署希望搜索不需要 API 密钥或按次计费时选择它；SearXNG 是元搜索引擎，因此每个查询仍会发送到该实例配置的上游引擎，并受它们的速率限制约束。实例需要启用 `json` 搜索格式；当它返回 HTML 时，此提供程序会以明确的错误失败。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [已知限制与待定工作](#known-limitations-and-deferred-work)

-----

## 使用本包

在已经挂载 web 服务的组合中加载本包；它注册 `searxng` 搜索提供程序，当 web 接缝的 `searchProvider` 选中它后，`web_search` 即使用它。

### 何时选择它

当搜索应在没有搜索供应商账户的情况下运行时选择本包：同一主机（或网络）上的 SearXNG 容器响应 `GET /search?q=...&format=json`，此提供程序把结果列表映射为接缝的规范化来源。它与本地抓取提供程序（`dsh-web-fetch-firecrawl-local` 或 `dsh-web-fetch-jina-reader`）配合，构成完全自托管的 web 栈。

### 最小配置

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-search-searxng'
- name: '@deepseek-ai/dsh-tool-web'
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseURL` | `http://127.0.0.1:8888` | SearXNG 实例基础 URL；追加 `/search` |
| `timeoutMs` | `30000` | 请求超时（毫秒） |
| `maxResponseBytes` | `1000000` | 响应体大小上限 |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | 发送给实例的 `User-Agent` |
| `categories` | — | 可选的 SearXNG `categories` 参数，原样转发 |
| `engines` | — | 可选的 SearXNG `engines` 参数，原样转发 |
| `language` | — | 可选的 SearXNG `language` 参数，原样转发 |

固定提供程序使其赢得选择：

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    searchProvider: searxng
```

### SearXNG 设置

任何启用了 JSON 格式的 SearXNG 实例都可以。经过清理的 [sharp-search](https://github.com/azjhf-dev/sharp-search) 容器在默认端口上运行一个实例（其 `searxng/settings.yml` 启用了 `json` 并移除了 Brave 引擎，因为它们的相对重定向会破坏结果 URL）。独立实例的工作方式相同：

```bash
docker run -d -p 8888:8080 searxng/searxng
# enable `json` under search.formats in its settings.yml
```

### 失败与恢复

实例停止或非 2xx 响应会使搜索以 `WEB_PROVIDER_ERROR` 失败；非 JSON 响应会指明 `json` 格式配置错误。按照接缝的稳定注册规则，工具在任一情况下都保持注册。

-----

## 理解实现

<details>
<summary>实现内部 — 点击展开</summary>

### 源码地图

| 文件 | 角色 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：配置模式、断言、注册 |
| [`src/provider.ts`](src/provider.ts) | 提供程序：查询构造、响应映射、错误转换 |

### 搜索流程

`search()` 对配置做一次快照，构造 `GET {baseURL}/search?q=...&format=json`（加上可选的透传参数），并按字节上限读取响应。没有 URL 的结果被丢弃，URL 去重，`content` 映射为 `snippet`，`publishedDate` 映射为 `publishedAt`。最终的 `maxResults` 截断由接缝负责。

</details>

-----

## 进一步探索

- [Web 子系统](../../../docs/subsystems/web.zh.md) — 搜索/抓取的请求与结果、提供程序可用性和错误码。
- [Web 包地图](../README.zh.md) — 包族及各自角色。
- [dsh-web](../web/README.zh.md) — 此提供程序注册到的 web 服务。

## 已知限制与待定工作

- 此提供程序不发送认证；暴露到回环地址以外的 SearXNG 实例应在网络层加以保护。
- SearXNG 的答案框和信息框不会被映射；只有 `results` 列表会成为来源。

<details>
<summary>开发说明 — 点击展开</summary>

在 `build/searxng-firecrawl-local` 分支上添加（上游固定版本：见仓库根目录的 PIN.md）。

</details>
