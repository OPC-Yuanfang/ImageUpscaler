# ImageUpscaler 产品需求与核心设计取舍（PRD）

- **版本**：v1.0（2026-12-08）
- **基准**：`.shipsolo/INDEX.md`、`docs/shipsolo/00-orchestrator/project-brief.md`、`app/TEMPLATE-REUSE.md`
- **受众**：项目负责人审阅 & `GLM-5.3-Flash` 实现依据

---

## 1. 核心架构与产品取舍（关键决策记录）

在进入实现前，先锁定 5 个会决定整站成本、体验和可维护性的关键取舍：

### 取舍 1：超分引擎选型——采用「纯开源浏览器端双引擎（Real-ESRGAN ONNX + Pica）」，不手写像素算法

经对比 GitHub 主流浏览器超分开源项目与协议（`onnxruntime-web` + Real-ESRGAN ONNX、`@huggingface/transformers` + Swin2SR、`UpscalerJS`、`@websr/websr`、`xororz/web-realesrgan`、`nodeca/pica`），最终选定**零手写算法、商用协议干净、$0 服务器成本**的开源双引擎方案：

| 引擎模式 | 底层开源方案与协议 | 适用场景与特点 |
| --- | --- | --- |
| **AI Super-Resolution（默认主模式）** | **`onnxruntime-web`（MIT）** + 官方 **`realesr-general-x4v3` ONNX**（源自 `xinntao/Real-ESRGAN` v0.2.5.0，**BSD-3-Clause**；FP16 仅 2.33 MB / FP32 仅 4.64 MB） | 真正的神经网络超分，可去除模糊、噪点与 JPEG 压缩块并重建逼真纹理；优先调用浏览器 **WebGPU**（512²→2048² 约 0.7–0.8s），不支持时自动降级 **WASM**；采用重叠分片（tile + padding）防止显存溢出，支持实时进度条与中途取消；模型自托管于 `app/public/models/realesrgan/`，按需加载并浏览器缓存 |
| **Fast Enhance（极速模式）** | **`nodeca/pica`（MIT）**（内置 Lanczos-3 + Unsharp Mask + Web Worker） | 零模型加载等待、毫秒级完成；适合超大原图（如 2K→4K/8K）或 10 张图极速批量处理 |

**否决其他备选的依据**：
- `xororz/web-realesrgan` 为 **GPL-2.0** 传染性协议，不适合商业站直接复用代码；
- `@websr/websr` 仅 `0.1.1`，作者在 README 明确标注尚不适合生产；
- `@huggingface/transformers` + `Xenova/swin2SR` 轻量模型仍达 ~43.6 MB 且强依赖外部 HF CDN；
- `UpscalerJS v1` 强绑较老的 `@tensorflow/tfjs ~4.11` 与 `wireit`，且默认从 unpkg 拉权重；
- 云端 AI API（Replicate/Fal）会产生每张图真实 GPU 成本，与 `free-open+ads` 不匹配，留作 v2 可选付费扩展口（第 5 节）。

**诚实原则（硬性约束）**：
- 全站如实标注为 **Free AI Image Upscaler Online**（AI 模式基于开源 Real-ESRGAN v3 在本地浏览器运行；Fast 模式基于 Lanczos-3 极速重采样），图片全程不上传服务器，不虚报 16K，明确展示 `8192px / 33.5MP` 浏览器安全上限。
- 首页 6 组前后对比示例图，全部基于 **CC0 / Public Domain 真实摄影或中性高细节画面**，并由**同一份 `realesr-general-x4v3` ONNX 模型**对低清 `before` 图实跑 `4×` 生成 `after` 图，保证所见即所得。

### 取舍 2：产品范围——「单工具做深」而非「25 工具导航空壳」

- **保留并做深**：
  1. **Single 模式**：拖拽/点击/剪贴板粘贴（`Ctrl+V` / `Cmd+V`）/ 一键试用示例图 → 选择倍率（`2×` / `4×` / `HD 1080p` / `4K UHD`）、场景预设（`General` / `Portrait` / `Artwork & Anime` / `Text & Graphics`）、导出格式（`PNG` / `JPG` / `WEBP`）与画质滑块（JPG/WEBP） → 毫秒~秒级处理 → 交互式前后对比滑块 + 局部放大镜（`1× / 2× / 4×`）+ 尺寸/体积数据对比 + 一键下载。
  2. **Batch 模式（免费开放）**：支持一次添加最多 **10 张**图片，统一设置倍率/预设/格式，队列顺序在 Web Worker 中处理（显示单张与总进度、支持中途取消、单张对比预览与下载、以及 **Download All as ZIP**）。
