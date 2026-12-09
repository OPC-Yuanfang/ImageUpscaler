# ImageUpscaler 一个月 SEO 计划（2026-12-09 → 2027-01-05）

- **制定日期**：2026-12-09
- **依据**：对标站 `https://imgupscaler.ai/` 的 `sitemap.xml` 实际抓取与 3 个内页抽样、10 组 SERP 检索、本站当前实现（`app/`）
- **执行分工**：总控（GLM-5.4）定计划、页单与验收；`GLM-5.3-Flash` 实现
- **本文定位**：第 1 周 10 个内页的页单与内容要点以本文为唯一依据，实现派工只引用、不另抄
- **未使用关键词工具**：搜索量未实测。各页优先级依据的是「SERP 上是否已有多家竞品为该词单独开页」+ 与本站真实能力的匹配度，上线后用 Search Console 实际查询词校正

---

## 1. 现状与对标事实

| 项 | 对标站 imgupscaler.ai | 本站现状 |
| --- | --- | --- |
| sitemap URL 总数 | 316 | 5（首页、`/pricing`、3 个法律页） |
| 英文页面 | 约 30 个工具页 + `/blogs/` + 15 篇博客 | 2 个内容页 |
| 多语言 | 17 种语言，占 271 个 URL（86%） | 仅英文（已确认只做英文） |
| 内页模板 | H1 + 首屏嵌入上传工具 + 900–1100 词正文（场景 H3、3 步教程、6 条优势、用户评价、10–18 题 FAQ），全站共用同一个工具组件，只换关键词 | 尚无内页 |
| 博客 | 2200–2500 词，榜单 + 对比表，无配图，自我推广很重 | 无公开博客路由（后台有文章管理，但未接前台） |

**对标站值得借鉴的**：内页 = 可用的工具 + 针对该意图的说明；批量处理、HD 转换、4K 这类「同一个工具的不同意图」各自有独立页面。

**对标站的问题，也是我们的机会**：
- 批量处理锁 VIP、首页挂 0 积分，却宣传「100% Free / No Sign-up」——我们批量 10 张免费。
- 内页放了 4–5 条署名用户好评，无法核实——我们不放。
- 云端处理——我们是浏览器本地处理，图片不上传。
- 博客无图——我们用引擎实跑的前后对比图。

**竞争格局（来自 SERP 检索）**：`ai image upscaler` 大词由 Canva、Adobe Firefly、Picsart、Pixelcut、iLoveIMG、Cloudinary、Topaz 占据；「浏览器本地跑 Real-ESRGAN、免登录」这个细分已有一批小站（Upscale.tools、FreeUpscaler.app、PicStudio、upscaler.online 等）。首月不碰大词，打已被验证有独立 SERP 的长尾。

---

## 2. 策略与关键取舍

1. **只做能力真实存在的页面。** 对标站的修复、上色、锐化、人脸增强、视频增强、16K 都没有对应能力，不开页。
2. **内页 = 预设好参数的同一个真实工具 + 针对该意图的独特内容。** 每个内页首屏就是可用的放大工作台（已选好引擎、倍率、格式、模式），下方内容只回答该意图的问题。不是只换关键词的空壳页。
3. **控制「门页（doorway）」风险。** 10 个页面共用一个工具，Google 可能判定为重复门页。约束：每页有独立的 H1、引言、5–6 个专属 H2、5–6 道专属 FAQ，正文不得出现跨页复用的长句（实现时加自动检查）；工具预设不同；互链用描述性锚文本。
4. **URL 用扁平根级 `/slug`**，与对标站和现有 `/pricing` 一致，不加 `/tools/` 前缀（总量 30 页以内不需要分层）。
5. **诚实口径延续到内页**：不写用户好评、用户数、评分、「best」类无法证实的最高级；Real-ESRGAN 页面直接写明模型来源、版本、权重校验值和开源协议——这本身是差异化。
6. **FAQ 富结果不作预期**：Google 自 2023 年 8 月起只对少数权威站点展示 FAQ 富结果，结构化数据照加（帮助理解页面），但不计入收益。

---

