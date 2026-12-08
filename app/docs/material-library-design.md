# 素材库（Material Library）设计与审查文档

> 状态：Phase 1 已批复（第 5 节）；Phase 2 已批复（第 9 节）
> 日期：2026-10-31（Phase 1）/ 2026-11-01（Phase 2）
> 范围：
>
> - **Phase 1**：admin 后台 Content 分组新增素材管理入口；上传音频/视频/图片；素材元数据管理；素材 URL 可被其他功能复用；对象存储于 S3 桶 `material/` 目录，按大类分子目录 `music/`、`video/`、`image/`。
> - **Phase 2**：素材库升级为**唯一媒体入口**（微信公众号后台模式）——素材页支持预览（大图/试听/播片）与 URL 转存；业务侧（模板编辑等）移除本地直传与 URL 转存旁路，只留「从素材库选择」。

---

## 1. 需求还原与不变量

**需求原文要点：**

1. admin 的 Content 分组新增「素材管理」入口；
2. 管理员可上传素材：音频、视频、图片；
3. 管理员可在后台管理（查看/检索/重命名/删除）已上传素材；
4. 已上传素材可被其他地方复用；
5. 对象存储路径：`material/music/`、`material/video/`、`material/image/`。

**由此推出 的不变量（后续所有决策的约束）：**

- I1 路径前缀 `material/` 与三个大类子目录名是**外部契约**（运维、CDN、其他系统直接按此结构找文件），不可随意变更；
- I2 「复用」意味着素材 URL 必须是**稳定、可公开访问**的（不要求鉴权下载）；
- I3 这是**管理员后台**功能，不是 C 端产品：低并发、低频、可信用户 —— 安全面比 C 端上传宽，但不能为零。

## 2. 第一性原理拆解

**素材管理的本质是什么？** 把「一个二进制文件」变成「一个可被引用、可被检索、可被治理的资产」。拆到不可再分，只有三件事：

1. **Blob 存储** —— 字节流放哪、怎么寻址；
2. **元数据索引** —— 谁 uploaded、什么类型、多大、叫什么名、何时创建、指向哪个 blob；
3. **引用接口** —— 其他系统如何拿到一个稳定可用的 URL。

**由此得到的架构公理：**

- **A1（真相分离）**：数据库是元数据的唯一真相源；S3 只是字节仓。S3 里没有对象、DB 里有记录 = 数据损坏；反之（S3 有、DB 没有）= 孤儿，只是浪费。**一切一致性设计都要让"损坏"不可能、"孤儿"可容忍。**
- **A2（内容寻址）**：对象键由**文件内容**决定（md5 digest），不由用户输入决定。用户文件名只存 DB 的展示字段。这一条同时消灭了：路径穿越、重名覆盖、命名冲突、并发同文件竞态（同内容 → 同键 → S3 PUT 幂等）。
- **A3（URL 是派生值，不是存储值）**：`url = f(key)`，由 `getPublicUrl({key})` 在读取时计算。存进 DB 的 URL 在 `STORAGE_PUBLIC_DOMAIN` 变更后全部变成脏数据 —— 派生则天然一致。
- **A4（类型由内容推断，不由用户声明）**：类目（music/video/image）从 MIME 前缀推导（`audio/*`→music，`video/*`→video，`image/*`→image），再经白名单校验具体格式。用户/前端无法指定任意类目。

**被第一性原理否掉的方案：**

- ❌ **无 DB 表、直接 list S3 目录**：S3 list 不保证排序/过滤语义、无展示名/上传者/时长等元数据、每次管理页打开都是全桶扫描。否决 —— 这就是「需要建一张素材表」的根本原因，而不是“习惯上要建表”。
- ❌ **预签名 URL 直传（browser → S3）**：架构上更优雅（不占服务器内存），但引入「未 commit 的 S3 孤儿对象」新问题，需要 commit/reconcile 状态机；当前 storage 抽象层没有 presign 能力；管理员低频场景收益小。**记为后续扩展路径，MVP 不做。**
- ❌ **素材软删除/回收站**：删除外部引用会断裂（见 R5），软删除给管理员“可恢复”的错觉但没有引用方协调机制。MVP 硬删 + 确认对话框明示后果。

## 3. 设计方案

### 3.1 数据表 `material`（三个方言模板 + 工作副本同步新增）

| 列                 | 类型                 | 说明                                            |
| ------------------ | -------------------- | ----------------------------------------------- |
| `id`               | text PK              | uuid                                            |
| `name`             | text NOT NULL        | 展示名（原始文件名，可重命名，不影响对象键）    |
| `type`             | text NOT NULL        | `image` \| `music` \| `video`（与目录一一对应） |
| `object_key`       | text NOT NULL UNIQUE | `material/{category}/{md5}.{ext}`               |
| `content_type`     | text NOT NULL        | MIME                                            |
| `size`             | integer NOT NULL     | 字节数                                          |
| `duration_seconds` | integer NULL         | 音视频时长（前端读取，纯展示）                  |
| `width` / `height` | integer NULL         | 图片/视频尺寸（前端读取，纯展示）               |
| `checksum`         | text NOT NULL UNIQUE | md5(body)，内容去重键                           |
| `created_by`       | text → user.id       | 上传者                                          |
| `created_at`       | timestamp NOT NULL   |                                                 |

索引：`object_key` UNIQUE、`checksum` UNIQUE、`idx_material_type_created`（type, created_at desc）服务列表过滤。

`object_key` 的 UNIQUE 是防御性约束：理论上 checksum 唯一已蕴含 object_key 唯一，但约束成本为零且能拦截编码 bug。

### 3.2 对象键规则（I1 契约）

```
material/{music|video|image}/{md5hex}.{ext}
```

- `md5hex` = 文件字节流的 md5；
- `ext` 由服务端 MIME→扩展名映射表决定，**不取用户文件名后缀**（防伪造）；
- 竖线中的类目由 MIME 前缀推导（A4）。

### 3.3 MIME 白名单（服务端，双闸门）

请求侧先按前缀分派类目，再按白名单校验具体格式；两闸都过才放行：

- **image**：jpeg, png, webp, gif, avif, heic, heif —— **不含 svg**（见 R1）
- **music**（audio）：mpeg(mp3), mp4(m4a/aac), wav/x-wav/wave, ogg, flac, webm
- **video**：mp4, webm, quicktime(mov), x-msvideo(avi), x-matroska(mkv)