- **明确不做（首版裁剪）**：不建 AI 视频增强、图片换色、老照片上色、文字编辑等无关子站入口；不放顶部导流横幅；不强制注册登录。

### 取舍 3：商业模式与 `/pricing` 处理

- 遵循 `.shipsolo/INDEX.md` 的 `free-open+ads` 预设：
  - **首页导航不放误导性的付费 Pricing 链接**（导航精简为：`Upscaler` / `Use Cases` / `How It Works` / `FAQ`）。
  - **处理模板已有的 `/pricing` 路由**：删除模板自带的 Demo 付费套餐（Starter $9 / Pro $29 / Enterprise $99，避免与“免费开放”口径冲突），改写为诚实的 **Free & Open Access** 说明页（清晰列出当前免费能力范围、单次/批量上限、浏览器本地隐私说明，以及仅通过非侵入式广告维持运营的说明）。
  - **广告接线**：直接复用模板 `RootLayout` 已挂载的 `<Ads />` + `<ConsentProvider>` + `/ads.txt`；未配置 `adsense_code` 时页面**不渲染任何灰色空占位广告框**，确保视觉干净。

### 取舍 4：性能与内存保护边界（防止浏览器标签页崩溃）

浏览器 Canvas 在不同设备上存在最大尺寸限制（移动端通常约 16MP–33MP，单边 4096–8192px）：
- **输入限制**：支持 `image/jpeg`、`image/png`、`image/webp`、`image/bmp`、`image/gif`（不虚报未实现的 HEIC）；单文件上限 **20 MB**；Batch 单批最多 **10 张**。
- **输出安全上限**：
  - 桌面端输出单边上限 **`8192px`**，总像素上限 **`33,554,432`（约 33.5 MP，覆盖 4K 与 8K 常用宽屏）**；
  - 若原图 × 选中倍率超出安全上限，引擎**自动等比钳制到上限**，并在界面明确展示实际输出尺寸与提示（例如：`Capped at 8192px max edge for browser memory stability`），绝不静默截断或崩溃。
- **可中断与防内存泄漏**：全部像素计算放入 **Web Worker**（主线程 60fps 丝滑无卡顿）；支持 `Cancel` 取消；切换图片或移除队列项时及时释放 `URL.createObjectURL`。

### 取舍 5：模板底座边界

- **直接复用不改**：`src/core/auth/`、`src/core/db/`、`src/core/payment/`、`src/modules/` 基础模块、`/sign-in`、`/sign-up`、`/settings`、`/admin`、`<Ads />`、`<ConsentProvider>`。
- **业务重写**：`src/blocks/*`、`src/app/[locale]/page.tsx`、`src/app/[locale]/pricing/page.tsx`、`src/config/locale/messages/{en,zh}/landing.json`（及必要 `common.json` 键）、`src/content/pages/*.mdx` 法律文案、`public/` 品牌与示例资源。
- **定点修复**：`src/app/[locale]/not-found.tsx` 修复缺失资源 500 问题。

---

## 2. 开源双引擎接线规范（实现契约）

核心封装位于 `app/src/lib/upscaler/`（不手写重采样/降噪/锐化像素算法）：

1. **AI 超分引擎（`ai-engine.ts`，默认）**：
   - 使用 `onnxruntime-web`（客户端动态导入 `onnxruntime-web/webgpu`，避免进入 SSR/Worker 服务端包）；
   - 自托管权重位于 `app/public/models/realesrgan/`：
     - 检测到 WebGPU 可用时加载 `model_fp16.onnx`（2.33 MB，`executionProviders: ['webgpu']`）；
     - 不可用或初始化失败时自动回退至 `model.onnx`（4.64 MB，`executionProviders: ['wasm']`），并在结果中返回实际执行后端（`webgpu` / `wasm`）；
   - 内存缓存已初始化的 `InferenceSession`，避免重复下载与重建；
   - **重叠分片推理（Tiling）**：按后端采用合理分片尺寸（WebGPU 默认 `192px`、WASM 默认 `128px`，重叠 `16px`），每片之间让出主线程/事件循环并检查 `AbortSignal`，实时汇报进度（`loading_model` → `upscaling` → `resizing` → `encoding`）；
   - **透明通道保真**：检测原图是否存在透明像素；存在时用 `pica` 独立放大 Alpha 通道并与前景边缘扩边后的 RGB 合成，避免透明边出现黑框；
   - **目标倍率精准输出**：Real-ESRGAN 原生输出 `4×`；当用户选择 `2×`、`HD 1080p`、`4K UHD` 或触发上限钳制时，按官方 `--outscale` 做法用 `pica` 将 `4×` AI 结果高质量缩放到精确目标尺寸；
   - **超大图保护**：在 AI 模式下，若原图本身长边超过 `2048px`，给出清晰提示（告知 AI 推理耗时较长或一键切换 Fast 模式），并严格执行 `8192px / 33.5MP` 最终输出上限。
