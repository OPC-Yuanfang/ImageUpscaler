# MeowFlick 特效模板系统：技术方案与数据库设计

> 日期：2026-10-28
> 范围：特效模板的建模、数据库设计、生成执行链路与积分定价。不含支付渠道、账号体系等既有模块的改造。

---

## 1. 第一性原理：模板到底是什么

把"封面、标签、使用人数"这些橱窗属性剥掉后，一个特效模板的本质是：

**一条"固定输入 → 固定处理链 → 固定输出"的生成管线，加上让用户挑选它的橱窗信息，以及使用它要支付的积分价格。**

由此推出两个不可削减的约束，它们决定整个方案：

1. **上新一个特效不能要求改代码、发版本。** 产品节奏是"不断上新的视频特效平台"，上新频率是每周级，而发版是小时级且要过 QA。所以模板必须是**数据**（数据库驱动 + 声明式配置），不是代码。
2. **供应商必须可替换。** 先只做 fal.ai，但模型端点会下线、会涨价，未来也可能换/加平台。模型元数据（平台、能力、启停）必须**登记在册**，模板按能力引用——换模型、换平台不改业务代码。至于美元成本核算，明确**不进系统**（见 §7 费用口径）：系统只准确记录积分，真实花费运营直接看平台账单。

同时明确**不做**的事（当前阶段不构成真实需求）：

- 不做通用 Prompt 工作台——用户永远不接触 Prompt 和模型参数（产品原则）。
- 不做 DAG 执行引擎——首批 6 个候选特效**单模型一次调用**即可完成（见 §5.0）；多步顺序链作为存储与引擎的预留格式（§5.2），等某个真实特效试跑确认必须串联多个模型再开放编辑形态，届时出现分支再考虑 DAG。
- 不做多租户模板市场——模板由运营方独家创建，不开放 UGC 模板。

---

## 2. 与现状的关系：复用什么、改什么、废弃什么

| 现状                                                                            | 处置                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 展示层 `/effects` 页面本仓库尚不存在                                            | **新建**：列表与详情页 RSC 直查 DB，DB 自始即为唯一事实源（无硬编码特效文件需要迁移） |
| `ai_task` 表（provider/model/prompt/options/status/costCredits/scene/creditId） | **复用并小改**：加 `template_id` 列 + 约定 options/taskInfo 的 JSON 结构（见 §4.5）   |
| `credit` 模块（FIFO 扣减、过期、失败 revoke）                                   | **原样复用**，生成扣费走既有 `consume/revoke`                                         |
| `taxonomy` 表（CMS 分类词表，`user_id NOT NULL`，slug 全局唯一）                | **不复用，新建 `template_term`**。原因见 §4.2                                         |
| storage 模块（S3/R2，aws4fetch）                                                | **复用**：模板素材、参考动作视频、用户上传图、生成产物统一落 R2                       |
| `replicate` npm 依赖、`REPLICATE_API_TOKEN`                                     | 依赖保留，适配器**暂缓**（当前只做 fal）                                              |
| 根目录 `scripts/fal_pricing.py`（fal 定价查询脚本，已有离线测试）               | **保留为运营查价工具**，人工运行、人工定价，不进应用                                  |
| 管理后台 `admin/*` 既有布局与 RBAC                                              | **复用**，新增 templates / ai-models 管理页                                           |

生产数据库为 Cloudflare D1（SQLite 方言，`wrangler.jsonc` 已绑定），schema 需在 `schema.ts`（= sqlite）、`schema.postgres.ts`、`schema.mysql.ts` 三处同步维护——所有新表按现有惯例：text 主键、integer 时间戳（timestamp_ms）、JSON 存 text、软删 `deletedAt`。

---

## 3. 总体架构

