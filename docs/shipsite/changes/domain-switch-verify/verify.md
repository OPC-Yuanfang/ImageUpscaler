# 域名切换发布核验记录：imageupscaler.dev

Base SHA: `eefeb2c56444cc26442428b9e374a59b3b8ab1d0`

> 状态说明：本文档仅固化核验清单与回退路径。线上实际核验由 Shipsite 平台执行，仓库侧无法访问线上环境，**核验结果尚未在本文档中记录为完成**。发布完成后请以 Shipsite 的线上核验记录为准。

## 发布与目标

- 变更：`chg_7458512d56284c8b8e8e`（合并后触发发布）
- 发布：`dpl-prod-rel-512d56284c8b8e8e-16a55519de07`
- 目标 host：`imageupscaler-2.jsonclean.workers.dev`
- Cloudflare Worker：`imageupscaler-2`（仓库配置见 `app/wrangler.jsonc`，Worker 名 `imageupscaler-dev`，`NEXT_PUBLIC_APP_URL=https://imageupscaler.dev`）
- 前置核验：域名解析与 MX 记录已核验正常（由平台侧确认）
- 核验基准：`https://imageupscaler.dev` 与 Workers 临时地址 `https://imageupscaler-2.jsonclean.workers.dev` 返回相同页面

## 核验口径（验收标准）

1. 发布完成后 `https://imageupscaler.dev` 与临时地址返回相同页面：首页 HTTP 200，两个内页 HTTP 200。
2. 网站在 `imageupscaler.dev` 上持续可访问，切换过程无停机。
3. 随后可一键回退（见下方回退路径）。

补充检查（可选，供对照）：`app/scripts/cf-smoke.mjs` 会在发布后按 `wrangler.jsonc` 中的 `CF_HEALTHCHECK_URL=https://imageupscaler.dev/` 做首页健康检查。

## 回退路径（一键回退）

切换域名是平台侧的 Cloudflare 路由/部署操作，不在仓库源码内。回退由 Shipsite 在平台侧执行：

1. 将 Worker `imageupscaler-2` 的自定义域名路由（`imageupscaler.dev`）从当前部署回滚至上一版本部署，或直接把 Worker 回滚到切换前的上一个 deployment 版本。
2. 确认路由恢复后，`https://imageupscaler.dev` 重新指向切换前的网站版本。
3. 回退后复跑核验口径第 1 条（首页与内页 200）确认服务正常。

## 执行责任

- 线上发布、域名切换与实际核验（HTTP 状态码、内容一致性、无停机）均由 Shipsite 平台执行并记录。
- 本仓库仅固化上述清单，作为发布完成后对照确认的依据；本文档不代表核验已完成。
