# ImageUpscaler 视觉、交互与首页内容设计规格（Design Spec）

- **版本**：v1.0（2026-12-08）
- **基准**：`docs/shipsolo/02-product/prd.md`、`app/AGENTS.md`、参考站 `https://imgupscaler.ai/`
- **设计定位**：**Precision Optical Studio（精密光学暗房 / 工作室实用风）**

---

## 1. 审美方向与视觉系统（相对模板与参考站的取舍）

- **为什么改掉模板默认主题**：模板默认是偏复古杂志感的暖米色 + 衬线体（`Libre Baskerville`），适合博客/内容站，但对「图片高清放大 / 锐化像素」这类光学与视觉工具显得不够锐利、不够专业。
- **为什么不照搬 `imgupscaler.ai` 的荧光蓝绿**：参考站的天蓝渐变字 + 大面积青色边框略显常规 AI 工具站套路，且顶部双横幅制造了强烈广告压迫感。
- **本项目的 Precision Optical Studio 风格**：
  - **画布气质**：高纯净冷白工作室底色 + 细腻 1px 光学描边 + 清晰的深石板墨色文字，深色模式下切换为暗房深炭灰（`oklch(0.145 0.008 255)`），让用户上传的图片色彩在画面中成为绝对主角，不被花哨背景干扰判断画质。
  - **主强调色（Optical Cobalt）**：克制、高辨识度的光学钴蓝（亮色 `oklch(0.51 0.19 258)`，暗色 `oklch(0.67 0.17 255)`），辅以极清透的冰蓝高光（`oklch(0.95 0.025 245)`）用于拖放高亮与选中态。
  - **字体层次**：
    - 界面与大标题使用干净现代的几何无衬线体（`Inter`，标题收紧字距 `tracking-tight`、`font-semibold`/`font-bold`，告别暖复古斜体衬线）；
    - 分辨率、倍率、体积、进度百分比统一使用 `font-mono tabular-nums`（如 `640 × 480 → 2560 × 1920`），赋予图像工具的精密可信感。
  - **圆角与阴影**：大容器 `rounded-2xl`、控件与按钮 `rounded-xl` / `rounded-lg`、极轻克制的弥散阴影（`shadow-sm` / `shadow-md`），不做重玻璃拟态或廉价霓虹发光。

### 色彩 Token（写入 `app/src/app/globals.css`）

```css
:root {
  --background: oklch(0.988 0.003 250);
  --foreground: oklch(0.19 0.015 255);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.19 0.015 255);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.19 0.015 255);
  --primary: oklch(0.51 0.19 258);
  --primary-foreground: oklch(0.99 0 0);
  --secondary: oklch(0.952 0.01 250);
  --secondary-foreground: oklch(0.24 0.018 255);
  --muted: oklch(0.956 0.006 250);
  --muted-foreground: oklch(0.49 0.015 255);
  --accent: oklch(0.942 0.024 248);
  --accent-foreground: oklch(0.32 0.09 258);
  --destructive: oklch(0.577 0.245 27.325);
  --destructive-foreground: oklch(0.99 0 0);
  --border: oklch(0.905 0.008 250);
  --input: oklch(0.905 0.008 250);
  --ring: oklch(0.55 0.17 258);
  --radius: 0.75rem;
}

.dark {
  --background: oklch(0.145 0.01 258);
  --foreground: oklch(0.965 0.004 250);
  --card: oklch(0.185 0.012 258);
  --card-foreground: oklch(0.965 0.004 250);
  --popover: oklch(0.185 0.012 258);
  --popover-foreground: oklch(0.965 0.004 250);
  --primary: oklch(0.67 0.17 255);
  --primary-foreground: oklch(0.14 0.015 258);
  --secondary: oklch(0.24 0.014 258);
  --secondary-foreground: oklch(0.96 0.004 250);
  --muted: oklch(0.23 0.012 258);
  --muted-foreground: oklch(0.71 0.012 255);
  --accent: oklch(0.26 0.04 256);
  --accent-foreground: oklch(0.86 0.08 250);
  --border: oklch(0.285 0.014 258);
  --input: oklch(0.285 0.014 258);
  --ring: oklch(0.67 0.17 255);
}
```

### 品牌图标（`app/public/logo.svg` 与 `app/public/favicon.svg`）

- 简洁几何光学取景框 + 向右上角扩展的清晰像素箭头组合，采用钴蓝渐变，小尺寸（16px/32px）清晰可辨。

---

## 2. 关键组件与首屏工作台布局规格

### 2.1 首屏比例目标（1280×800 桌面端）

