# Growth brief — /upscale-screenshot（截图放大，保文字清晰）

新增内页 `/upscale-screenshot`，主词 **upscale screenshot**。外部证据：TechRadar《How to Upscale a Screenshot Without Blurring It》与 Pixelcut 的截图放大指南都在回答同一搜索需求——截图放大后文字与 UI 边缘发糊；站内此前仅在首页 FAQ 提到截图文字检查，无专门页面。

## Coverage

| 字段 | 值 |
| --- | --- |
| path | `/upscale-screenshot` |
| mainKeyword | `upscale screenshot` |
| words | `upscale screenshot` · `enlarge screenshot` · `upscale screenshot without blur` |

三个词已登记进 `app/src/config/tool-pages.ts` 的 `COVERED_KEYWORDS['/upscale-screenshot']`；与既有归属（`/`、`/batch-image-upscaler`、`/upscale-image-to-4k`、`/4k-image-upscaler`）逐词核对无重叠，无蚕食。

## 页面内容要点（非模板薄页）

- **Fast Resample vs Real-ESRGAN**：截图多为已渲染锐利文字/UI，默认 Fast Resample 2× 保形（字形逐像素保留）；仅当截图被存成 JPG、经聊天工具二次压缩或内嵌照片时，用低强度 Real-ESRGAN（2×）重建。正文含「素材 × 引擎 × 原因」对照表。
- **导出 PNG 防二次压缩**：截图源多为无损 PNG，放大后唯一新增损失点在导出；JPG 会在高对比文字边缘挂压缩噪点，小文件场景给高质量 WebP。
- **2× / HD / 4× 建议**：2× 为默认（1280 × 720 → 2560 × 1440）；HD 用于填 1920px 长边的固定框；4× 仅限大而锐的源或照片型截图，密集小字需在对比视图逐一检查。
- 区块齐全：工具入口（workbench 预设 fast · 2x · png · text 样例）+ 6 组正文（含 2 张表）+ 3 步骤 + 6 条 FAQ + 相关工具卡。

## lastModified

| 页面 | lastModified | 说明 |
| --- | --- | --- |
| `/upscale-screenshot` | 2026-12-20 | 本页内容写于本轮变更，注册表常量 `SCREENSHOT_PAGE_DATE`，sitemap lastmod 同源（固定字符串，非构建时间） |
| `/`（home sitemap 条目） | 2026-12-20 | 首页任务卡区新增入口卡属内容实变，home 条目随之更新；`/pricing` 内容未动，维持 2026-12-13（原 `HOME_AND_PRICING_DATE` 拆分为 `HOME_DATE` / `PRICING_DATE`） |

## 链入 / 互链

- 首页「What do you want to enlarge?」任务卡区新增入口卡（`landing.json` `popular.items.screenshot` + `popular-uses.tsx`，lucide `Type` 图标）
- `/upscale-png` 页尾新增 "Screenshots with small text" 区块，锚文本 "screenshot upscaler" 指向本页
- 本页页尾区块链回 `/upscale-png` 与 `/`；面包屑（breadcrumbHome）亦回首页
- 注册表 `relatedSlugs = [upscale-png, jpeg-artifact-remover, increase-image-resolution, hd-photo-converter]` 驱动相关工具卡

## 实现说明与已知缺口（如实记录）

- `TOOL_PAGES` 注册表 10 → 11 页（type 组末尾追加），sitemap 15 → 16 条；`tool-pages.test.ts` 同步更新：slug 清单与页数、size/type 分组、逐页 lastModified 断言、sitemap 条数，OG 断言改为「metadata 实际引用的文件必须存在」。
- **OG 图缺口**：`public/og/upscale-screenshot.jpg` 为二进制资源，不在本变更可写范围。`getToolPageMetadata` 经新增 `OG_FALLBACKS` 暂用已存在的全站图 `/og/index.jpg`（测试断言该文件存在），分享卡片可用；待资源任务产出专属图后删除 fallback 条目即自动切换。
- 不动支付、工具本身、现有路由与埋点；页脚工具列由注册表驱动自动收录新页。
