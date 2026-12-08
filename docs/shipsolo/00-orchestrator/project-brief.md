# ImageUpscaler 项目总规划与分工方案（Project Brief）

- **日期**：2026-12-08
- **项目标识**：`ImageUpscaler`（源码目录：`app/`，模板：`shipany-vinext`）
- **参考站点**：`https://imgupscaler.ai/`（2026-12-08 实际打开页面并截图/读取 DOM 核对）
- **唯一流程账本**：`.shipsolo/INDEX.md`

---

## 1. 目标与定位

打造一个面向英语全球搜索流量（同时完整支持中英双语）的**免费在线图片无损感高清放大工具站（`free-open+ads`）**：

- **核心用户任务**：访客无需注册登录，打开首页即可上传 1 张或批量上传多张低清/像素化/压缩模糊图片，选择放大倍率（`2×` / `4×` / 目标分辨率 preset）、场景增强预设与导出格式（`PNG` / `JPG` / `WEBP`），在浏览器内秒级完成高清放大与锐化，通过交互式前后滑块和局部放大镜验证效果后无水印下载。
- **商业与运营模式**：沿用账本已确认的 `free-open+ads` 预设——工具完全免费开放、无水印、免登录，靠高匹配度搜索流量与合规广告（复用模板内建的 Google AdSense + Cookie 同意门控 + `/ads.txt`）变现，首版不挂虚构付费套餐或 VIP 墙。

---

## 2. 参考站（`imgupscaler.ai`）拆解：吸收什么 vs 拒绝什么

基于 2026-12-08 实测观察，对参考站做有意识的「取其精华、去其糟粕」：

| 维度 | `imgupscaler.ai` 现状 | 本项目决策 | 原因 |
| --- | --- | --- | --- |
| 首屏结构 | 顶部叠放 2 条推广横幅（品牌导流 + 视频广告），把核心上传区压到半屏以下 | **去掉所有顶部推广条**，64px 精简导航，首屏完整呈现标题 + 左对比/右上传工作台 | 工具站首屏核心是 3 秒内让访客看到效果并能直接拖图 |
| 工具范围 | 导航塞入 25+ 工具（AI 视频、Sora 增强、换色、动漫化、老照片修复等） | **聚焦核心 Image Upscaler 单品做深**，首页承接放大、去噪、锐化、批量与格式转换 | 避免死链、空壳页和稀释主题相关性；首版做到单点极致 |
| 核心交互 | 左栏前后对比滑块 + 6 场景示例，右栏模型选择 + 拖拽上传 + PNG/JPG/WEBP | **全面吸收并升级**：保留左对比/右工作台格局，补强粘贴上传（`Ctrl/Cmd+V`）、局部放大镜、实时尺寸/体积对比、单图与批量同台切换 | 参考站最成熟的转化结构，补齐专业核验体验 |
| 批量处理与计费 | 批量锁 VIP、导航显示 `Credits: 0 / Free Credits: 10`，与“100% Free / No Sign-up”口号冲突 | **单图与批量（最多 10 张 + ZIP 打包）全部免费开放**，移除假积分与 Demo 付费套餐 | 严格遵守 `free-open+ads` 预设与诚实口径原则 |
| 能力宣传 | 宣称“AI Up to 16K / ImgUpscaler V2 Standard” | **按真实开源 AI 引擎能力诚实标注**：AI 模式运行官方开源 **Real-ESRGAN v3** 神经网络（本地浏览器 WebGPU/WASM 推理，真实重建细节），搭配 `pica` 极速模式支持 `2×` / `4×` 最高至 `8K (8192px)`，100% 隐私不上传 | 真 AI 能力与诚实口径兼得；零服务器推理成本 + 图片不离设备本身就是强差异化卖点 |
| SEO 内容结构 | 首屏下方依次为场景对比展示、6 大热门用途、4 步教程、6 大优势、12 题 FAQ | **吸收其决策内容框架**，全部重写为原创、与真实能力 100% 一致的英文/中文内容，并补充结构化数据（`WebApplication` + `FAQPage`） | 兼顾首次访客决策与 Google 搜索收录 |