`file.type` 为空或不匹配 → 拒绝该文件（浏览器对已知媒体类型都会给出 MIME；空 MIME 多为伪装）。

### 3.4 API（`/api/admin/materials`，薄路由 + resp 协议）

| 方法   | 输入                                                                                         | 输出                                        | 语义               |
| ------ | -------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------ |
| GET    | `page, pageSize≤100, search?, type?`                                                         | `respPage(items, total)`，item 含派生 `url` | 列表检索           |
| POST   | multipart：`files[]` + 可选 `meta`（JSON 数组：`[{index, durationSeconds, width, height}]`） | `{results:[…], failed:[{filename, error}]}` | 上传（见流水线）   |
| PUT    | `{id, name}`                                                                                 | 更新行                                      | 仅重命名           |
| DELETE | `?id=`                                                                                       | `respOk`                                    | 删除（见删除语义） |

- 权限：与其他 admin API 一致的 `checkAdmin()`（session + `hasPermission('admin.*')`）；
- POST 加 `enforceMinIntervalRateLimit`（1s，与 upload-image 同参），防误触连点；
- 逐文件处理，**部分失败不整体回滚**：成功者已入库并出现在 `results`，失败者进 `failed` 携带原因，前端逐条提示（管理员场景重试成本低；整体回滚需要补偿删 S3+DB，复杂度不成比例）。

### 3.5 上传流水线（单文件）

```
读 file → MIME 前缀分派类目 → 白名单校验 → size ≤ 上限
→ body = await file.arrayBuffer()
→ checksum = md5(body)
→ SELECT WHERE checksum = ? → 命中 ⇒ 返回已有记录（deduped: true，不再上传）
→ object_key = material/{category}/{checksum}.{ext}
→ storage.uploadFile({body, key, contentType, disposition:'inline'})
→ INSERT（unique(checksum) 冲突 ⇒ 并发对手赢了 ⇒ 回读返回 deduped）
```

- **未配置存储（STORAGE\_\* 缺失）时直接报错**，不学 upload-image 的 data-url 兜底 —— 素材库没有“内联模式”的合理语义（视频塞 base64 进 TEXT 是事故，不是兜底）。前端提前探测并禁用上传入口（GET 响应携带 `storageConfigured` 标志）。
- 大小上限：单 env `MATERIAL_MAX_UPLOAD_MB`，默认 **200MB**，`src/config/index.ts` 映射 + `.env.example` 同步。超限拒绝该文件。

### 3.6 删除语义（A1 推论）

```
DELETE 行（DB 事务先行） → best-effort 删 S3 对象（失败仅 log，不回滚 DB）
```

先删 DB：若 S3 删除失败，留下的是**孤儿对象**（浪费空间，无用户可见 bug）；反过来先删 S3 再删 DB 失败，则留下**悬空记录**（列表点开 404，用户可见损坏）。按 A1，选择前者。孤儿对象交由桶生命周期策略或手动清理（文档记录，不做自动 reconcile）。

这要求 `core/storage` 具备删除能力 —— 现状 `StorageProvider` 接口**没有 delete**（现状核对：interface 只有 exists/getPublicUrl/uploadFile/downloadAndUpload）。**扩展**：

- `StorageProvider` 增加可选方法 `deleteFile?(options: {key, bucket?}): Promise<boolean>`（可选 ⇒ 向后兼容，自定义 provider 不实现也不破）；
- `S3Provider.deleteFile`：aws4fetch 签名 `DELETE {endpoint}/{bucket}/{key}`；
- `R2Provider.deleteFile`：同模式（R2 走 S3 兼容 API，键含 uploadPath 前缀，与该 provider 其他方法自洽）；
- `StorageManager.deleteFile`：defaultProvider 透传，未实现时返回 false。

### 3.7 模块与依赖

```
src/modules/materials/service.ts     # 元数据 CRUD + 上传/删除编排（纯函数）
src/app/api/admin/materials/route.ts # 薄路由
src/app/[locale]/admin/materials/page.tsx
```

`materials/service.ts` 依赖 `@/modules/storage/service`（getStorage/isStorageConfigured）。这是继 payment→credits/subscriptions、ai-tasks→credits 之后的**第三条文档化跨模块依赖**，理由：`modules/storage/service` 是 provider 装配层（33 行，无业务状态），不是业务模块；编排放 service 而非 route，保持路由薄、逻辑可复用。**同步更新 AGENTS.md 的例外清单**（项目规则要求不得静默引入跨模块依赖）。

### 3.8 前端（admin/materials/page.tsx，'use client'）

- 参照 `admin/categories/page.tsx` 模式：DataTable + Dialog + toast；
- 类型过滤：Tabs（All/Image/Music/Video，复用现有 `ui/tabs`）；
- 展示：网格卡片 —— image 出缩略图（`<img loading="lazy">`）；music/video 出图标 + 名称 + 时长；
- 上传：`<input type="file" multiple accept="image/*,audio/*,video/*">`，提交前用 `createObjectURL` + `HTMLMediaElement/HTMLImageElement` 读取时长/宽高，作为 `meta` 随表单提交；上传中禁用按钮 + Progress；
- 行操作：复制 URL（`navigator.clipboard`）、重命名（Dialog）、删除（确认 Dialog，文案明示“外部引用将失效”）；
- 存储未配置：提示配置 `STORAGE_*` 并禁用上传。

### 3.9 导航与 i18n

- `admin/layout.tsx` Content 分组 items 增加 `{href:'/admin/materials'}`（icon: `FolderOpen` 组内沿用，页面内用 `ImageIcon/Music/Video`）；
- `admin.json`（en/zh 双侧）：`nav.materials` + `materials.*` 文案段。

## 4. 对抗性审查（红队清单）

> 每项按「攻击 → 分析 → 缓解/接受」格式。R 编号在第 5 节批复中引用。

### 安全