2. **极速模式引擎（`fast-engine.ts`）**：
   - 直接调用 `pica`（MIT）进行高质量 Lanczos-3 重采样 + 轻度 Unsharp Mask（`unsharpAmount: 80, unsharpRadius: 0.6, unsharpThreshold: 2`），毫秒级完成，零模型加载；
3. **倍率与目标尺寸模式（`dimensions.ts`）**：
   - `2x`（默认）：宽、高各 ×2
   - `4x`：宽、高各 ×4
   - `hd`：将长边放大至 `1920px`（若原图已 ≥ 1920px 则保持原尺寸并标注提示）
   - `4k`：将长边放大至 `3840px`（若原图已 ≥ 3840px 则保持原尺寸并标注提示）
   - 安全上限：单边不超过 `8192px`，总像素不超过 `33,554,432`，超出自动等比钳制并明确告知。

---

## 3. 页面信息架构与用户主路径

### 3.1 公开首页（`/[locale]`）模块顺序

1. **精简顶部导航（Header）**：Logo + 品牌名（读取 `envConfigs.app_name`）、锚点导航（`Upscaler` / `Use Cases` / `How It Works` / `FAQ`）、语言切换（`en` / `zh`）、明暗切换、主操作按钮（`Start Upscaling` 平滑定位到 `#workbench`）。
2. **首屏交互工作台（Hero + Workbench，`#workbench`）**：
   - 简洁 H1 + 1 句核心价值说明（聚焦免费、免登录、本地隐私、无水印、单图/批量）。
   - **左右分栏核心区**（桌面双栏，移动端垂直堆叠，上传/操作区优先触达）：
     - **左栏（结果预览与示例对比区）**：
       - 未上传图片时：展示 6 个真实场景的前后对比滑块（`General`、`Portrait`、`Product`、`Scenery`、`Artwork`、`Text`），支持拖动滑块、键盘左右键微调、切换场景，并附**真实尺寸与引擎标签**（如 `320×240 → 1280×960 · 4× · Real-ESRGAN AI`）以及「Try this sample」快捷按钮（点击直接将该示例原图加载进工作台现场跑一遍！）。
       - 上传并放大完成后：原地切换为用户自己的图片前后对比滑块，顶部工具条提供 **`Split Compare` / `Zoom Loupe (1× / 2× / 4×)`** 切换、原始 vs 输出分辨率及文件大小对比、重新调整参数再处理、以及主 **Download** 按钮。
     - **右栏（控制与上传面板）**：
       - 模式切换 Tab：`Single` | `Batch (Up to 10)`（带 `Free` 标签，打破参考站的 VIP 限制）。
       - 参数控制区：引擎选择（`AI Super-Resolution` 默认 Real-ESRGAN v3 / `Fast Resample` 极速 Pica）、倍率/分辨率选择（`2×` / `4×` / `HD` / `4K`）、输出格式（`PNG` / `JPG` / `WEBP`）+ JPG/WEBP 质量滑块（`70%–100%`）。
       - 拖拽上传区（支持点击选择、拖拽、以及全局/聚焦粘贴图片），清晰标注支持格式与上限（`JPG, PNG, WebP, BMP, GIF · Max 20MB · Processed locally`）。
       - 处理态：实时进度条（阶段文案：`Loading AI Model` → `Decoding` → `AI Upscaling (Tile X/Y)` → `Resizing` → `Encoding`）+ `Cancel` 按钮。
       - Batch 模式队列：展示每张缩略图、原尺寸→目标尺寸、状态徽章、单张预览/下载/移除，以及底部 **`Upscale All`** 与 **`Download All (.zip)`**。