```
┌─────────────────────────────────────────────────────────────┐
│ 展示层  /effects 列表 · /effects/[slug] 详情+生成器 · /creations │
│         （服务端读 template 表，列表走边缘缓存）                    │
├─────────────────────────────────────────────────────────────┤
│ 模板域  template · template_term · template_revision          │
│         （运营在 admin 维护：橱窗字段 + 声明式管线 + 积分价格）      │
├─────────────────────────────────────────────────────────────┤
│ 执行引擎  POST /api/templates/[slug]/generate                  │
│         校验 inputSpec → 扣积分 → 顺序执行 pipeline steps        │
│         （幂等、并发上限、失败退款、cron 对账）                     │
├─────────────────────────────────────────────────────────────┤
│ Provider 适配层  fal (queue API)——当前唯一，其他平台预留适配位      │
│         统一契约：submit / fetchResult / verifyWebhook          │
├─────────────────────────────────────────────────────────────┤
│ 模型注册表  ai_model（能力类型、单价快照、启停状态）                 │
├─────────────────────────────────────────────────────────────┤
│ 既有底座  ai_task（任务与步骤状态）· credit（扣费/退款）             │
│          storage（R2/S3）· better-auth · RBAC · Stripe/Waffo   │
└─────────────────────────────────────────────────────────────┘
```

一次生成的完整时序：

```
用户 ──POST generate(照片, 选项, Idempotency-Key)──▶ API
  1. 校验模板 published、输入符合 inputSpec、用户并发任务数未超限
  2. 事务内：建 ai_task(pending) + credit.consume(模板 creditCost)   ← 原子，防双花
  3. 顺序执行 step[0..n]：
       adapter.submit(step) → providerTaskId
       等待完成 ← provider webhook 回调 /api/webhooks/[provider]（验签）
       下载产物 → 转存 R2（provider URL 会过期，必须转存）
  4. 全部成功：task=success，taskResult=最终视频 R2 URL，
     template.usageCount += 1（SQL 原子自增）
  5. 任一步失败且重试耗尽：task=failed，credit.revoke 退全款
```

Cloudflare Workers 不能长驻轮询，跨请求推进依赖两条腿：**provider webhook**（fal 支持）为主，**Cron Trigger 对账**（每几分钟扫 `processing` 超时任务，主动查 provider 一次再落状态）兜底——webhook 会丢，对账不能省。

---

## 4. 数据库设计

### 4.0 全局约定（沿用现有三方言 schema 惯例）

- 主键 `id`：uuid 字符串；时间戳：`integer { mode: 'timestamp_ms' }`；JSON：text 列，读写时 `JSON.parse/stringify`。
- 软删除：`deletedAt`；列表查询一律带 `isNull(deletedAt)`。
- 新表需同步写入 `schema.ts`、`schema.postgres.ts`、`schema.mysql.ts` 三份方言文件（`schema.ts` 即 sqlite/D1 工作方言）。

### 4.1 `template` —— 模板主表（橱窗 + 管线 + 价格）

Drizzle（sqlite 方言，其余两方言同构转换）：

```ts
export const template = table(
  'template',
  {
    id: text('id').primaryKey(),
    slug: text('slug').unique().notNull(), // SEO URL：/effects/[slug]
    name: text('name').notNull(),
    tagline: text('tagline'), // 卡片一句话
    description: text('description'), // 详情页长文案（兼 SEO）
    // ── 橱窗媒体 ──
    coverUrl: text('cover_url').notNull(), // 卡片封面图
    previewVideoUrl: text('preview_video_url'), // 静音循环预览视频
    previewPosterUrl: text('preview_poster_url'), // 视频封面/无视频时的替代图
    previewKind: text('preview_kind').notNull().default('concept'), // concept|sample，诚实标注
    samples: text('samples'), // JSON：详情页画廊 [{type,url,kind,caption}]
    // ── 分类与标签（多对多以反范式 slug 数组落地，见 §4.3）──
    categorySlugs: text('category_slugs'), // JSON: ["trending","dance-action"]
    tagSlugs: text('tag_slugs'), // JSON: ["kungfu","action","viral"]
    // ── 声明式配置 ──
    inputSpec: text('input_spec'), // JSON：用户输入契约（§5.1）
    pipeline: text('pipeline'), // JSON：生成步骤（§5.2）
    // ── 定价与运营 ──
    creditCost: integer('credit_cost').notNull().default(0), // 每次生成消耗积分（一等字段）
    badge: text('badge'), // trending|new|null
    status: text('status').notNull().default('draft'), // draft|published|archived
    sort: integer('sort').default(0).notNull(),
    usageCount: integer('usage_count').default(0).notNull(), // 成功生成次数（§4.6）
    // ── 通用 ──
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    createdBy: text('created_by'), // 管理员 user.id，仅归属记录
    metadata: text('metadata'), // JSON：SEO 覆盖、FAQ 等保留位
  },
  (t) => [
    index('idx_template_status_published').on(t.status, t.publishedAt), // "New" 排序
    index('idx_template_status_usage').on(t.status, t.usageCount), // "Trending" 排序
  ]
);
```