- **R1 SVG XSS**：`image/svg+xml` 以 `Content-Disposition: inline` 存公开桶，直接访问 URL 可执行内嵌脚本；素材库素材会被第三方页面引用，扩大攻击面。**缓解：白名单排除 SVG**（与 upload-image 既有行为不同，那是既有边界不动的部分；素材库作为新入口从紧）。HEIC 等图片格式无脚本语义，保留。
- **R2 MIME 伪造 / 恶意文件**：攻击者（或失管管理员账号）上传伪装成 mp4 的可执行文件。缓解：MIME 白名单 + 服务端从 MIME 推导扩展名（用户文件名不参与 object_key）+ 素材仅经公开 URL 以媒体标签引用，服务端从不执行素材。接受残余风险：内容级伪造（如把 zip 改头为 mp4）只会得到一个播不出去的坏文件，无执行面。
- **R3 路径穿越**：object_key 全部由服务端拼接（digest hex + 固定白名单 ext），用户输入只进 DB 展示列。**免疫**。
- **R4 越权**：所有方法走 `checkAdmin()`（与 categories/posts 等现状一致）；无公开读取端点（素材 URL 本身公开，但索引与写操作仅 admin）。前端 `AppLayout requirePermission="admin.*"` 只是导航门禁，API 自查 —— 与模板约定一致。

### 资源与平台

- **R5 大文件内存**：multipart buffer 一次性进内存（`arrayBuffer()`），200MB 上限意味着单请求峰值 ~200MB×并发。缓解：单文件上限 env + rate limit 1s（天然限并发节奏）。接受：管理员场景并发极低；Node dev/prod 均可承受。**Cloudflare Workers 部署存在 ~100MB 请求体平台硬限** —— 记为已知边界写入 .env.example 注释，超此规模的部署应走后续的预签名直传扩展。
- **R6 并发同内容竞态**：两管理员同时传同 bytes → 双双 miss 去重查询 → 双 INSERT。缓解：`checksum` UNIQUE 约束，INSERT 冲突 catch 后回读返回 `deduped:true`。S3 同键幂等覆盖，无害。
- **R7 Build 覆盖 schema**：`pnpm build` prebuild 会用方言模板覆盖 `schema.ts`。缓解：三个模板 + 工作副本四处同步新增（TEMPLATE-REUSE 既有要求）。
- **R8 R2 provider 前缀差异**：`R2Provider` 会把 `uploadPath`（默认 `uploads/`）前缀拼进对象路径，产出 `uploads/material/...`，违反 I1 契约。现状 `modules/storage/service.getStorage()` 只装配 `S3Provider`，S3 兼容端点覆盖 R2 场景，object_key 契约成立。**接受并文档化**：若未来装配 R2Provider，需先将其 `uploadPath` 语义对齐。

### 一致性

- **R9 URL 漂移**：改 `STORAGE_PUBLIC_DOMAIN` 后历史素材链接变化。缓解（A3）：URL 不落库，GET 时由 `getPublicUrl({key})` 派生 —— 配置变更即刻全量生效。**已消解**。
- **R10 孤儿对象**：DB 删除成功、S3 删除失败（网络/权限）。缓解：删除日志可观测；接受孤儿，交给桶生命周期策略（运维侧）。不做自动 reconcile（需要 list 桶 + 比对，复杂度不成比例）。
- **R11 悬空外部引用**：素材被落地页/模板引用后删除 → 引用方 404。缓解：删除确认 Dialog 明示后果；不做引用计数（模板/落地页对素材的引用无结构化登记，计数不可实现）。
- **R12 去重的目录归属**：同 bytes、不同伪造扩展名 → MIME 不同 → 类目不同 → 但 checksum UNIQUE 使第二个插入失败并回读返回第一个记录。用户视角“我传的 video 怎么变成 music”——仅出现在故意伪造扩展名的场景，接受（同内容同一素材在语义上正确）。

### 交互与规则

- **R13 部分失败 UX**：多文件上传 3 成 2 败。缓解：响应 `results`/`failed` 分列，前端 toast 逐类汇总，成功者立即可见（不整单回滚，见 3.4）。
- **R14 模板规则符合性**：resp 协议（code!==0 判败）、i18n en/zh 双侧、不手改 `ui/*`、shadcn v4 无 asChild、模块不横向 import（除 D8 文档化例外 + 更新 AGENTS.md）、`db:push` 开发流程。逐项在实施清单核对。
- **R15 meta 伪造**：前端传来的 duration/width/height 可任意伪造。无安全影响（纯展示、不参与计费/权限），服务端仅做数值 clamp（非负、≤ 24h/≤100000px）。接受。

## 5. 自审自批记录

> 流程：初稿 → 按第 4 节红队清单审查 → 发现问题 → 修订 → 复审 → 批复。

**第一稿被发现并修订的问题：**

| #   | 初稿方案                                     | 审查发现                                                                            | 修订（最终方案）                                    |
| --- | -------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------- |
| V1  | image 白名单沿用 upload-image 全表（含 svg） | R1：公开桶 + inline SVG = 存储型 XSS                                                | 排除 SVG，文档记录与 upload-image 的差异            |
| V2  | DB 存 `url` 列                               | R9：publicDomain 变更全量脏数据                                                     | 删除 url 列，读取时派生（A3）                       |
| V3  | 删除先删 S3 再删 DB（“先清理存储更干净”）    | A1 倒推：S3 成功 + DB 失败 = 悬空记录（用户可见损坏）；反序最坏是孤儿（不可见浪费） | 顺序反转：先 DB 后 best-effort S3                   |
| V4  | 去重仅靠“先查后插”                           | R6：并发双插竞态                                                                    | `checksum` UNIQUE + 冲突回读 deduped                |
| V5  | 未配存储时回退 data-url（模仿 upload-image） | 视频体量下 base64 入 TEXT 是事故不是兜底                                            | 未配置直接报错；前端预探测禁用上传                  |
| V6  | ext 取用户文件名后缀                         | R2：伪造扩展名污染 object_key                                                       | 服务端 MIME→ext 映射表决定                          |
| V7  | 编排逻辑写在 route                           | 路由变厚，违背模板“薄路由”模式，逻辑不可复用                                        | 编排进 `modules/materials/service.ts`，route 保持薄 |
| V8  | materials service 引 modules/storage 未申报  | 违反“不得静默引入跨模块依赖”                                                        | 作为第三条文档化例外，同步更新 AGENTS.md            |