## 3. 第 1 周（12/09–12/15）：10 个内页

### 3.1 页单

标题为不含品牌后缀的核心标题，最终 `<title>` 由根布局模板追加 ` · ImageUpscaler`，总长控制在 60 字符内。

| # | URL | 核心 `<title>` | H1 | 工具预设 | 首屏样本 | 意图类型 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/hd-photo-converter` | HD Photo Converter — Free & Online | Free Online HD Photo Converter | AI · HD 1080p · PNG | general | 目标分辨率 |
| 2 | `/upscale-image-to-4k` | Upscale Image to 4K Online — Free AI | Upscale Image to 4K Online | AI · 4K UHD · PNG | scenery | 目标分辨率 |
| 3 | `/increase-image-resolution` | Increase Image Resolution Online | Increase Image Resolution Online | AI · 2× · PNG | portrait | 动作短语 |
| 4 | `/batch-image-upscaler` | Batch Image Upscaler — 10 at Once, Free | Batch Image Upscaler — Free, Up to 10 Images at Once | 批量模式 · AI · 4× · PNG | product | 使用模式 |
| 5 | `/real-esrgan-online` | Real-ESRGAN Online — Free, In-Browser | Real-ESRGAN Online — Free, In-Browser, No Upload | AI · 4× · PNG | general | 模型名 |
| 6 | `/jpeg-artifact-remover` | JPEG Artifact Remover — Clean Up JPGs | JPEG Artifact Remover — Fix Blocky, Compressed JPGs | AI · 2× · JPG（质量 92） | jpeg（新增） | 问题类型 |
| 7 | `/upscale-png` | PNG Upscaler — Transparency Preserved | PNG Image Upscaler — Transparent Backgrounds Preserved | AI · 4× · PNG | product | 文件格式 |
| 8 | `/ai-art-upscaler` | AI Art Upscaler — Midjourney, DALL·E, SD | Upscale AI-Generated Art to 4K | AI · 4K UHD · PNG | artwork | 来源类型 |
| 9 | `/anime-image-upscaler` | Anime Image Upscaler — Free & Online | Anime Image Upscaler — Clean Lines, Smooth Colors | AI · 4× · PNG | anime（尽量新增） | 内容类型 |
| 10 | `/upscale-product-photos` | Upscale Product Photos — Free AI | Upscale Product Photos for Your Store | AI · 4× · JPG（质量 92） | product | 场景 |

### 3.2 每页内容要点

每页结构：H1 + 一句定位 + 已预设的工作台 → 专属说明章节（H2）→ 真实样本前后对比 → 使用步骤 → 专属 FAQ → 相关工具内链。正文 800–1200 词。

**1. `/hd-photo-converter`**（次要词：convert photo to HD, low to high resolution photo converter, make photo HD）
- 专属内容：HD 到底是多少像素（720p 与 1080p 对照表）；什么情况 HD 够用、什么情况该上 4K；**原图长边已 ≥1920px 时 HD 模式的真实行为**（尺寸不变，只做画质增强）；适用场景（网页横幅、幻灯片、社交封面、头图、老网页图）。
- FAQ：HD 转换对照片做了什么 / 已经是 HD 的照片会怎样 / 会改变文件格式吗 / 为什么转换后比原图清晰 / HD 够不够打印 / 「转 HD」和「放大 4 倍」有什么区别。

**2. `/upscale-image-to-4k`**（4k image upscaler, convert image to 4k, make image 4k）
- 专属内容：4K 模式的真实含义（长边 3840px，保持宽高比）；常见输入尺寸 → 4K 输出与放大倍数对照表（如 640×360 为 6 倍、1280×720 为 3 倍、1920×1080 为 2 倍）；**「4K UHD」和「4×」不是一回事**；该选哪种导出格式与体积预期；输出上限 8192px / 33.5MP。
- FAQ：任意宽高比都能转 4K 吗 / 4K 和 4× 的区别 / 会增加真实细节吗（如实：重建合理细节，找不回原图没有的信息）/ 文件为什么这么大、选什么格式 / 能一次转多张吗（链到批量页）/ 需要好显卡吗（WebGPU 与 WASM 两种情况的耗时预期）。