字段决策说明：

- **`creditCost` 是一等列而不是藏在 JSON 里**：它是扣费金额的直接来源（`generate` API 服务端读取并传入 `consume`），必须是明码可查、可索引、可后台直接改的值。时长/清晰度等**变体差价**通过 `inputSpec.options[].creditDelta` 表达（见 §5.1），实扣 = `creditCost + Σ 所选变体 creditDelta`——避免为一个"5s/10s 差价"单独建价目表。
- **封面/预览拆成三列**（cover / previewVideo / previewPoster）而不是塞一个 media JSON：它们出现在列表页与管理后台列表，需要直接可读、非空约束明确（cover 必填）。`samples` 只随详情页整行读取、永不被过滤，JSON 即可。
- **`previewKind`** 继承现有 `concept | sample` 诚实标注：概念图不是真实生成结果，标注口径延续到 DB。
- **价格改动即生效**：`creditCost` 修改后下一次生成即按新价扣费；进行中任务在创建时已把实扣积分写入 `ai_task.costCredits`，不受影响。

### 4.2 `template_term` —— 模板专用分类/标签词表

```ts
export const templateTerm = table(
  'template_term',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(), // unique(type, slug)
    type: text('type').notNull(), // template_category | template_tag
    label: text('label').notNull(), // "Dance & Action"
    description: text('description'),
    status: text('status').notNull().default('active'), // active|hidden
    sort: integer('sort').default(0).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('uq_template_term_type_slug').on(t.type, t.slug)]
);
```

**为什么不用现成的 `taxonomy` 表**：`taxonomy.user_id` 是 `NOT NULL` 且外键到 user——塞系统词表要么造假用户、要么改既有表约束；且它的 slug 是**全库唯一**，CMS 的 `funny` 和模板的 `funny` 会撞名。模板词表与 CMS 词表是两个所有权、两个命名空间的实体，分表是结构诚实，不是复制。

类别与标签的边界（对应用户需求"分属的类别 + 多标签"）：

- `template_category`：少量、固定、驱动导航 Tab（Trending / Funny / Dance & Action / …），从现有 `CATEGORIES` 迁移。
- `template_tag`：自由增长、用于筛选与未来 SEO 聚合页（kungfu、viral、cute、halloween…）。
- 两者结构相同、共用一张表，`type` 区分——避免为"类别和标签"维护两张同构表。

### 4.3 分类/标签为什么存 slug 数组，而不是关联表

现有代码已有先例：`post.categories` / `post.tags` 就是 JSON text；当前 effects 页的筛选也是"全量加载 + 客户端过滤"。评估：

- 读路径：`/effects` 列表页发布态模板预计几十到几百条，服务端一次性读出、按 `categorySlugs` 客户端（或服务组件内存）过滤即可，**不存在需要 SQL 级 JOIN 的查询**。
- 写路径：后台保存模板时用一个多选框写 JSON 数组，无中间表维护成本（省 1 张表 × 3 方言）。
- 代价（诚实记录）：词表改名/删除后模板里的 slug 可能悬空 → 后台保存时校验 slug 存在且 active；渲染时 label 查不到就以 slug 兜底显示。
- **升级触发条件**（写明，防止反范式固化）：模板数 > ~500、或需要服务端按标签分页/聚合分析、或标签要挂 SEO 落地页且数量大到不能全量加载时，迁到 `template_term_relation` 关联表。数据迁移成本届时为一次性脚本。

### 4.4 `template_revision` 与 `ai_model`

**`template_revision` —— 发布快照（审计 + 回滚）**：