**复审遗留（接受项，均有记录）：** Workers 100MB 平台限（R5）、R2 前缀差异（R8）、孤儿对象无自动 reconcile（R10）、外部引用无引用计数（R11）。

**批复结论：** ✅ **批准按修订后方案实施**。范围锁定：素材表 + storage deleteFile 扩展 + materials 模块 + admin API + admin 页面 + 导航/i18n + env + AGENTS.md 例外登记。**不做**：预签名直传、引用计数、软删除、自动孤儿清理、素材选择器嵌入模板编辑器（均记为后续扩展；本次以「可复制的稳定公开 URL」满足复用需求）。

## 6. 实施清单

1. `src/config/db/schema.{sqlite,postgres,mysql}.ts` + `schema.ts`：`material` 表（§3.1）→ `pnpm db:push`
2. `src/core/storage/`：interface + `s3.ts` + `r2.ts` + `index.ts`（manager）增加可选 `deleteFile`（§3.6）
3. `src/modules/materials/service.ts`：白名单/上限/键规则常量 + list/upload/rename/remove（§3.2–3.6）
4. `src/app/api/admin/materials/route.ts`：GET/POST/PUT/DELETE（§3.4）
5. `src/app/[locale]/admin/materials/page.tsx`（§3.8）
6. `src/app/[locale]/admin/layout.tsx`：Content 组加入口（§3.9）
7. `src/config/locale/messages/{en,zh}/admin.json`（§3.9）
8. `src/config/index.ts` + `.env.example`：`MATERIAL_MAX_UPLOAD_MB`（§3.5）
9. `AGENTS.md`：跨模块依赖例外清单加 materials→storage
10. 验证：`pnpm db:push`、`pnpm build`、lint/format 定点检查

## 7. 验证边界

- 本机无 S3 凭据：**存储真连（upload/delete 落桶）不做真实验证**，以类型检查 + build + 逻辑走查为界；存储未配置分支（报错/禁用）可静态核验。
- DB 变更仅 `db:push`（开发流程）；生产迁移由使用者按 AGENTS.md 走 `db:generate` + 审阅。
- 按任务要求：不提交代码、不部署。

---

# Phase 2：统一素材入口（微信后台模式）

## P2.1 需求还原与理解确认

**需求原文：**

1. material 页面：点击图片可预览大图，点击音频可试听，点击视频可预览播放；
2. 创建模板等地方：去掉本地图片上传，去掉 URL 转存，只留一个「从素材库选择」按钮，点击弹出 material 弹窗；弹窗内支持本地上传与转存；`/materials` 页面也要支持转存；上传/转存成功后直接在弹窗中选用。

**理解确认（与微信后台模式对齐）：** 素材库是**唯一媒体资产入口**。任何业务字段需要媒体文件时，一律从素材库选取；临时文件也是"先进素材库、再选中"，不存在绕过素材库的旁路上传。由此推出的新不变量：

- I4（单入口原则）业务侧媒体字段只能引用素材库 URL，不能自建上传/转存通道 —— 新素材的诞生只有两个入口：素材库本地上传、素材库 URL 转存；
- I5（复用即引用）业务字段保存的是素材公开 URL（与 Phase 1 一致），不保存素材 ID —— 素材 URL 天然可被任何 `<img>/<video>/<audio>` 或第三方引用，不引入耦合。

## P2.2 设计

### a) 预览交互（素材页）

卡片媒体区变为可点击：image → 大图 Dialog；music → `<audio controls>` 试听；video → `<video controls autoplay>` 播放。Dialog 样式沿用既有 `media-input.tsx` 的全幅透明预览模式（暗背景、最大 80vh/85vw、对象包含）。

### b) URL 转存（import）

新端点 `POST /api/admin/materials/import`，body `{url}`：

```
checkAdmin → 限流(1s) → http(s) 校验 → 逐跳安全重定向 fetch(≤3 跳, 每跳校验)
→ Content-Length 预检(≤ maxUploadBytes) → 下载 body → 二次大小校验
→ MIME 推断(declared content-type → URL 扩展名 fallback,均须过素材白名单)
→ 复用 uploadMaterial(): digest → 去重 → material/{type}/ 入桶 → 入库
```

- MIME 推断兜底映射（`MIME_BY_EXT`）只覆盖素材白名单格式 —— SVG 转存同样被拒（延续 R1）；
- 转存无法预读时长/宽高（服务端不做媒体解析），meta 置空 —— 纯展示字段缺失可接受；
- name 取 URL pathname 末段，无效则退化为 `{digest}.{ext}`。

### c) SSRF 缓解（转存专属，Phase 1 没有 URL fetch，此为新增攻击面）

1. 协议仅 http/https；
2. **逐跳校验**：`redirect: 'manual'` 手动跟随（≤3 跳），每一跳都过私网黑名单 —— 自动跟随会把校验整体绕过（首跳公网、302 跳内网是经典 SSRF）；
3. 私网黑名单：hostname 为 IP 字面量时拒绝环回(127/8)、链路本地(169.254/16，含云元数据 169.254.169.254)、私网(10/8、172.16/12、192.168/16)、未指定(0.0.0.0)、IPv6 环回/唯一本地/链路本地；域名仅拒绝 `localhost` 后缀；
4. **已知边界（接受）**：DNS rebinding（域名解析切换到私网 IP）未防护，完整方案需解析后 IP 校验 + 连接层 pinning，超出管理员内部工具的威胁模型 —— 记录不实现。

### d) MaterialPickerDialog（可复用选择器）

新组件 `src/components/admin/material-picker.tsx`（admin 组件读 `useTranslations('admin')` 是既有惯例，如 `settings-test-dialog.tsx`）：

- Props：`{open, onOpenChange, kind?: 'image'|'music'|'video', onSelected(m: {id,name,type,url})}`；`kind` 锁定类型过滤（模板的 audio 字段映射到 music）；
- 内容：类型 Tabs（未锁定 kind 时）+ 搜索 + 网格单选（点卡片即选中，高亮）+ 分页 + 「本地上传」「URL 转存」入口 + 确认按钮；
- 上传/转存成功后立即刷新列表并**自动选中新素材**（用户诉求："上传、转存成功后，用户直接在弹出中选择素材即可" —— 少一次手动寻找）；
- 组件同时导出共享 client helpers（`fetchMaterialsPage` / `uploadMaterialFiles` / `importMaterialFromUrl`），素材页与弹窗共用同一套调用逻辑，不复制粘贴。