- **Header**：`h-16`（64px），单行、无顶部横幅、吸顶半透明毛玻璃（`bg-background/85 backdrop-blur-md border-b`）。
- **Hero 标题区**：紧凑居中，`pt-8 pb-6`，H1 `text-3xl sm:text-5xl font-bold tracking-tight`，副标题限 2 行内（`max-w-2xl`），确保下方双栏工作台在 800px 视口高度内完整露出主体与上传按钮。
- **Hero 工作台容器（`max-w-6xl mx-auto`）**：
  - 桌面端 12 栏网格：**左 7 栏（预览/对比画布） + 右 5 栏（参数与上传控制面板）**，间距 `gap-6`，等高对齐；
  - 移动端（`< lg`）：**控制与上传区在最上方或紧贴紧凑对比图下方**，避免用户滑很久才看到上传按钮（建议移动端：精简标题 → 上传与参数卡 → 交互对比预览区，或上传按钮置于首屏上方、示例切换紧随其后）。

### 2.2 交互式前后对比组件（`BeforeAfterSlider`）

- **视觉结构**：
  - 固定比例容器（默认 `aspect-[4/3]` 或自适应最大高度 `max-h-[460px]`，棋盘格浅灰透明底纹用于透明 PNG 预览）；
  - 底层为 `After`（清晰放大结果），上层用 `clip-path: inset(0 ${100 - pos}% 0 0)` 裁切展示 `Before`（注意**不要用改变图片 width 挤压变形**，两张图必须严格同尺寸叠放对齐！）；
  - 分割线：`w-0.5 bg-white/95 shadow`，中央圆形手柄 `size-10 rounded-full bg-white text-slate-900 shadow-lg ring-2 ring-primary/20`，内含左右双向箭头图标；
  - 左上角 `Before`、右上角 `After` 半透明深色圆角徽章（`bg-black/65 text-white backdrop-blur-sm`），靠近分割线时自然保留可读性；
  - **无障碍与多端操作**：支持鼠标拖拽、点击跳转、触控拖拽（`pointer` 事件 + `touch-action: none`），并提供 `<input type="range" aria-label="..." />` 覆盖/同步，支持键盘左右方向键微调！
- **Zoom Loupe（结果放大检视模式）**：
  - 用户处理完自己的图片后，可在对比区顶部工具栏切换 `Split` / `2× Zoom` / `4× Zoom`（并排或同步平移局部 1:1 像素细节对比），让用户真正看清锐化与去锯齿提升。

### 2.3 控制与上传面板规格

- **顶部模式切换**：分段式 Tabs：`Single Image` | `Batch (Up to 10)`（带小号 `Free` 徽章，无 VIP 锁）。
- **参数面板（紧凑不拥挤）**：
  1. **Engine Mode**（对应参考站的模型选择卡位置）：两枚清晰选项卡片：
     - `AI Super-Resolution`（默认，标注 `Real-ESRGAN v3 · Local AI`，首次自动加载 ~2.4–4.6MB 模型并缓存）
     - `Fast Resample`（标注 `Instant · Best for Large & Batch`，基于 `pica` 毫秒级处理）
  2. **Scale**：4 枚清晰按钮 `2×`（默认）、`4×`、`HD 1080p`、`4K UHD`。
  3. **Output Format**：`PNG` / `JPG` / `WEBP` 分段按钮；选中 `JPG` 或 `WEBP` 时顺滑展开 `Quality` 滑块（`70%–100%`，默认 `92%`）。
- **上传交互**：
  - 虚线边框上传区（拖入文件时边框变为 `border-primary bg-accent/60`）；
  - 明确主按钮 **`Upload Image`**（或 Batch 下 **`Select Images`**）+ 辅助提示 `Drop files, browse, or paste (Ctrl/Cmd+V)`；
  - 底部 3 个简洁事实信任项（不重复造句）：`100% Free` · `No Watermark` · `Runs Locally in Browser`。
- **处理结果态（Single）**：
  - 显示清晰对比指标条：`640×480 (142 KB)` → `2560×1920 (894 KB)` + 耗时（如 `0.8s`）+ 预设标签；
  - 若触发 `8192px` 安全上限，展示温和信息提示条解释原因；
  - 操作按钮：**主按钮 `Download PNG/JPG/WEBP`**、次按钮 `Re-run with New Settings`、`Upload Another`。
- **Batch 队列态**：
  - 列表项显示缩略图、文件名、尺寸变化、单张进度条/状态（Pending / Processing / Done / Error）、以及快捷图标按钮（`Preview` 切入左侧对比、`Download`、`Remove`）；
  - 底部固定操作栏：`Upscale All (N)`（处理中切换为 `Cancel`）与 `Download All (.zip)`。

---

## 3. 首页下游内容区块规格（兼顾决策与 SEO）

全部沿用同一设计语言（统一容器 `max-w-6xl`、统一区块上下留白 `py-16 sm:py-24`、交替浅灰底色 `bg-muted/35` 建立节奏感）：