```ts
export const templateRevision = table(
  'template_revision',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id').notNull(),
    config: text('config').notNull(), // JSON：发布时刻 template 全量配置快照
    comment: text('comment'), // "调整 Kling 参数防多肢"
    createdBy: text('created_by'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
  },
  (t) => [index('idx_template_revision_template').on(t.templateId, t.createdAt)]
);
```

每次发布（draft→published 或已发布模板的修改生效）append 一条快照。作用：坏配置把线上模板改挂时一键回滚到上一份 config；同时是"这周调了哪些模板"的运营台账。**不做**版本化的运行时引用（任务不挂 revisionId）：单次生成的可复现性由任务自己的配置快照保证（§4.5），不需要任务-版本外键。

**`ai_model` —— 模型注册表（成本与供给的单一事实源）**：

```ts
export const aiModel = table(
  'ai_model',
  {
    id: text('id').primaryKey(), // 自然键 = provider 端点 ID，如 "fal-ai/kling-2.5/..."
    provider: text('provider').notNull(), // fal | replicate | ...
    capability: text('capability').notNull(),
    // text2image | text2video | image2video | reference2video | motion_control
    // | image_edit | video_edit | audio | lipsync   （代码侧枚举校验，列保持可扩展）
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('active'), // active|disabled|deprecated
    notes: text('notes'), // 限制与价格备忘：最大时长、分辨率、并发配额、参考单价
    spec: text('spec'), // JSON：参数映射与参数控件声明（promptParam/userInputParam/referenceParam/params），见 §5.0
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index('idx_ai_model_provider_capability').on(t.provider, t.capability),
  ]
);
```

- **自然键即端点 ID**：模板 pipeline 直接引用端点字符串，注册表是它的元数据挂载点；admin 保存模板时校验引用的模型存在且 `active`。
- **不存价格表**：美元成本不在系统内核算。运营定 `creditCost` 时用 fal 定价页或 `scripts/fal_pricing.py` 查价，结果随手记进 `notes` 备忘；fal 视频价格随分辨率×时长变化，复制进库里只会是一份很快过时的副本。
- **kill-switch**：模型故障时置 `disabled`，后台模板列表可筛出引用它的模板批量处理；`generate` 前校验管线引用模型均 active，否则拒绝并给用户"模板维护中"文案。
- **换供应商 = 换注册表条目 + 改模板管线里的引用**，业务代码不动——这是"也可能会用其他平台模型"这条需求的落点：适配器按 provider 分层，注册表按端点登记，模板按能力引用。

### 4.5 `ai_task` 既有表：增量改动与 JSON 约定

新增一列（**可空**——`ai_task` 是所有 AI 任务的公共表，不是模板专属）：

```ts
templateId: text('template_id'),      // 可空：仅 scene='template_generation' 的任务填写
// 索引：idx_ai_task_template on (template_id, created_at) —— 模板维度的成功率统计
```

- 非模板任务（既有直连调用、未来独立图像工具等）`template_id` 保持 NULL，靠 `scene` 区分场景；模板维度的统计与 `usageCount` 重算一律按 `template_id = ?` 等值（加 `scene`）过滤，NULL 行天然不命中，互不干扰。存量数据与既有 `createTask` 调用方无需迁移。
- 既有 `provider` / `model` 两列对多步管线装不下完整清单，约定：填**主步骤**（产出最终视频那一步）的 provider/model，供任务列表展示与粗粒度统计；创建时刻的完整模型清单在 `options.resolvedPipeline` 快照里。
- **费用口径**：系统只准确记录**积分**消耗——`ai_task.cost_credits`（本任务实扣积分，创建时定格）+ credit 流水（FIFO 扣减/退款明细），两者都是既有机制；**美元成本不记录**，真实花费运营直接看 fal 后台账单。日后若要在系统内核算成本，已查明可行路径：推理请求带 `X-Fal-Tags: task=<id>` 头 + 平台 API `GET /v1/models/usage?source=tagged-estimate` 按任务归集账单实耗（需账号 opt-in、数据有延迟），届时加列回填即可，表结构不用动。

不新建步骤表：步骤状态永远随任务整行读写、从不独立检索，落 JSON 即可。约定（写入文档，服务层保证）：