### e) MediaInput 重写（业务侧收口）

`media-input.tsx` 保留对外接口 `{value, onChange, kind}`（4 处调用方零改动），内部：

- 移除：本地文件选择、URL 草稿输入与转存按钮、对 `/api/admin/templates/media` 的全部调用；
- 保留：当前值展示 + 缩略图/预览 Dialog（本地放大预览与素材页预览同形态）；
- 新增：「从素材库选择」按钮 → MaterialPickerDialog（kind 映射 audio→music）→ 选中回填 URL；「清除」按钮不变。

### f) 删除旁路端点

`/api/admin/templates/media`（`templates/` 前缀的直传+转存）仅被 MediaInput 使用，随本次收口**整体删除**。已存入 `templates/` 前缀的历史对象不受影响（URL 仍有效，只是不再新增）—— 模板字段的旧值是普通 URL，展示/播放照常。残留的 `templates/` 对象成为只读存量，可后续手动并入素材库，不在本次范围。

## P2.3 对抗性审查（红队清单，续 R 编号）

- **R16 SSRRF / 转存 fetch**：见 P2.2 c。缓解：协议+逐跳+私网黑名单；接受：DNS rebinding（管理员内部工具威胁模型 + 记录）。
- **R17 下载炸弹**：无 Content-Length 声明的超大响应把内存打爆。缓解：预检（有声明先拒）+ 下载后二次校验 + 限流 + 单文件上限（`MATERIAL_MAX_UPLOAD_MB`，默认 200MB）。接受残余：无声明时仍需完整下载才知道大小（无法流式中断，undici arrayBuffer 无截断钩子）—— 限流 + 上限使单实例暴露有限，记录。
- **R18 转存 MIME 推断被骗**：origin 谎报 `image/jpeg` 实为 HTML。后果评估：文件以 inline + 谎报 content-type 存桶，被 `<img>` 引用时不执行；直接访问时浏览器按存储 content-type 渲染 —— 谎报成 image/jpeg 的 HTML 只会渲染失败。真正危险的仍是 SVG（可含脚本），已在白名单拒绝。接受：不做魔数嗅探（每格式签名表维护成本 > 管理员场景收益）。
- **R19 旧数据兼容**：模板字段既有值是 `templates/…` 或外部 URL。MediaInput 只展示与清除，不做迁移 —— 符合"引用即 URL"模型。新值只能来自素材库。零破坏。
- **R20 弹窗状态泄漏**：上传中关闭弹窗、切换类型丢分页等。缓解：弹窗内所有请求以 open 为生命周期，关闭即重置选择态；上传中禁用关闭按钮外的一切操作。
- **R21 类型错配**：模板 image 字段从弹窗选中了 video。缓解：kind 锁定弹窗类型过滤，上传 accept 同步收窄；服务端上传白名单仍是最终闸门（类型由 MIME 决定，伪造者也过不了 R2 双闸）。
- **R22 双端重复逻辑漂移**：素材页与弹窗各自实现上传/转存/列表 → 行为分叉。缓解：共享 helpers 收敛在 material-picker.tsx 导出，页面改为消费同一套函数。
- **R23 删除端点的影响面**：`/api/admin/templates/media` 无其他调用方（全仓 grep 核对）。删除后若未来需要 templates 专用资产，应直接复用素材库。

## P2.4 自审自批记录（Phase 2）

| #   | 初稿方案                                                                  | 审查发现                              | 修订（最终方案）                                                               |
| --- | ------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| V9  | 转存直接 `fetch(url, {redirect:'follow'})`（沿用 templates/media 旧写法） | R16：自动跟随重定向使任何首跳校验失效 | `redirect:'manual'` 逐跳跟随 ≤3 跳，每跳私网黑名单校验（比被替换的旧端点更强） |
| V10 | 转存仅校验 declared content-type                                          | 无声明/octet-stream 是常态（R18）     | URL 扩展名 fallback 映射，映射表只含白名单格式                                 |
| V11 | 弹窗里上传成功后仅刷新列表                                                | 用户诉求是"直接选择"                  | 成功后自动选中新素材并滚动可见，一键确认                                       |
| V12 | 素材页与弹窗各写一套 fetch                                                | R22 漂移风险                          | 共享 helpers，页面复用                                                         |
| V13 | 转存沿用独立 100MB 常量（旧端点写法）                                     | 与上传上限不一致，配置双头            | 统一走 `MATERIAL_MAX_UPLOAD_MB` 单一配置源                                     |

**批复结论：** ✅ **批准按修订后方案实施**。范围锁定：预览交互、import 端点（含 SSRF 缓解）、MaterialPickerDialog + 共享 helpers、MediaInput 重写、删除 templates/media 端点、i18n。**不做**：DNS rebinding 防护（记录）、templates/ 存量对象迁移、魔数嗅探。

## P2.5 实施清单（Phase 2）

1. `modules/materials/service.ts`：`importMaterialFromUrl`（安全 fetch + MIME fallback + 复用 uploadMaterial）
2. `app/api/admin/materials/import/route.ts`：POST `{url}`
3. `components/admin/material-picker.tsx`：选择器弹窗 + 共享 client helpers
4. `app/[locale]/admin/templates/[id]/editors/media-input.tsx`：重写为「从素材库选择」
5. 删除 `app/api/admin/templates/media/route.ts`
6. `app/[locale]/admin/materials/page.tsx`：预览 Dialog、转存 Dialog、改用共享 helpers
7. i18n en/zh：picker / preview / import 文案
8. 验证：build + prettier + dev 冒烟（import 未登录 401、页面 200）

---

# Phase 3：素材标签

## P3.1 需求还原

素材支持打标签，并支持按标签筛选。标签是**语义维度**的分类（如"春节""首页 banner""VIP"），与三分类的媒体类型（image/music/video）正交 —— 类型回答"它是什么格式"，标签回答"它用于什么场景"。

## P3.2 设计决策

### 标签存储模型：内嵌列 vs 规范化表

