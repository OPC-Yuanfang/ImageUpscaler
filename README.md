# ImageUpscaler

免费、免登录、无水印的浏览器端在线图片高清放大工具站：https://imageupscaler.dev

参考 imgupscaler.ai 打造，面向英语全球市场。所有放大处理在用户浏览器本地完成，图片不上传服务器，无需注册即可使用。

## 功能

- **AI 超分放大**：onnxruntime-web 运行 Real-ESRGAN v3 ONNX 模型（WebGPU 加速，自动回退 WASM），模型从 CDN 按需加载
- **极速重采样**：pica 引擎，适合快速放大场景
- **单图与批量**：批量最多 10 张，支持 ZIP 打包下载
- **示例对比**：内置人像、商品、文字、艺术图等 7 组真实示例
- **11 个工具内页**：AI art upscaler、anime、batch、jpeg artifact remover、upscale to 4K 等场景页，统一由 `tool-pages` 配置驱动
- **SEO 基础**：`robots.ts` / `sitemap.ts`、每页独立元数据与 OG 分享图
- **合规**：隐私政策、服务条款、Cookie 政策（英文），AdSense + Cookie 同意门控
- **免费口径**：无付费墙，`/pricing` 为透明免费范围说明（free-open + ads 模式）

## 技术栈

基于 [shipany-vinext](app/TEMPLATE-REUSE.md) 模板：

- Next.js App Router（`next ^16`）跑在 Vite 上（[vinext](https://www.npmjs.com/package/vinext)），React 19
- 部署目标 Cloudflare Workers，数据库 D1（SQLite，Drizzle ORM 迁移）
- Tailwind CSS 4 + shadcn/ui，better-auth 认证（管理后台用），next-intl i18n（本站单英文）
- onnxruntime-web 1.31 + pica（纯前端推理，ORT wasm 大文件构建时剔除、运行时走 CDN）

## 本地开发

前置：Node.js 24.x、`pnpm 10.x`。

```sh
cd app
pnpm install                    # postinstall 自动生成 schema、wrangler.jsonc、data/
cp .env.example .env.development  # 填 AUTH_SECRET 等（本地文件，不入库）
pnpm db:push
pnpm rbac:init --admin-email=admin@example.com --admin-password=your-password
pnpm dev                        # 本地开发服务
```

常用命令（均在 `app/` 下）：

| 命令 | 用途 |
|---|---|
| `pnpm dev` | 本地开发 |
| `pnpm lint` / `pnpm format:check` | lint / 格式检查 |
| `node --import tsx --test src/lib/upscaler/upscaler.test.ts` | 放大器单测 |
| `node --import tsx --test src/config/tool-pages.test.ts` | 工具页配置单测 |
| `pnpm build` | 构建（prebuild 自动建库） |
| `pnpm cf:build` | Cloudflare 构建（构建后剔除超限 ORT wasm） |
| `pnpm deploy` | 部署到 Cloudflare Workers |

配置说明见 [app/.env.example](app/.env.example) 与 [app/README.md](app/README.md)。

## 仓库结构

```text
├── AGENTS.md                  ShipSolo 项目规则与流程
├── .shipsolo/INDEX.md         唯一流程账本（阶段成果、发布与授权记录）
├── docs/shipsolo/<stage>/     阶段成果：PRD、设计规格、QA 报告、SEO 计划等
├── templates/ scripts/        ShipSolo 建站与指纹工具
├── .agents/skills/            阶段专业方法与设计类 Skill
└── app/                       应用源码（模板复用说明见 app/TEMPLATE-REUSE.md）
```

本项目按 ShipSolo 流程开发：产品定义在 [docs/shipsolo/02-product/prd.md](docs/shipsolo/02-product/prd.md)，视觉与交互规格在 [docs/shipsolo/06-design/design-spec.md](docs/shipsolo/06-design/design-spec.md)，验收结论在 [docs/shipsolo/09-qa/review-report.md](docs/shipsolo/09-qa/review-report.md)，SEO 计划在 [docs/shipsolo/10-seo/seo-plan.md](docs/shipsolo/10-seo/seo-plan.md)；全量状态见 [.shipsolo/INDEX.md](.shipsolo/INDEX.md)。