---

## 3. 角色分工与阶段裁剪

遵循用户指示（**GLM-5.4 负责规划、设计取舍与关键审查；GLM-5.3-Flash 负责具体实现**）：

| 阶段 | 负责角色 | 产物 / 动作 | 裁剪说明 |
| --- | --- | --- | --- |
| 00 启动与规划 | **GLM-5.4（总控）** | 本文件 + `.shipsolo/INDEX.md` | 合并参考站拆解与配置基线，不另建冗余调研报告 |
| 02 产品定义与取舍 | **GLM-5.4（总控）** | `docs/shipsolo/02-product/prd.md` | 明确引擎取舍、功能边界、商业口径与验收标准 |
| 03 定价 | **跳过（按 `free-open+ads`）** | 替代依据见 PRD 第 5 节 | 当前免费+广告模式，不虚构收费套餐；移除模板 Demo 假价格 |
| 04 合规 | **精简合并进 PRD/实现** | 更新中英文隐私/条款/Cookie 页，与本地处理 + 广告门控事实一致 | 模板已有法律页框架，由实现方按本地处理与 AdSense 实际行为重写 |
| 05 文案 + 06 设计 | **GLM-5.4 定规格，GLM-5.3-Flash 落文案与代码** | `docs/shipsolo/06-design/design-spec.md` | 总控锁定视觉系统、信息架构与诚实口径，执行者落全量 en/zh 文案与 UI |
| 0708 实现（包 1） | **GLM-5.3-Flash** | 开源双引擎（`onnxruntime-web` + Real-ESRGAN v3 ONNX + `pica`）、6 组 CC0 真实摄影 AI 对比示例图、单元测试 | 彻底不手写像素算法，全部基于成熟 MIT/BSD-3 开源组件，总控先审查引擎与真实 AI 示例再铺界面 |
| 0708 实现（包 2） | **GLM-5.3-Flash** | 视觉 Token、交互工作台、完整首页、`/pricing` 免费说明、合规页、SEO、修复 `not-found.tsx` | 复用 `shipany-vinext` 底座，不改基础鉴权/支付/后台模块 |
| 09 关键审查与验收 | **GLM-5.4（总控）** | 代码审查 + 本地实跑 + 桌面/移动浏览器功能与视觉走查 → `docs/shipsolo/09-qa/review-report.md` | 发现 P0/P1 问题派回 `GLM-5.3-Flash` 返修，闭环后记入账本 |
| 生产部署 | **待用户后续授权** | 本轮不执行生产发布 | 待域名、Cloudflare 资源与发布授权明确后再推进 |

---

## 4. 模板与环境配置基线（单一引用源）

- **模板源码**：`app/`（`shipany-vinext`，复用说明见 `app/TEMPLATE-REUSE.md`，工程约束见 `app/AGENTS.md`）。
- **已启用模板能力**：Next.js App Router（vinext）、`next-intl`（`en` 默认 + `zh`）、`next-themes`（明暗模式）、`Ads` + `ConsentProvider` + `/ads.txt`、`Analytics`、法律静态页 MDX、保留既有 `/sign-in`、`/settings`、`/admin` 路由不破坏。
- **已知模板缺陷纳入本轮顺手修复**：`app/src/app/[locale]/not-found.tsx` 使用了客户端国际化 `Link`，缺失静态资源回退时易触发 `IntlContext` 500（见 `.agents/skills/00-orchestrator/references/template-reuse.md` 2026-11-19 记录），本轮一并改为安全静态链接。
- **外部配置现状（2026-12-08 核对 `app/.env.development` 与本地 SQLite）**：
  - 本地开发基础项（`DATABASE_PROVIDER=sqlite`、`DATABASE_URL`、`AUTH_SECRET`、`NEXT_PUBLIC_APP_NAME=ImageUpscaler`）：**已配置**。
  - 外部服务（AdSense `adsense_code`、`SUPPORT_EMAIL`、域名、Replicate/Fal AI Key、支付、存储）：**未配置**（不影响本轮本地完整运行与浏览器端超分功能；上线前再按需补齐）。