3. **场景能力深度展示（`#use-cases`，交替图文对比卡）**：4 个核心真实场景（模糊/压缩旧图修复、电商商品图与 Logo 放大、人像自然清晰化、插画/数字作品与文档文字锐化），配真实生成的前后局部对比视觉。
4. **热门使用场景 6 宫格（Popular Ways to Use）**：打印海报、电商主图、动漫/壁纸、社交媒体、老照片数字化整理、截图/扫描件文字清晰化。
5. **4 步使用流程（`#how-it-works`）**：01 Upload or Paste → 02 Pick Scale & Preset → 03 Instant Browser Upscaling → 04 Compare & Download。
6. **核心优势 6 宫格（Why Choose）**：100% Free & No Sign-up、On-Device Privacy（图片永不上传服务器）、No Watermark、Single & Batch ZIP Free、Edge-Adaptive Clarity、Works on Any Modern Browser。
7. **常见问题手风琴（`#faq`）**：10 个直击访客真实顾虑的问答（完全免费？是否上传图片？和普通拉大有什么区别？最大支持多大分辨率？为何选 2× vs 4×？如何批量放大？支持哪些格式？为什么选择 PNG/JPG/WebP？支持手机浏览器吗？会不会加水印？）。
8. **结尾行动区（CTA）**：简洁引导回到 `#workbench` 上传体验。
9. **页脚（Footer）**：品牌简介、工具锚点、免费说明（`/pricing`）、法律链接（`/privacy-policy`、`/terms-of-service`、`/cookie-policy`、Cookie Settings），**不留 Template 原有的 GitHub/Docs/Admin 占位外链**。

### 3.2 其余页面处理

- **`/[locale]/pricing`**：改为 `Free & Open Access` 透明说明页（说明免费边界、批量上限、隐私与广告支持，附「Open Upscaler」主按钮），与首页口径 100% 一致。
- **法律页（`privacy-policy`、`terms-of-service`、`cookie-policy`，en + zh）**：如实披露图片在用户浏览器本地处理不上传服务器；说明登录/设置功能（若使用）与 AdSense/Cookie 同意机制。
- **SEO 与技术路由**：
  - `app/src/app/robots.ts` 与 `app/src/app/sitemap.ts`（覆盖首页、`/zh`、`/pricing`、法律页）；
  - 首页与 `/pricing` 完整 `generateMetadata`（title、description、canonical、OG、Twitter、hrefLang）；
  - 首页注入合法的 `WebApplication` 与 `FAQPage` JSON-LD（字段严格对应页面可见内容，不编造评分/评论数）。

---

## 4. 验收标准（总控关键审查口径）

交付前须全部满足以下可观察条件：

1. **构建与静态检查**：`cd app && pnpm build`（Cloudflare Workers 生产构建）与 `pnpm lint` 全部通过；引擎核心单元测试全部通过。
2. **真实像素处理验证**：
   - 上传 1 张实图分别跑 `2×` 与 `4×`、不同格式（`PNG` / `JPG` / `WEBP`）与预设，下载文件为真实有效图片且像素尺寸严格符合目标（超大输入正确触发 8192px 安全钳制并提示）；
   - Batch 模式上传 ≥2 张图全部处理成功，可单张查看对比并成功导出可用 `.zip` 压缩包；
   - 点击示例「Try this sample」可端到端跑完真实处理流程。
3. **视觉与交互审查**：
   - 桌面（`1280×800`）首屏内即可看到完整标题、前后对比区与上传按钮，无顶部垃圾横幅；
   - 移动端（`390×844`）无横向溢出、滑块触控/拖动顺滑、按钮可点；
   - 明暗模式（Light / Dark）对比度清晰无断层；
   - `en` 与 `zh` 语言切换完整，无未翻译 key 或占位文案（无“ShipAny Next”残留）。
4. **一致性与边界审查**：
   - 无虚构价格/VIP 墙/16K 虚假承诺/假评分；
   - 访问不存在的静态资源（如 `/nonexistent.png`）返回 404 而非 500（`not-found.tsx` 修复生效）；
   - 浏览器控制台无报错、无 404 静态资源。

---

## 5. 后续云端 AI 升级预留说明（v2 可选，本轮不实现）

若未来站点跑出稳定搜索流量，希望增加「云端生成式 AI 超分（如 Fal `fal-ai/clarity-upscaler` 或 Replicate `nightmareai/real-esrgan`）」作为高阶能力：
- 可直接在 `app/src/modules/upscale/service.ts` 复用模板现成的 `src/core/ai/fal.ts` 或 `replicate.ts` + `src/modules/ai-tasks/service.ts` + `src/modules/credits/service.ts`；
- 前端工作台仅需在引擎切换处增加一个「Cloud AI (HD Restore)」选项，不推翻现有页面与本地引擎架构。