**3. `/increase-image-resolution`**（image resolution enhancer, improve image resolution, change image resolution）
- 专属内容：分辨率的含义（像素尺寸 vs DPI/PPI，改 DPI 元数据不会增加细节）；按目标反推模式的选择表（2×、4×、HD、4K）；AI 提高分辨率的简要原理（链到 Real-ESRGAN 页）；做不到的事。
- FAQ：改 DPI 算提高分辨率吗 / 最多能提高多少（上限）/ 会损失画质吗 / 支持的格式与体积限制 / 真的不限次数且免费吗 / 为什么在浏览器里运行。

**4. `/batch-image-upscaler`**（bulk image upscaler, upscale multiple images online, batch upscale）
- 专属内容：批量队列的操作步骤；统一设置（整批共用倍率和格式，每张按自身尺寸放大）；AI 与 Fast Resample 在批量下的取舍与耗时预期；ZIP 导出；整批图片都不上传；限制（每批 10 张、单张 20MB）及如何处理更多；**其他站把批量放进付费墙，这里免费**（不点名）。
- FAQ：一次能放大多少张 / 批量真的免费吗 / 同一批图片尺寸必须一致吗 / 能混 JPG 和 PNG 吗 / 下载的是单个文件还是 ZIP / 一张失败会影响其他吗 / 一批要多久。

**5. `/real-esrgan-online`**（real esrgan web, realesrgan online free, real-esrgan no install）
- 专属内容：Real-ESRGAN 是什么（Wang 等，ICCVW 2021，附论文链接）；**本站运行的正是哪个模型**（`realesr-general-x4v3`，SRVGGNetCompact 约 120 万参数，官方 v0.2.5.0 权重，SHA-256 `8dc7edb9ac80ccdc30c3a5dca6616509367f05fbc184ad95b731f05bece96292`，BSD-3-Clause）；如何在浏览器里运行（ONNX Runtime Web、WebGPU、2.3MB FP16 模型、带重叠的分片）；与桌面版 `RealESRGAN_x4plus` 的差异及原因；开源协议与上游链接。
- FAQ：这是真正的 Real-ESRGAN 模型吗 / 用的是哪个模型 / 需要安装吗 / 为什么输出和 RealESRGAN_x4plus 不一样 / 没有 WebGPU 能用吗 / 模型和运行时是开源的吗。

**6. `/jpeg-artifact-remover`**（remove jpeg artifacts, fix jpeg artifacts online, deblock jpg）
- 专属内容：JPEG 伪影是什么（8×8 块状、蚊式噪声、色带、颜色渗出）及其成因（有损压缩、反复保存）；清理是在放大过程中完成的；**长边 ≥1920px 的图选 HD 模式可得到同尺寸的清理结果**；建议从压缩最少的副本开始；导出设置（JPG 质量滑块，或 PNG 避免二次压缩）；修不了的情况。
- FAQ：能不放大只清理伪影吗 / 再存成 JPG 会不会产生新伪影 / 压缩得很厉害的图能修吗 / 截图适用吗 / 照片会上传吗 / HEIC 怎么办（不支持，先转 JPG）。

**7. `/upscale-png`**（upscale png, png resolution increaser, enlarge png keep transparency）
- 专属内容：透明通道的处理方式（Alpha 单独放大后合成，不产生黑边）；PNG / JPG / WebP 导出对照表（透明、无损、体积）；图标、Logo、扁平图形何时应选 Fast Resample（AI 可能在平坦色块上编造纹理）；PNG 无损导致体积大时的替代方案。
- FAQ：透明背景会保留吗 / 透明 PNG 能转 JPG 吗（不能，JPG 无透明通道，会铺白底）/ 放大后的 PNG 为什么这么大 / 适合 Logo 和图标吗（如实建议）/ 支持 APNG 动图吗（只处理静态首帧，需实现时核实）/ 最大支持多大。

