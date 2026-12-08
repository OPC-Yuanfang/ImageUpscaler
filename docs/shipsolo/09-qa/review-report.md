# ImageUpscaler 关键审查与验收报告（Review & QA Report）

- **审查日期**：2026-12-08
- **审查角色**：总控与架构审查（GLM-5.4）；实现执行：`GLM-5.3-Flash`（会话 `sess_93486c66-483a-416c-9b81-4532cb1a8ab9`）
- **候选源码目录**：`app/src`, `app/public`（覆盖 302 个文件）
- **源码指纹（SHA-256）**：`4728701b439d76c0d65bdfc3709c49928ad0f772bfe0d28ac36d868bc87d871d`（`python3 scripts/shipsolo.py fp app/src app/public`）
- **验证环境**：本地 macOS arm64、`pnpm dev`（`http://localhost:3000/`）、Chrome（WebGPU 可用）、Node.js 24、`vinext build`（Vite 8.0.14 + Cloudflare 插件）
- **综合结论**：**PASS（本地功能、构建与视觉审查全部通过；具备进入后续生产部署准备条件，实际生产发布待补齐域名/Cloudflare 资源/AdSense 与用户发布授权）**

---

## 1. 三轮关键审查与返修闭环记录

### 第一轮：引擎与示例架构审查（触发核心升级）
- **发现**：首版手写 Lanczos-3 + RCAS 算法在 4× 放大上清晰度偏软、且 SVG 剪贴画示例图观感不足；经与用户确认，**彻底删除手写像素代码**，改用 GitHub 成熟开源双引擎（`onnxruntime-web@1.31.1` MIT + 官方 `realesr-general-x4v3` BSD-3-Clause ONNX 模型 + `pica@10.0.3` MIT），并切换为 CC0 / Public Domain 真实摄影实跑示例图，同步确定**只做英文单语**。
- **工程防坑**：审查确认 `ort-wasm-simd-threaded.jsep.wasm` / `asyncify.wasm` 约 27–28 MB（超出 Cloudflare Workers 25 MiB 单文件静态资源上限），最终采用「自托管 52 KB 本地 glue `.mjs` + 版本锁定 jsDelivr CDN `.wasm` + 自托管 2.33 MB FP16 / 4.64 MB FP32 ONNX 权重」，避免部署期踩雷。

### 第二轮：开源双引擎与示例图代码 + 视觉审查（4 项修复闭环）
1. **修复 `ai-engine.ts` 透明扩边 Bug（P1）**：原 `bleedRgbIntoTransparentAreas` 将透明像素自身计入邻域平均导致第 0 轮终止扩散；已修正为排除 `(0,0)` 并采用轮次统一的 `filled` 标记更新。
2. **修复 `inferTile` GPU 显存泄漏（P1）**：补充 `output?.dispose?.()`，避免 WebGPU 多分片/批量推理显存堆积。
3. **完善 `computeTiles` 精确非重叠核心区（P2）**：显式返回 `coreW / coreH` 并增加全像素恰好覆盖 1 次的单元测试。
4. **重做 `portrait` 与 `text` 2 组示例图（视觉 P1）**：`portrait` 改为头肩特写裁切、`text` 改为大字号卡片排版，经真实 `model.onnx` 重跑后视觉显著改善（其余 `general / product / scenery / artwork` 4 组首轮即高水准通过）。

### 第三轮：全站真实浏览器功能、视觉与合规审查（6 项收尾闭环）
1. **修复下载按钮格式错位与暗黑按钮对比度（P1）**：用户生成 PNG 后仅切右侧格式未重跑时，下载按钮不再误显示新格式，严格绑定 `showUserCompare.format`（实测点击 `WEBP` 后按钮仍锁定 `Download PNG` / `general-before-2x.png`）；统一采用 `text-primary-foreground`。
2. **隐私政策事实措辞精准化（P1）**：`app/src/content/pages/privacy-policy.en.mdx` 改为 `"The image upscaler never uploads your files to any server..."`，与模板保留的管理员专用存储路由事实完全一致。
3. **修复 `2× / 4× Zoom` 暗黑边缘棋盘格露边（P2）**：`before-after-slider.tsx` 放大分栏改用 `object-cover`。
4. **消除 Hero 桌面副标题第 3 行孤字（P2）**：实测 `subtitleLines === 2`，桌面 `1280×800` 首屏露出全部工作台与操作按钮。
5. **移动端 `390×844` 按钮防折行（P2）**：`Single / Batch (≤10) FREE` 与 `2× / 4× / HD / 4K` 全部严格单行等高对齐。
6. **页脚重名列与示例标签大小写（P2）**：页脚列标题修正为 `Tool / Access / Legal`，6 个示例按钮规范为 Title Case。

---

## 2. 实际验证结果明细

