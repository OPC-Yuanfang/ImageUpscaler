---
name: 10-seo
description: 检查可索引页面与技术 SEO，按项目需要配置搜索平台并跟踪真实提交、抓取和收录状态。
metadata:
  title: SEO 上线与收录配置
  agent: 10_shipsolo_seo
  stage: 10-seo
---

# SEO 复核与收录

检查可索引页面能否被正确理解与抓取，按项目需要做平台配置和上线观察。主成果为 `seo-review.md`。未独立选择本阶段时，必要的上线前检查可由 09 的适用 SEO 验收覆盖。

## 输入与工作范围

读取实际站点/候选、页面需求或已有 URL、文案及已知 QA 结果。可上线前做技术复核，上线后再查正式域名与收录状态，不因无生产 URL 或平台权限阻止本地检查。

GSC、Bing、IndexNow、Ahrefs、Cloudflare 与分析工具按获客计划和项目选择使用。只有执行相应平台操作时才需要权限；缺工具时记录未执行事项，不伪造提交、审计或收录结果。已有授权可直接执行其范围内的操作，新增外部动作依根规则处理。

## 复核

- 对账页面目的、URL、index/noindex 与实际响应；私有页、占位页及未完成内容不误入 sitemap。
- 检查适用的 H1、title、description、canonical、内链、robots、sitemap、OG、schema 及实际域名；结构化数据与可见正文一致。
- 面向实际搜索问题评价独特价值，必要时参考代表性搜索结果；定义、步骤、FAQ 和可引用段落只在有帮助时增加，不统一堆模块或规定 SERP 数量。
- 正式环境检查重定向、HTTPS、状态码与抓取可达性；尚未部署时注明未测，不冒称已验证。
- 按授权验证站点和提交 sitemap，记录平台实见状态、时间及延迟；已提交、已抓取和已收录分别表达。

文案或产品含义需改变时按根规则处理。外链和渠道工作与 11 协调，避免创建重复状态表。

## 成果

`seo-review.md` 集中记录实际输入/环境、页面检查结果、平台状态、问题优先级和后续观察项。页面多时可引用独立明细，无需额外通用说明。报告允许列未测与待办，不能据此声称全部通过。

## 参考

- [复核模板](templates/seo-review-template.md)
- [专业检查](references/seo-launch-checklist.md) 与 [阶段判断](references/stage-rubric.md)
- `requirements.json`：仅检查本轮实际选用工具