- `scene = 'template_generation'`（与既有 `ai_task` 场景区分，积分流水可按场景对账）。
- `options`（创建时定格，不再变更）：

```jsonc
{
  "templateId": "…", "templateSlug": "kung-fu-cat",
  "inputs": { "catPhoto": "https://cdn…/creations/u1/t9/input.jpg" },
  "chosenOptions": { "duration": "10s" },
  "resolvedPipeline": { …创建时刻的 pipeline 完整快照（含模型端点、参数、prompt）… },
  "idempotencyKey": "…"          // 幂等键，防双击重复扣费
}
```

- `taskInfo`（运行时可变，兼容既有 `creditId` 字段）：

```jsonc
{
  "creditId": "…",
  "steps": [
    {
      "idx": 0,
      "id": "dress-up",
      "status": "success",
      "providerTaskId": "…",
      "outputUrl": "https://cdn…/creations/u1/t9/step-0.png",
      "startedAt": 1760000000000,
      "finishedAt": 1760000012000,
    },
  ],
}
```

- `taskResult`（成功时）：`{ "videoUrl": "https://cdn…/creations/u1/t9/final.mp4", "durationSec": 10, "aspectRatio": "9:16" }`。

### 4.6 `usageCount`（使用人数/次数）的口径

- 定义为**成功生成次数**：`updateTask` 落 `success` 时 `UPDATE template SET usage_count = usage_count + 1`（SQL 原子自增，不读-改-写）。
- 失败、退款、重试均不计数；这是行业通行的"uses"口径。若运营确需**去重使用人数**，从 `ai_task` 按 `(templateId, distinct userId)` 查询即可，不加列。
- 计数是反范式缓存，漂移时可用 `SELECT count(*) FROM ai_task WHERE template_id=? AND status='success' AND scene='template_generation'` 重算校正（后台提供"重算"入口）。

### 4.7 ER 总览

```
template_term (type=category|tag, slug 词表)
      ▲ slug 数组引用（JSON 列，保存时校验）
      │
template ──1:N──▶ template_revision   （发布快照，只追加）
   │   pipeline JSON ──按 id 引用──▶ ai_model （注册表）
   │
   │ templateId
   ▼
 ai_task ──creditId──▶ credit  （既有：扣费/退款 FIFO）
   └─ options.resolvedPipeline / taskInfo.steps（步骤状态，JSON）
```

---

## 5. 配置规范：单模型契约与描述驱动（运营视角）

现阶段所有特效都能通过**一次模型调用**完成，模板的本质收敛为：

> **模型 + 固定提示词 + 固定参数/参考素材 + 用户输入要求 + 积分价格**

实现采用**描述驱动**（详见 `docs/fal-model-components-research.md`）：模型的一切字段、类型、枚举、媒体角色由登记在 `ai_model.spec` 的**版本化描述（descriptor）**决定，系统不做任何按 capability 的字段猜测。

### 5.0 运营界面

模板编辑页的配置区为两块：

- **模型配置**：选模型（下拉，仅登记了有效描述且 active 的可选，未配置的标注"待配置"）→ 按 descriptor 渲染该模型的表单，只显示模型真正支持的字段；每个媒体字段可指定**来源**——"固定素材"（运营上传，走媒体通道转存 S3）或"用户上传"（生成时由用户提供）。
- **用户输入**：从模型配置中绑定给"用户上传"的字段**自动推导**，运营不单独维护；显示为输入定义清单（类型/必填），可一键解除绑定。用户选项（时长差价等）由运营在字段上显式开放，choices 保留模型原始值（`"5"` 与 `5` 不混用）、显示文案与积分差价。

"高级"链接展示 wire format JSON 作为逃生门；JSON 与图形编辑互转失败时提示且不静默丢弃。

**字段布局规则（消费 fal 自己的 UI overlay，不自行推导）**：fal 模型页内嵌了官方 playground 的 UI 配置——每个字段带 `ui.important` 标记（主区 vs "More"），且枚举/默认值比 queue openapi.json 更全（如 aspect_ratio 的档位、image_size 的预设）。导入时**双源合并**：queue openapi 提供字段基座（顺序 `x-fal-order-properties`、类型、required），模型页 overlay 提供 `important` 标记并补全枚举/默认值；被复杂并集排除的字段若页面声明了枚举则按枚举下拉抢救回来。