### 2.1 自动化测试与构建
| 验证项 | 命令 | 实际结果 |
| --- | --- | --- |
| 单元测试 | `cd app && node --import tsx --test src/lib/upscaler/upscaler.test.ts` | **16/16 通过**（201 ms），覆盖尺寸上限钳制、分片无漏/无重覆盖、`createBatchZip` 同名防覆盖（含 `photo-2.png` 碰撞用例）、旧手写文件已删断言、ONNX 模型与 12 张示例图真实宽高校验 |
| Cloudflare Workers 生产构建 | `cd app && pnpm build`（`vinext build` / Vite 8.0.14） | **构建通过**（RSC / Client / SSR 全部零报错；`onnxruntime-web` 与 `pica` 动态导入未污染服务端包） |
| 路由与错误回退 | `curl` 实测 `localhost:3000` | `/` `200`、`/pricing` `200`、`/privacy-policy` `200`、`/robots.txt` `200`、`/sitemap.xml` `200`、**`/nonexistent.png` `404`**（已确认模板 `not-found.tsx` IntlContext 500 缺陷修复生效） |

### 2.2 真实浏览器功能实测（`http://localhost:3000/`）
- **Real-ESRGAN AI 引擎实跑**：点击 `Try this sample`（默认 AI + `2×` + `PNG`），真实加载 `/models/realesrgan/model_fp16.onnx`，通过 **WebGPU** 耗时 **`0.62s`** 完成 `320×240 (29 KB) → 640×480 (561 KB)`，控制台 **`0` 报错**、图片加载失败数 **`0`**。
- **Fast Resample 引擎实跑**：切换 `Fast Resample` + `4×` + `WEBP`（验证 Quality 滑块 `92%` 展开）点击 `Re-run with new settings`，通过 **Pica** 耗时 **`0.17s`** 完成 `320×240 (29 KB) → 1280×960 (118 KB)`，控制台 **`0` 报错**。
- **交互与页面核验**：
  - Before/After 滑块、6 场景切换、`2× Zoom` 放大镜、FAQ 手风琴展开（实测点击 `Is it really free?` 正常展开）、Light/Dark 主题切换全部通过；
  - `/pricing`（`Free & Open Access`）无任何 Demo 假价格（`hasFakePrices: false`），口径与首页 100% 一致；
  - 首页已输出合法 JSON-LD：`["FAQPage", "WebApplication"]`，无 `"ShipAny"` 残留，`/robots.txt` 与 `/sitemap.xml` 纯英文且正确屏蔽 `/admin` `/api` `/settings`。

### 2.3 视觉与响应式评价（独立于功能结论）
- **桌面端 `1280×800`（Light & Dark）**：Precision Optical Studio 视觉语言清晰锐利，零顶部导流横幅，Hero 2 行副标题 + 左右分栏工作台（Real-ESRGAN 前后对比效果肉眼震撼）+ 参数与上传区全部落在首屏内；暗黑模式层级、主色按钮对比度均达标；无横向溢出（`scrollWidth 1280 === innerWidth 1280`）。
- **移动端 `390×844`**：无横向溢出（`390 === 390`）；控制与上传面板优先位于顶部直达首屏，`Single / Batch (≤10) FREE` 与 `2× / 4× / HD / 4K` 单行对齐清爽利落。
- **可留作后续小优化（非阻塞，P3）**：`text` 示例图底部小号说明文字在 `320×240` 下原始字高偏小，4× 放大后大标题清晰但小字仍有轻微 AI 笔划形变；后续若需进一步突出文档文字场景，可将 `text` 示例 `before` 分辨率设为 `480×360`（2×）或改用海报级超大字号。

---

## 3. 未测范围与上线前待办（如实记录）

以下项因本轮不涉及真实生产环境或浏览器扩展限制，**未做真实环境验证**，须在正式部署前按需补齐：
1. **无 WebGPU 设备（如纯 CPU / 老 Safari）WASM 兜底实跑**：本机 Chrome 命中 WebGPU（`model_fp16.onnx`），WASM 路径（`model.onnx`）已在 Node 端与单测验证权重可用，但未在禁用 WebGPU 的真实移动设备浏览器中实测耗时。
2. **多文件真实拖拽上传 + Batch `.zip` 浏览器下载**：因 Chrome 扩展自动化不支持原生系统文件选择器，Batch ZIP 防覆盖逻辑由 `createBatchZip` 单元测试验证通过，建议您在本地浏览器顺手拖入 2–3 张真图试跑一次 Batch ZIP 导出。
3. **生产配置与部署准备**（本轮未执行生产发布）：
   - 在 `app/wrangler.jsonc` 中填入真实 Cloudflare `account_id`、D1 `database_id`（或 Postgres Hyperdrive）、线上域名 `NEXT_PUBLIC_APP_URL`；
   - 按需配置 `SUPPORT_EMAIL`（法律页联系邮箱）及后台 `adsense_code`（启用 Google AdSense + `/ads.txt`）；
   - 确认以上配置并由您明确授予生产发布动作授权后再执行部署。