| 维度           | A. 内嵌列（`material.tags` 存 JSON 数组字符串） | B. 规范化（tag 表 + material_tag 多对多） |
| -------------- | ----------------------------------------------- | ----------------------------------------- |
| 按标签筛选     | `LIKE '%"tag"%'`（前导通配，无索引）            | join / exists（可索引）                   |
| 标签全局重命名 | 全表扫描更新                                    | 一行 UPDATE                               |
| 标签清单       | 全表聚合派生                                    | 直接查表                                  |
| 实现复杂度     | 一列 + parse/stringify                          | 两张新表、三方言模板、删除维护、join 查询 |

**决策：选 A。** 理由（第一性原理）：标签的存在价值是筛选，而筛选的正确性不依赖模型，只依赖查询语义；本系统的量级约束（管理员素材库，千级以内）使 `LIKE` 全扫的代价不可测量，而 B 的全部额外复杂度买到的只有"标签重命名"这类低频治理能力。量级跨过万级再迁移规范化表（JSON 列数据无损可迁）。

筛选正确性保障：标签值经服务端规范化（见下）后不含引号与 `%`/`_` 通配符，`LIKE '%"tag"%'` 即 JSON 串精确成员匹配，无误匹配、无注入（drizzle 参数化）。

### 标签值规范化（服务端唯一入口）

- trim 后非空；单标签 ≤ 24 字符（Unicode 字长）；每个素材 ≤ 8 个；去重；
- 字符白名单 `/^[\p{L}\p{N}_\-]+$/u`：Unicode 字母/数字（中文标签可用）+ `_`/`-`；**拒绝**引号（JSON/LIKE 语义安全）、`%`/`_`（LIKE 通配）、空白（标签间以逗号分隔）、其他符号；
- 存储为 JSON 数组字符串（`'[]'` 空态），三方言统一 `text NOT NULL DEFAULT '[]'`。

### 能力面（哪里能打标签）

- **编辑素材**（原"重命名"Dialog 扩展为"编辑"：名称 + 标签）；
- **列表筛选**：GET 响应新增 `availableTags`（全库聚合、去重排序），页面与选择器各一个可清空 Select；
- 上传/转存流程**不加**标签字段 —— 多文件批量上传时逐个打标签的交互复杂度（矩阵输入）远超价值，上传后用编辑补打（微信后台同款流程）。

## P3.3 对抗性审查（续 R 编号）

- **R24 LIKE 误匹配/注入**：`"cat"` 是否误中 `"category"`？JSON 序列化带引号定界（`"cat"` ≠ `"category"` 的子串，因为后者含 `cat` 前无引号闭合位置）——实际 `"category"` 字符串中 `"cat` 后跟 `e` 而非 `"`，`LIKE '%"cat"%'` 要求引号闭合，不误中。注入：drizzle 参数化 + 标签值禁引号/通配符，双保险。
- **R25 标签膨胀**：无限制输入导致标签碎片化（"图""图片""图 片"）。缓解：字符白名单禁空白（消灭空格变体）、长度上限；不做标签合并/管理页（YAGNI，记录）。
- **R26 迁移安全**：`ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'` 纯增量，旧行自动 '[]'，无重写、无锁风险（SQLite/MySQL/PG 均安全）。
- **R27 聚合成本**：availableTags 每次列表请求全表 SELECT tags。千级行、单文本列，毫秒级；分页 pageSize ≤ 100 时聚合与列表同请求完成。接受；量级增长后可加缓存或独立端点（记录）。
- **R28 标签筛选与类型/搜索叠加**：AND 组合，语义自然（"视频类 + 春节标签 + 关键字"）。实现为 conditions.push(like(...))，与既有 where 组合一致。

## P3.4 自审自批记录（Phase 3）

| #   | 初稿方案                               | 审查发现                                                                 | 修订                                                  |
| --- | -------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------- |
| V14 | 规范化 tag/material_tag 两表           | 量级下为"重命名标签"治理能力付出两张表 + join + 三方言迁移成本，不成比例 | 改内嵌 JSON 列，聚合派生标签清单                      |
| V15 | 标签字符仅禁引号                       | `%`/`_` 是 LIKE 通配符，会造成筛选错配                                   | 白名单正则（字母/数字/\_/-），其余全拒                |
| V16 | 上传弹窗里加逐文件标签输入             | 多文件 × 标签矩阵交互复杂                                                | 上传不打标签，编辑补打（微信后台同款）                |
| V17 | renameMaterial 扩展 tags 后仍叫 rename | 名不副实                                                                 | 更名 updateMaterial({id, name?, tags?})，API PUT 同步 |

**批复结论：** ✅ 批准实施。范围：tags 列（4 处 schema + push）、规范化/DTO/筛选/聚合（service）、GET tag 参数 + PUT tags（API）、页面与选择器筛选 UI、编辑 Dialog 扩展、i18n。不做：标签管理页、标签合并、上传时打标签。

## P3.5 实施清单

1. schema 三模板 + 工作副本：`material.tags` → `pnpm db:push`
2. service：`normalizeTags`、DTO `tags`、`listMaterials({tag})` + `availableTags`、`updateMaterial`
3. API：GET `?tag=` + 响应 `availableTags`；PUT `{id, name?, tags?}`
4. 素材页：标签 Select 筛选、卡片标签 badges、编辑 Dialog（名称+标签）
5. picker：标签 Select 筛选（复用 availableTags）
6. i18n en/zh
7. build + prettier + 3001 冒烟

---

# Phase 3.1：选择器体验优化

## 变更（批复前自审通过，无新增风险面）

1. **转存表单收敛为单一实现** `MaterialImportForm`（material-picker.tsx 导出）：素材页 Dialog 与选择器 inline 展开块共用同一表单（Label/占位/校验/toast/按钮完全一致），消除双端漂移（延续 R22 原则）。
2. **选择器布局重排**：行 1 = 类型 Tabs（或锁定类型的 Badge 提示）+ 转存/上传按钮；行 2 = 搜索 + 标签筛选；行 3 = 转存表单按需展开（不再常驻占位）。`kind` 锁定时原类型选择区整体隐藏导致"过滤不可见"，现显示锁定类型 Badge。
3. **标签筛选可清除**：抽出共享 `MaterialTagFilter`（Select + 选中态 X 清除按钮，X 为 trigger 外层兄弟节点避免误触发下拉），页面与选择器同组件。
4. **选择器卡片显示标签**（最多 2 个 + "+n" 溢出），按标签找素材时可肉眼确认。