1. **核心场景深度展示（4 组交替图文对比，`#use-cases`）**：
   - 01 Fix Pixelated & Low-Resolution Photos（小图/压缩模糊图清晰化）
   - 02 Crisp Product Photos, Logos & E-Commerce Assets（电商商品图、图标与品牌素材）
   - 03 Natural Portrait & Face Clarity（人像与皮肤平滑保真）
   - 04 Sharper Screenshots, Documents & Digital Artwork（截图文字与动漫/插画线条）
   - 每组右侧/左侧使用真实的本地前后对比图卡片（含 Before/After 标识与真实放大倍率注释，不放无意义的空白图标框）。
2. **6 大热门用途卡片网格（Popular Ways to Use）**：3 列 × 2 行，使用 `lucide-react` 精简线性图标 + 简洁具体文案（Print & Posters / E-Commerce Listings / Digital Art & Wallpapers / Social Media Posts / Family Photo Archives / Screenshots & Scans）。
3. **4 步操作说明（`#how-it-works`）**：4 列卡片，等宽编号 `01`–`04`（`font-mono text-primary`），精准对应真实工作台流程。
4. **为什么选择（Why Choose）**：6 张价值卡，突出本产品相对云端付费站的真实差异化优势（完全免费免登录、本地浏览器隐私处理、免费批量 + ZIP、无水印、可定制格式与画质、抗振铃边缘自适应算法）。
5. **常见问题（`#faq`）**：10 个手风琴项，单列 `max-w-3xl`，直接回答用户疑虑。
6. **底部转化区（CTA）**：极简高亮卡片，主按钮平滑滚动回到 `#workbench` 并聚焦上传区。

---

## 4. 示例素材规范（6 组 CC0 真实摄影与真 AI 对比样本）

在 `app/public/samples/` 下提供 6 组本地静态演示样本（每组 1 张低清原图 `*-before.jpg`/`png` 与 1 张由**本项目同一份 `realesr-general-x4v3` ONNX 模型**实跑 `4×` 生成的 `*-after.webp`），并通过脚本 `app/scripts/generate-samples.ts` 完整记录来源与可复现流程：

- `general`：CC0 真实城市建筑摄影（`Chateau Frontenac at dusk in Quebec City`）
- `portrait`：CC0 真实人像摄影（`Laughing woman in jean jacket`）
- `product`：CC0 真实静物/产品摄影（`Headphones on a loudspeaker` 或 `Café e bolachas`）
- `scenery`：CC0 真实雪山湖泊摄影（`Boat on Lake Louise` 或 `Austrian mountains over a lake`）
- `artwork`：Public Domain 高细节水彩植物插画（`Pomological Watercolor POM00006520`）
- `text`：中性真实的 UI/发票排印截图（无任何虚构基准数据或产品跑分，字号清晰、降采样后肉眼可见模糊、经 Real-ESRGAN 4× 显著锐利可读）

**视觉与体积要求**：
- 低清 `before` 尺寸约 `320×240`（`4:3` 裁剪并做轻微现实压缩），`after` 由真实 `model.onnx` 实跑 `4×` 输出 `1280×960`；
- 静态展示图保存为高画质 WebP（单张控制在 100–250KB 左右），兼顾高清画质与首屏极速加载；
- 严禁出现简陋几何剪贴画或虚构的跑分文案。

---

## 5. 复用矩阵（遵循 `app/TEMPLATE-REUSE.md`）

| 路径 / 模块 | 处理方式 | 说明 |
| --- | --- | --- |
| `src/components/ui/*` | **直接复用** | 沿用 shadcn v4 组件（注意 Base Nova 无 `asChild`） |
| `src/components/site-header.tsx` | **局部适配** | 保留导航/语言/主题/登录态底座，允许传入自定义右侧主 CTA（替换默认跳转 `/settings`）与品牌图标，字体由衬线斜体改为现代无衬线 |
| `src/components/site-footer.tsx` | **直接复用** | 通过 `src/blocks/footer.tsx` 注入真实工具站列与法律链接 |
| `src/blocks/*` & `src/app/[locale]/page.tsx` | **全面重写** | 替换为 ImageUpscaler 全部业务区块 |
| `src/app/[locale]/pricing/page.tsx` | **重写内容** | 改为诚实的 `Free & Open Access` 说明页，移除 Demo 假套餐 |
| `src/app/[locale]/not-found.tsx` | **定点修复** | 避免非 provider 环境下客户端 `Link` 触发 `IntlContext` 500 |
| `src/content/pages/*.mdx` | **更新文案** | 同步本地浏览器处理、无上传、AdSense 同意门控事实 |
| `src/core/*`, `src/modules/*`, `/admin`, `/settings`, `/(auth)` | **完全保留** | 不破坏模板既有基础模块 |