**8. `/ai-art-upscaler`**（midjourney upscaler, upscale ai generated image, stable diffusion upscale online, flux upscaler）
- 专属内容：AI 生成图为什么通常只有 1000px 左右（用「通常」表述，不写会过时的具体数值）；生成器输出 → 4K 的倍数对照表；放大 AI 艺术图的建议（能让线条更实，**修不了手和脸的结构问题**；别反复放大）；与生成器内置放大器的区别。
- FAQ：能放大 Midjourney 图吗 / 会改变画风吗 / 能修手和脸吗 / 和生成器自带的放大有什么不同 / 我的 AI 图会上传吗 / Flux、Stable Diffusion 的输出能用吗。

**9. `/anime-image-upscaler`**（anime upscaler, upscale anime image online, manga upscaler, anime wallpaper 4k）
- 专属内容：动漫图为什么不同（平涂色块、硬边线稿）；本页使用 Real-ESRGAN 通用模型的效果与局限（如实说明没有专用动漫模型）；手机、桌面壁纸分辨率对照表（1080×1920、1440×2560、3840×2160）与对应模式；漫画页与黑白图的适用性；线稿导出建议用 PNG。
- FAQ：漫画页和黑白图能用吗 / 线稿会保持锐利还是变糊 / 能做 4K 动漫壁纸吗 / 会加原图没有的细节吗 / 免费且没有次数限制吗 / 支持视频和 GIF 吗（只支持静态图）。

**10. `/upscale-product-photos`**（product photo upscaler, ecommerce image upscaler, amazon product image upscaler, shopify image upscaler）
- 专属内容：平台为什么要大图（缩放查看）；**主流平台图片尺寸要求表，逐条对照官方文档并附来源链接，核不到的不写**；商品图推荐设置（AI · 4× · JPG 92）；整目录分批处理（每批 10 张，ZIP 下载）；不要期待的事（不改打光、不抠图、不生成新角度）。
- FAQ：商品图应该多大 / 能处理整个目录吗 / 颜色会变吗 / 会去掉背景吗 / 放大能提升 listing 排名吗（如实：不能保证）/ 可以放大不是我拍的照片吗（只处理有权使用的图片）。

### 3.3 内链

- 首页「Popular ways to use」6 张卡片改为指向相关内页的链接；`#use-cases` 4 组对比的「Try it yourself」指向对应内页。
- 页脚新增工具列，列出全部 10 个内页（全站每页一步可达）。
- 每个内页：「相关工具」3–4 个 + 正文中 2–3 处描述性锚文本内链 + 面包屑（Home › 当前页）。

### 3.4 技术 SEO 修正（随第 1 周一起做）

| 问题 | 现状 | 修正 |
| --- | --- | --- |
| sitemap 的 `lastmod` 恒为当前时间 | `sitemap.ts` 用 `new Date()`，每次抓取都变 | 每个页面写固定更新日期；恒定不变的 `lastmod` 会让 Google 不再采信 |
| sitemap 只有 5 个 URL | 手写数组 | 由页单登记表生成，新增页面自动进 sitemap |
| 分享图不规范 | 现用 1280×960 的样本图充当 OG 图 | 生成 1200×630 的首页与各内页 OG 图 |
| 首页卡片无内链 | 「Popular ways to use」是纯卡片 | 见 3.3 |

### 3.5 与内页并行的两件事

- **Search Console、Bing Webmaster 验证站点并提交现有 sitemap**：站点已上线，不必等内页做完，先让搜索引擎开始抓取现有 5 个 URL；内页发布后它们会随 sitemap 自动被发现。需要你本人在平台侧验证站点所有权。
- **内页完成后发布到生产**：需要发布授权。未发布前，新页面只存在于本地，不会出现在线上 sitemap 里。

---

## 4. 第 2–4 周排期