布局只有两个区，判定唯一：

- **主列表**（默认可见）⇐ `important == true` **或** 必填；顺序 = 官方字段顺序，不重排、不分组、不分层；
- **Additional Settings**（默认折叠）⇐ 其余字段，同样保持官方顺序。

不再存在自造的杂项表、角色分层或三明治规则——主区/折叠的划分完全由 fal 的策展（overlay）与 required 决定，展示与 fal 官方 playground 一致。overlay 抓取失败时导入降级为纯 openapi 基座（全部字段进主列表），不阻塞导入。

### 5.1 数据契约

| 对象                                          | 存储位置                                           | 说明                                                                                                                                                                    |
| --------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ModelDescriptor`（version 1）                | `ai_model.spec`（JSON text）                       | endpointId、revision（内容标识）、uiProfile、inputSchema 保留片段、`fields[]`（JSON Pointer + role + widget + allowedSources + media 约束）、semanticRules、result 映射 |
| `SingleModelConfig`（version 1, mode single） | `template.pipeline` 列（服务端对外称 modelConfig） | `{ modelId, descriptorRevision, input: Record<字段名, InputValue> }`；InputValue 表达 fixed / user / array / object / spread-user 五种来源                              |
| `TemplateInputSpec`（version 1）              | `template.input_spec` 列                           | 用户输入定义（id/type/cardinality/label/required/accept/…）+ 用户选项（choices 带原始类型 value 与 creditDelta）                                                        |

校验与编译集中在纯函数层 `src/lib/ai-model-config/`：`validateTemplateConfig`（保存/发布：字段声明、来源白名单、媒体类型与基数、必填、重复/悬空/未消费的用户 id、revision 一致性）与 `compileModelInput`（生成时：解析固定值与用户输入、默认值物化、语义规则（如 prompt/multi_prompt 二选一）、完整请求校验）。服务端是最终校验方，客户端反馈与服务端共用同一套函数。

### 5.2 模型登记（源头限定）

`admin/ai-models` 的表单含**描述导入**（一键，按表单 endpoint ID 自动双源拉取：queue `openapi.json` Schema 基座 + 模型页 UI overlay），系统解析 POST body Schema 生成 descriptor 草稿（保留 required/enum/const/default/数值约束、按 `x-fal-order-properties` 排序、按字段指针映射角色与控件；可空并集 `anyOf [T, null]` 解包为类型 + nullable，仅无法解开的复杂并集标记不支持；无 `enum` 但有 ≥2 条字符串 `examples` 的字段物化为枚举——单条 examples 属文档示例，保持自由文本），运营审核角色与来源后保存。没有有效描述的模型显示"待配置"，**不能**被模板选择或发布。描述刷新走显式"审核"动作，不静默替换已发布配置。

## 6. 运行时设计：状态机、幂等、对账

### 6.1 任务状态机

```
pending ──▶ processing ──▶ success
                │
                └────────▶ failed ──▶（credit.revoke 全额退款）