无 schema/API 变更；新增 i18n key `tag_filter_clear`（en/zh）。

---

# Phase 3.2：上传/转存打标签（药丸输入）+ 搜索合并标签筛选

## 需求还原

1. 上传与转存时要能先设置标签，标签输入**回车即成药丸**（pill）展示；"点上传直接弹文件框"缺了打标签的环节；
2. 「按标签筛选」与「搜索素材」功能重叠 —— 搜索应支持按标签搜（输入标签文字即命中），独立的标签下拉删除。

## 设计决策

- **D-Tag1 上传/转存面板化**：与转存的展开式一致，点「上传」展开上传面板（标签药丸输入 + 选择文件按钮），选文件即携带当前标签上传（不做"选文件后再确认"的第二步 —— 标签已预设，多一步确认是摩擦）。上传面板与转存面板互斥展开。
- **D-Tag2 药丸输入 `TagPillsInput`**：Enter / 逗号添加药丸，Backspace 删末尾药丸，药丸带 X 移除；本地按服务端同款正则（`/^[\p{L}\p{N}_-]+$/u`，≤24 字符）即时拦截非法输入（与服务端规则同步，注释双向标注）；传入 `suggestions`（来自 availableTags 聚合）以原生 datalist 提供已有标签建议。
- **D-Tag3 dedupe 合并标签**：上传/转存命中已存在素材（同 checksum）且本次带了标签 → **并集合并**进已有记录（而非丢弃或替换）——"我打了标签却丢了"是最反直觉的失败。
- **D-Tag4 search 吞并标签筛选**：`listMaterials` 的 search 条件扩为 `or(name, objectKey, tags)` 三列 LIKE；独立的 `tag` 精确筛选参数与 `MaterialTagFilter` 组件删除（YAGNI —— 无 UI 消费者的死参数是维护负担）。`availableTags` 聚合保留，用途转为 D-Tag2 的输入建议。
- **D-Tag5 编辑对话框药丸化**：原逗号分隔 Input 换成同一个 `TagPillsInput`，三处标签输入（上传/转存/编辑）一个组件。

## 对抗性审查（续）

- **R29 客户端/服务端正则漂移**：两份正则可能各自演化。缓解：两处代码注释互相引用设计文档本节为单一真源；服务端始终是最终闸门（绕过 UI 的直接 API 调用仍被拦）。
- **R30 datalist 建议的安全**：datalist 仅建议、不强制，无注入面（值仍过正则）。Safari/Chromium/Firefox 均支持。
- **R31 dedupe 合并的标签上限**：合并后可能超 8 个上限。缓解：合并走 normalizeTags 重校验，超限时保底截断前 8 个（保序：旧标签优先，新标签按序补位）。
- **R32 互斥面板的状态丢失**：从上传面板切到转存面板，已输入的药丸丢失。缓解：面板切换仅互斥显示，两个面板的标签 state 各自保留在父级（重开仍在）。—— 实现为父级持有 uploadTags/importTags 两份 state。
- **R33 search 值含 `%`/`_`**：LIKE 通配符在自由搜索词中生效，可能搜出意外宽泛结果 —— 既有行为（name 搜索同此），非本次引入，维持。

## 自审自批记录（Phase 3.2）

| #   | 初稿                       | 发现                                         | 修订                                  |
| --- | -------------------------- | -------------------------------------------- | ------------------------------------- |
| V18 | 选文件后弹窗确认时填标签   | 多一步确认是摩擦；与转存的"先填后提交"不对称 | 面板先填标签，选文件即传（D-Tag1）    |
| V19 | dedupe 命中时忽略新标签    | 用户打的标签静默丢失                         | 并集合并 + 上限保底截断（D-Tag3/R31） |
| V20 | 保留 tag 筛选参数备用      | 无 UI 消费者的死参数                         | 删除参数与组件，search 覆盖（D-Tag4） |
| V21 | 药丸输入不校验、全交服务端 | 非法输入成丸后被服务端整单打回，体验差       | 本地同款正则即时拦截（D-Tag2）        |

**批复结论：** ✅ 批准实施。范围：service（tags 入参 + dedupe 合并 + search 扩列 + 删 tag 参数）、route（POST/import 加 tags、GET 删 tag）、TagPillsInput + MaterialUploadForm 共享组件、页面与选择器面板化、删 MaterialTagFilter、编辑框药丸化、i18n 增删、build+冒烟。

## Phase 3.2 修订（用户审查推翻）：上传/转存统一为弹窗

Phase 3.2 初版把上传/转存做成"展开式面板"，且误将 /materials 页面原本的转存 Dialog 一并降级为面板。用户审查否决：**上传与转存一律 Dialog 弹窗形态**。修订：新增共享 `MaterialUploadDialog` / `MaterialImportDialog`（页面直接打开；选择器内作为嵌套弹窗叠加，同 z-50 后开者覆盖，Base UI Portal 无冲突），展开面板代码全部移除。教训记录：V18 的"面板少一步"论忽视了用户已确立的弹窗范式——形态一致性优先于步骤数。

---

# Phase 4：音频类目改名 music → audio

用户决定将音频类目由 `music` 改为 `audio`，覆盖不变量 I1 中的目录约定：对象路径前缀 `material/music/` → `material/audio/`，`material.type` 取值 `music` → `audio`。

- 动机：类型名与 MIME 主类型（`audio/*`）一致，语义更准（音频不限于音乐）；同时消除了 `audio → music` 的映射层——选择器 `accept` 直接为 `${kind}/*`，模板 MediaInput 的 `kind` 无需转换直传。
- 数据：改名时库中无 `music` 记录，无需迁移。若其他环境已有音频素材，需同步执行：`UPDATE material SET type='audio', object_key=REPLACE(object_key,'material/music/','material/audio/') WHERE type='music'`，并在存储侧把对应对象复制到新前缀后删除旧对象（S3 无 rename）；已快照进业务字段的旧 URL 需一并更新（I5）。
- 不涉及：`src/core/ai` 的 `MUSIC` 是 AI 生成媒体类型，与素材库无关，保持不变。

---

# Phase 5：素材缩略图（待审 —— 获批前不动手）

## 现状确认