| 周 | 日期 | 交付 | 依赖 / 说明 |
| --- | --- | --- | --- |
| 第 2 周 | 12/16–12/22 | ① 博客第一批 6 篇 + `/blog` 索引页 ② 再上 2 个内页：`/super-resolution`（原理解释 + 工具）、`/upscale-image-for-print`（打印尺寸/PPI 表）③ 查看 Search Console：内页是否被抓取、出现了哪些查询词 ④ 内链与标题描述复核 | 博客机制需在派工前确认（见下） |
| 第 3 周 | 12/23–12/29 | ① 按 Search Console 首批查询词调整标题、描述 ② 评估动漫专用模型 `realesr-animevideov3`（约 2.4MB，同为 BSD-3），效果验证通过才接入并更新动漫页 ③ 博客第二批 4–6 篇（带本站实测数据的对比文）④ 第 3 批内页候选评估（见下） | 圣诞周，站内工作为主 |
| 第 4 周 | 12/30–01/05 | ① 收录复盘：已提交、已抓取、已收录分别统计，未收录原因 ② 内容过薄或重复的页面合并或 `noindex` ③ 内链与锚文本优化 ④ 页面体验检查（LCP、CLS、INP）⑤ 月度复盘与第二个月清单 | 新站通常 4–8 周才开始有稳定展现，第 4 周以收录与问题修正为主 |

**博客机制**：后台已有文章管理（`/admin/posts`），但没有前台路由。建议复用后台并补公开路由，之后发文不用重新部署；若内容格式不满足 SEO 渲染需求，再退回静态内容文件。第 2 周派工前确认。

**博客选题（第 2 周 6 篇）**：How to Upscale an Image Without Losing Quality（支柱文，链到全部内页）· How to Make a Picture HD · Upscaling Images for Print: A Pixel & PPI Chart · JPEG Artifacts Explained · Real-ESRGAN vs. Bicubic vs. Lanczos: A Visual Comparison · Why Browser-Based Upscaling Is More Private (and When It Isn't Enough)。每篇 1200–1800 词，配引擎实跑对比图，不复刻对标站的榜单体。

**第 3 批内页候选（先验证能力再开页）**：`/upscale-old-photos`（扫描旧照）· `/upscale-screenshot`（需先测 Fast Resample 在文字/UI 图上的效果，不达标就不开）· `/webp-upscaler` · `/upscale-image-2x`。

---

## 5. 指标

站点已上线（2026-12-09 实测 `https://imageupscaler.dev` 首页返回 200，sitemap 5 个 URL），指标从上线日起算。

| 时间点 | 指标 | 目标 |
| --- | --- | --- |
| 第 1 周末 | sitemap 可索引 URL | 5 → 15 |
| 第 2 周末 | sitemap 可索引 URL | ≥ 23 |
| 第 3 周末 | sitemap 可索引 URL | ≥ 27 |
| 上线后第 30 天 | 已提交 URL 的收录率 | ≥ 70% |
| 上线后第 30 天 | 有展现的页面数 / 查询词数 | ≥ 10 页 / ≥ 20 个词 |
| 全程 | 点击 | 只记录，不设目标；新域名首月不承诺流量 |

---

## 6. 风险与依赖

1. **站点已上线，但新内页要发布后才算数**：`https://imageupscaler.dev` 已可访问。10 个内页做完后需要一次生产发布才会进入线上 sitemap；Search Console、Bing 的验证与提交需要你本人在平台侧操作。
2. **门页风险**：见第 2 节第 3 条。上线后若出现「已抓取但未编入索引」，优先合并同类页而不是继续加页。
3. **新域名无外链**：收录可能慢。外链与渠道发布属于对外动作，需要单独授权，未列入本计划的自动执行范围。
4. **动漫页与 AI 艺术页用的是通用模型**：文案已如实说明；第 3 周评估专用模型后再决定是否加强表述。
5. **节假日**：第 3–4 周跨圣诞和新年，站外沟通与反馈会变慢，已把站内工作排在这两周。

---

## 7. 来源

- 对标站 `sitemap.xml`（2026-12-09 抓取，316 个 URL）、`/hd-photo-converter/`、`/super-resolution/`、`/blogs/upscale-low-resolution-image/`
- Real-ESRGAN 模型说明与张量契约：`https://huggingface.co/vlad-grig/realesr-general-x4v3-onnx`
- SERP 检索（2026-12-09）：hd photo converter · batch image upscaler · real-esrgan online · anime image upscaler · jpeg artifact remover · upscale AI generated image · increase image resolution · upscale image to 4k · upscale for print · no sign-up in-browser upscaler
