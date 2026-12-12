# Growth day log — 2026-12-12

## done

- [done] `/batch-image-upscaler` 补充内容上线（本变更前一任务，commit 33e8d35c52e4）：答案式开头、实体事实（免费 / 每批 10 张 / 本地处理 / ZIP 导出 / Last updated）、3 条真实 FAQ。
- [done] `COVERED_KEYWORDS` 登记更新（`app/src/config/tool-pages.ts`）：新增 `/upscale-image-to-4k`（动词意图）与 `/4k-image-upscaler`（名词意图），与 `/`、`/batch-image-upscaler` 逐词核对无重叠。
- [done] 注册表新增 `GROWTH_DAY_DATE = '2026-12-12'`，供注册表外的增长日页面引用固定日期（不使用 `new Date()`）。
- [done] `/4k-image-upscaler` 新页上线：47 词答案式开头、实体事实（免费 / 4K = 3840px 长边 / 导出上限 8192px ≈ 33.5MP / 单张 20MB / 本地处理 / Last updated）、4 条真实 FAQ、4K 预设工作台、页尾互链 5 个页面。
- [done] `/upscale-image-to-4k`、`/upscale-png`、`/jpeg-artifact-remover` 三页各新增一个唯一标题的链入区块，锚文本均为 "4K image upscaler"。
- [done] 本 brief 与日志落盘：covered 词、lastModified、链入来源清单（见 `brief.md`）。

## reading

- `docs/shipsolo/10-seo/seo-plan.md` §3.1–3.2：确认 "4k image upscaler" 原是 `/upscale-image-to-4k` 的次要词；据此把 4K 意图按名词/动词拆成两页，避免蚕食。
- `app/src/config/tool-pages.test.ts`：注册表固定 10 页 / sitemap 15 条 / 每页 lastModified=2026-12-09，决定新页独立成页而不进注册表（缺口见 brief）。
- `docs/shipsite/changes/first-deploy/readiness.md`：构建与发布管线背景；新路由生产 200 依赖下一次授权发布。
- `app/src/app/[locale]/(tools)/batch-image-upscaler/page.tsx`：参照其答案式开头、实体事实与 FAQ 的页面模式实现新页。

## 延后（不在本变更内）

- `/4k-image-upscaler` 进 sitemap 与页脚：需注册表 v2（11 页 + `tools.json` + OG 图）。
- 首页链向新页：首页源码不在本任务可写范围。
- Search Console 查询词校准：数据未接入，covered 词上线后据实复核。
- 生产发布：需发布授权（见 readiness 管线）；发布后新页与三个更新页才出现在生产。