- 图片卡片：`<img src={原图URL}>` 直接加载原图（一张 5MB 照片即 5MB 流量，24 张/页最坏 100MB+）；
- 视频卡片：`<video src={url}#t=0.1 preload="metadata">`，浏览器对大视频发 Range 请求拉取头部数据解码首帧（流量不可控、部分编码首帧全黑、每次进列表页都重复发生）；
- 音频：图标，无缩略图（合理，保持）。

## 关键约束（决定技术路线）

**生产运行时是 Cloudflare Workers**：`sharp`（libvips native 绑定）无法在 Workers 运行；Cloudflare Image Resizing（`/cdn-cgi/image/` URL 变换）需要 Pro 计划 + 自定义域名接入 Cloudflare 代理，不能作为模板的默认依赖。wasm 解码（@jsquash 等）在 Workers 上受 128MB 内存与 CPU 时间限制，处理用户上传的任意大图风险高。

**结论：服务端生成缩略图在本部署形态下不可行（作为默认路径）。**

## 方案：上传时前端生成，服务端校验落桶（推荐）

缩略图在**上传者的浏览器里**生成（解码像素本就是浏览器强项），与原文件一起提交；服务端只做校验和存储字节流 —— 与既有架构完全同构（内容寻址、URL 读取时派生），Workers 零新增依赖。

### 存储与数据

- 对象键：`material/thumb/{原文件checksum}.webp`（独立 `thumb/` 前缀；大类目录是外部契约 I1，缩略图不新增大类；键含原 checksum ⇒ 同素材重复上传幂等覆盖）
- `material` 表加列 `thumb_key text NULL`（可空：转存素材与旧素材没有缩略图）——4 处 schema 模板 + `db:push`，纯增量
- DTO 派生 `thumbUrl`（同 URL 派生原则 A3，不落库）

### 生成规则（前端，复用 probeFileMeta 时机）

- 图片：`createImageBitmap` → canvas 缩放至**宽 480px** → `toBlob('image/webp', q=0.8)`；HEIC 等浏览器解不了的格式 → 无缩略图，退化现状（原图直显）
- 视频：`<video>` seek 至 0.5s（避开黑帧）→ `drawImage` → 同上输出 webp；失败退化现状（#t=0.1）
- 音频：跳过
- webp 编码不支持时（旧 Safari）退化 `image/jpeg`

### 上传协议

- multipart 增加与 `files[]` 索引对齐的 `thumbs[]`（无缩略图项缺省）
- 服务端校验：thumb MIME ∈ {image/webp, image/jpeg}、大小 ≤ 512KB；键由服务端生成（不信任客户端任何路径输入）

### 读取与展示

`MaterialThumb` 优先 `thumbUrl`：图片退化原图；视频改用 `<img>`（彻底消除列表页的视频 Range 拉取）；音频不变。素材页与选择器同时受益，UI 零变化。

### dedupe 交互（顺带成为旧数据回填路径）

命中已存在素材（同 checksum）且该记录**尚无 thumb_key** 而本次带了 thumb → 补写 thumb 对象并更新记录（旧素材重新上传一次即完成回填）；已有则跳过。

### 删除

`removeMaterial` 在删原对象后 best-effort 删 `thumb_key` 对象（各自独立日志）。

## 各类型 × 各入口的处理矩阵

|              | 图片                         | 视频          | 音频       |
| ------------ | ---------------------------- | ------------- | ---------- |
| 上传（本地） | 前端生成 webp                | 前端抓帧 webp | 无（图标） |
| 转存（URL）  | 退化：列表原图直显           | 退化：#t=0.1  | 无（图标） |
| 旧素材       | 退化原图；重传同文件自动回填 | 同左          | —          |

转存无法生成的原因：服务端 Workers 无解码能力；让前端先 fetch 外部 URL 再走 canvas 受跨域 CORS 限制（多数图床不带 CORS 头），不做。

## 对抗性审查（要点）

- **R34 伪造/恶意 thumb**：内容非图像只导致展示失败，webp/jpeg 无脚本语义无执行面；MIME 白名单 + 512KB 上限 + 键服务端生成，三重闸。
- **R35 thumb 与原内容不符**（张冠李戴）：展示层瑕疵非安全问题，等同现状（URL 引用本身可任意填）。接受。
- **R36 上传体膨胀**：每张 +~60KB，远小于 200MB 上限。忽略。
- **R37 前端生成失败静默**：所有失败路径退化现状展示，不阻塞上传（与 meta 探测同策略）。
- **R38 双删一致性**：thumb 与原对象删除各自 best-effort，孤儿遵循既有 A1 结论。

## 非目标

- 服务端/wasm 解码、Cloudflare Image Resizing 接入（部署形态约束，见上）；
- 音频封面提取；
- 存量素材批量回填任务（被动回填即可；旧素材展示退化为现状而非损坏）。

## 工作量（获批后）

1. schema 4 模板加 `thumb_key` + `db:push`
2. service：DTO/上传落 thumb/dedupe 补写/删除清理
3. route：`thumbs[]` 解析与校验
4. material-picker：`generateThumb()` + FormData + `MaterialThumb` 改造
5. 文档勾批复 + build + 冒烟（真实浏览器看卡片流量）

## Phase 5 批复记录

用户批复：① 转存退化原图可接受；② 被动回填够用；③ **缩略图格式改 jpg**（替换原 webp 方案）。jpg 顺带消除了旧 Safari 的 webp 编码退化分支；代价是透明图需白底合成（已实现）。其余按原方案实施。

## Phase 5 变更记录：缩略图格式 jpg → webp（2026-11-07）

用户复批将缩略图格式由 jpg 改回 webp：体积小 25~35%、保留透明通道（透明 PNG 缩略图不再垫白底）；Safari 16.4（2023.3）起 canvas 已支持 webp 编码，原退化顾虑边缘化。实现：前端编码 webp 优先（q=0.8）、不支持时退化 jpeg（此时才垫白底）；服务端白名单双值 `{image/webp, image/jpeg}`，键扩展名随实际 MIME（`.webp`/`.jpg`）。已有 jpg 缩略图不受影响（URL 由 thumb_key 派生），重传同文件覆盖为 webp。真机验证：透明 PNG → 480×270 RGBA webp，透明区 alpha=0，976 字节。