```

步骤级状态在 `taskInfo.steps[]` 内：`pending → submitted → running → success | failed | skipped`。推进事务：更新步骤 → 若全部 success 则任务 success + `usageCount+1`；任一 failed 且重试耗尽则任务 failed + 退款。既有 `updateTask` 的失败退款路径继续生效。

### 6.2 幂等与防重（对抗性用例）

| 攻击/故障             | 对策                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 用户双击 Generate     | API 要求 `Idempotency-Key`；同 key 未完成任务直接返回原任务，不重复扣费                                                                 |
| webhook 重放/重复投递 | 处理前查步骤状态，已是终态直接 200 no-op；推进事务以步骤状态为条件更新（compare-and-set）                                               |
| webhook 伪造          | 验签后才信任：fal 用提交时携带的 `webhook_secret` 校验（其他平台接入时按各自机制补验签）                                                |
| webhook 丢失          | Cron Trigger 每 ~2 分钟扫 `processing` 且最近活动 > 10 分钟的任务，主动调 provider 查询一次再落状态；连续两次对账无进展 → failed + 退款 |
| provider 回调早于落库 | submit 后先持久化 providerTaskId 再等待；回调找不到任务/步骤时按 providerTaskId 反查                                                    |
| 积分双花              | 沿用 credit 模块事务内 FIFO 扣减，无新增路径                                                                                            |

### 6.3 并发与限流

- 每用户同时进行中的任务上限（如 2），超限拒绝——保护 fal 并发配额与成本敞口。
- 上传校验：类型/最小边长按 `inputSpec`；单图大小沿用现有 `INLINE_IMAGE_MAX_KB` / R2 上传限制。
- 内容安全预留钩子（上传图与产出视频各一处 moderation 调用位），合规阶段（04）落地，本方案只留接口。

### 6.4 资产物料约定（R2）

```
templates/<md5>.<ext>            橱窗物料与模型参考素材（§5.0）——后台录入通道
assets/templates/<slug>/…        平台预置素材（参考动作视频、封面源文件）——运行时
creations/<userId>/<taskId>/     input.jpg · step-N.png|mp4 · final.mp4 ——运行时
```

- 产物一律转存 R2 再写库：fal 的交付 URL 会过期，My Creations 需要永久可下载 URL。
- 转存失败按步骤失败处理（可重试的是"转存"而不是重新生成）。
- 生命周期：用户成品默认永久保留；后续可按存储成本政策加清理任务，不在本期。

**橱窗物料录入**：`POST /api/admin/templates/media`，双模式殊途同归——本地文件（multipart，受 `SERVER_ACTIONS_BODY_SIZE_LIMIT` 管，默认 10mb）与外链 URL（JSON `{url}`，服务端拉取转存，硬上限 100MB，不过 multipart）。两路都按 md5 内容寻址落 `templates/`，重复物料去重返回已有 URL；外链一律转存不热链，模板表里落库的自始就是自家地址。编辑页所有媒体字段（封面/预览视频/海报、Samples 各项、模型配置的参考素材）均为"选本地文件 / 粘贴 URL"双通道，转存后输入框替换为 S3 地址，缩略图可点开全尺寸预览。

---

## 7. 积分定价模型

`creditCost`（含变体 delta）由运营按成本加成**人工确定**，公式作为定价时的核算依据；模型单价从 fal 定价页或 `scripts/fal_pricing.py` 实查，不进库：

```
C_model    = Σ steps 模型单价 × 用量（分辨率、时长档位按 fal 定价页实查）
creditCost = ceil( ( C_model × (1 + r_retry) + C_storage ) × (1 + m_margin) ÷ P_credit )

r_retry  重试余量，默认 0.25（按实测失败率调）
C_storage 单次生成摊销的存储+带宽成本（按月账单/月生成量估算）
m_margin 目标毛利率（如 0.5，由定价策略定）
P_credit 单积分美元价值 = 套餐价 ÷ 套餐积分（由 pricing.ts 换算，改套餐即自动传导）
```

- **费用口径**：系统内只记**积分**——任务实扣记在 `ai_task.cost_credits`（创建时定格，改价不影响进行中任务），扣减/退款明细在 credit 流水；美元成本不进系统，真实花费运营直接看 fal 账单。
- **调价链路**：模型价格变了 → 运营查价重算 → 直接改模板 `creditCost` → 下一次生成按新价扣费。
- **首发定价建议**：按"目标毛利不低于 50%、免费注册积分够做 1~2 次"反推每个模板档位；具体数字等首批模型实测成本（fal 账单）出来再定，本文不预设。
- 免费试玩 = 注册送积分（既有 credit GIFT 场景），不引入"模板免费"标志位，避免两套计费口径。

---

## 8. API 与页面改动清单

**公开 API**

| 端点                                   | 说明                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /api/templates`（可并入页面 RSC） | published 列表（名称/封面/预览/类别/标签/usageCount/creditCost），边缘缓存，发布时清缓存 |
| `POST /api/templates/[slug]/generate`  | 鉴权 + inputSpec 校验 + Idempotency-Key + 扣积分 + 建任务                                |
| `GET /api/creations`（既有页改造）     | 当前用户 `ai_task where scene='template_generation'`                                     |
| `POST /api/webhooks/fal`               | 验签 + 幂等推进（其他平台预留同构端点）                                                  |
| Cron Trigger（wrangler 配置）          | 对账扫描                                                                                 |

