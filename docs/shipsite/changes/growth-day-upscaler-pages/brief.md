# Growth day brief — upscaler keyword pages（2026-12-12）

增长日目标：补齐导航已承诺的两个内页——「batch image upscaler」（`/batch-image-upscaler`，本变更的前一任务已落地）与「4k image upscaler」（`/4k-image-upscaler`，本任务新增）。搜索数据尚未接入（Search Console 未出数），covered 词依据 `docs/shipsolo/10-seo/seo-plan.md` 的页单与意图拆分确定，并登记在 `app/src/config/tool-pages.ts` 的 `COVERED_KEYWORDS`。

## Covered 词（含归属，确保无蚕食）

| 页面 | Covered 词 | 归属理由 |
| --- | --- | --- |
| `/` | image upscaler · upscale image online · enlarge image online | 大词留在首页 hub，未动 |
| `/batch-image-upscaler` | batch image upscaler · bulk image upscaler · upscale multiple images at once | 使用模式（批量）意图，前一任务登记 |
| `/upscale-image-to-4k` | upscale image to 4k · convert image to 4k · make image 4k | 动词短语（怎么做）留在原指南页；2026-12-12 显式登记 |
| `/4k-image-upscaler` | 4k image upscaler · 4k image upscaler online · free 4k image upscaler | 名词短语（找工具）独立成页；2026-12-12 新增路由 |

每个词只归属一个页面；`/`、`/batch-image-upscaler`、`/4k-image-upscaler` 之间逐词核对无重叠，无蚕食。

## lastModified

| 页面 | lastModified | 说明 |
| --- | --- | --- |
| `/batch-image-upscaler` | 2026-12-09 | 注册表 `TOOL_PAGE_DATE`，与 sitemap lastmod、页面可见 "Last updated" 一致。增长日补充内容写于 2026-12-12，但注册表日期被 `tool-pages.test.ts` 固定在 2026-12-09，故不改。 |
| `/4k-image-upscaler` | 2026-12-12 | 新页独立日期 `GROWTH_DAY_DATE`，作为页面可见的 "Last updated" 实体事实展示。 |

## 链入来源

### `/4k-image-upscaler`

- `/upscale-image-to-4k`：正文下方 "Prefer a dedicated 4K tool?" 区块，锚文本 "4K image upscaler"
- `/upscale-png`：正文下方 "4K output for transparent PNGs" 区块，锚文本 "4K image upscaler"
- `/jpeg-artifact-remover`：正文下方 "From cleanup to 4K" 区块，锚文本 "4K image upscaler"

回链（互链）：`/4k-image-upscaler` 页尾链向 `/upscale-image-to-4k`、`/upscale-png`、`/jpeg-artifact-remover`、`/batch-image-upscaler` 与 `/`。

### `/batch-image-upscaler`（前一任务）

- 注册表 `relatedSlugs` 驱动的 "related tools" 卡片：`/hd-photo-converter`、`/upscale-image-to-4k`、`/increase-image-resolution`、`/anime-image-upscaler`、`/upscale-product-photos`
- 全站页脚工具列（注册表驱动）
- 页内回链：`/increase-image-resolution` 与 `/`

## 已知缺口（如实记录）

- `/4k-image-upscaler` 有意未加入 `TOOL_PAGES`：注册表与 `tool-pages.test.ts` 把站内工具页固定为 10 个 / sitemap 15 条 / 每页 `tools.json` 内容，测试文件不在本变更可写范围。后果：新页暂不入 `sitemap.xml`、不在页脚工具列。接入需要一个独立的「注册表 v2（11 页）」变更（含 `tools.json` 内容与专属 OG 图）。
- 首页暂无指向 `/4k-image-upscaler` 的链接（首页源码不在本任务可写/可读范围）；三个相关工具页已满足本任务的链入要求，首页与页脚接入归入注册表 v2。
- 新页 metadata 暂未配专属 OG 图（`/og/4k-image-upscaler.jpg` 不存在，避免指向缺失文件）。
- 生产 200 依赖下一次授权发布；本变更未执行任何部署。
