# ImageUpscaler 项目文档索引

本目录保存由总控（GLM-5.4）制定的规划、设计取舍与关键审查文档，供审阅与后续迭代参考。工程实现由 `GLM-5.3-Flash` 在 `app/` 目录完成，流程唯一状态账本见 [`.shipsolo/INDEX.md`](../.shipsolo/INDEX.md)。

## 核心文档一览

| 文档 | 用途 | 状态 |
| --- | --- | --- |
| [项目总规划与分工方案](shipsolo/00-orchestrator/project-brief.md) | 对标 `imgupscaler.ai` 的定位拆解、阶段裁剪、总控 vs `GLM-5.3-Flash` 分工与配置基线 | 已完成 |
| [产品定义与核心设计取舍（PRD）](shipsolo/02-product/prd.md) | 引擎选型取舍、功能范围、交互流程、边界约束、`free-open+ads` 口径及验收标准 | 已完成 |
| [视觉、交互与首页内容规格](shipsolo/06-design/design-spec.md) | 借鉴与舍弃清单、视觉系统（Precision Optical Studio）、组件与区块布局、素材与响应式规范 | 已完成 |
| [关键审查与验收报告](shipsolo/09-qa/review-report.md) | 代码审查、构建与单测、真实浏览器功能与视觉走查、问题返修闭环与上线前待办 | 已完成（PASS） |
| [一个月 SEO 计划](shipsolo/10-seo/seo-plan.md) | 对标站拆解、策略取舍、第 1 周 10 个内页页单与内容要点、第 2–4 周排期、指标与依赖 | 计划已定；第 1 周内页已实现，返修复核通过，改动未提交、未发布 |

## 仓库内置参考文档

- [应用模板复用说明](../app/TEMPLATE-REUSE.md) — `shipany-vinext` 能力入口与改动边界
- [验证记录模板](verification.md) / [流程复盘](sop-retrospective.md) — 仓库自带参考