**页面**

- `/effects` 列表、`/effects/[slug]` 详情+生成器：**新建页面**，RSC 直查 DB；生成器由 `inputSpec` 驱动渲染。
- `/effects/[slug]` metadata：SSR title/description + JSON-LD `VideoObject`（预览视频）——这是 "AI Cat Video Effects" 关键词的 SEO 主阵地，动态 sitemap 同步收录 published 模板。
- 管理后台新增：`admin/templates`（列表/编辑/发布/回滚/重算计数）、`admin/ai-models`（注册表维护：能力/启停/备注/**spec 参数映射**）、`admin/categories` 扩展或新增 `admin/template-terms`（词表维护）。三个表单的必填字段均以红色 `*` 标注（判定口径 = zod schema，有默认值的不标）。模板编辑器为"用户输入 + 模型配置"双卡片形态（§5.0），橱窗媒体录入通道见 §6.4。

---

## 9. 迁移与分期

**Phase 1（先跑通一个真模板）**

1. 三方言 schema 加 4 表 + `ai_task.templateId`；`db:push`。
2. 首批模板经 admin 后台录入（`previewKind` 诚实标注口径随录入带入），必要时辅以种子脚本。
3. fal 适配器（queue + webhook）+ 执行引擎（线性步骤、幂等、退款、对账 cron）。
4. 首批特效（如 Kung Fu Cat、Screaming Cat）按**单模型**接入（§5.0），实测成功率/成本/时长；确需串联多模型再启用 §5.2 预留格式。
5. 生成器与 My Creations 切换到真实任务流。

**Phase 2（规模化运营）**

- 变体定价（duration/resolution）；相关推荐（按 tag 交集）；标签 SEO 聚合页评估；moderation 钩子落地（配合 04 合规阶段）；其他平台适配器（如 Replicate）按需再排。

**明确不在本方案内**：模板评论/收藏、UGC 模板、模板 A/B 实验框架——有真实需求再立项。

---

## 10. 对抗性自检（风险与对策汇总）

| #   | 风险                            | 对策                                                           | 落点              |
| --- | ------------------------------- | -------------------------------------------------------------- | ----------------- |
| 1   | 坏配置发布拖垮线上模板          | 发布快照 + 一键回滚；保存时 zod 校验管线、校验模型 active      | template_revision |
| 2   | 模型端点被供应商下线/涨价       | 注册表 kill-switch + 引用反查；涨价由运营查价后调 `creditCost` | ai_model          |
| 3   | webhook 丢失导致任务悬挂        | Cron 对账 + 超时判失败退款                                     | §6.2              |
| 4   | webhook 伪造/重放               | 验签 + 步骤级 compare-and-set                                  | §6.2              |
| 5   | 重复扣费                        | Idempotency-Key + 事务内扣减                                   | §6.2              |
| 6   | provider URL 过期致成品失效     | 产物强制转存 R2                                                | §6.4              |
| 7   | 词表 slug 悬空                  | 保存校验 + 渲染兜底显示 slug                                   | §4.3              |
| 8   | usageCount 漂移                 | SQL 原子自增 + 后台按 ai_task 重算                             | §4.6              |
| 9   | 用户并发刷量打爆配额/成本       | 用户并发上限 + 注册送积分额度天然封顶                          | §6.3              |
| 10  | 提示注入（用户输入拼进 Prompt） | 用户输入只走结构化通道，不进 Prompt 文本                       | §5.2              |

## 11. 开放问题（等实测/决策，不阻塞建表）

- 首批模型选型未锁定（Kling / Veo / Wan 等按猫咪一致性、动作自然度实测再定）——注册表结构不依赖具体选型。
- fal 账号并发与日配额的具体档位，影响并发上限与重试参数默认值。
- `usageCount` 展示格式（1.2k uses）与"展示门槛"（低于多少次不展示）——纯前端策略。
- 未来多语言：模板文案为英文单语，如需多语再引入 translations 表，不影响本结构。
