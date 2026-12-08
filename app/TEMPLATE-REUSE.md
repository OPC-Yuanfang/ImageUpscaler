# 模板复用说明（业务开发 Agent 必读）

源码基线：`965c50d84cbf6325817f36ce72beee22006a9d55`；核对范围与工作区状态见文末“文档核对记录”。

## 首次接入只读这些

先读第 1 节、第 3 节，以及第 2 节中本次使用能力对应的入口，即可开始接入。配置时查第 4 节，需求与基线语义有差异时查第 5 节，按第 6 节确定验证范围。未使用的供应商、数据库和能力无需阅读或验证。

写作类任务（新 API、新页面、加翻译 / 导航 / 数据表 / 环境变量）不需要读源码样例：在下表定位做法，直接复制第 7 节对应骨架开工。骨架与源码不一致时以源码为准并回报差异。

### 场景速查

| 本次要做的事                  | 直达做法                                          |
| ----------------------------- | ------------------------------------------------- |
| 新增业务 API                  | 第 7.1 + 第 3 节共同前置                          |
| 业务扣积分（直接消费）        | 第 3 节路径 A + 第 7.2                            |
| AI 工具（任务内置扣费）       | 第 3 节路径 B + 第 7.3                            |
| 余额不足引导购买              | 第 3 节「余额不足：复用购买与订阅入口」           |
| 新页面（服务端 + 客户端表单） | 第 7.4                                            |
| 前端调用应用 API              | 第 7.5（`/api/auth/*` 例外见该节）                |
| 加翻译文案                    | 第 7.6                                            |
| 加设置页导航项                | 第 7.7                                            |
| 新建数据表                    | 第 7.8 + AGENTS.md「Schema change workflow」      |
| 加 / 改套餐与价格             | 第 4 节「套餐与支付商」                           |
| 加环境变量                    | 第 7.9                                            |
| 后台可配置项                  | 第 2 节「后台配置 / 自定义配置」                  |
| 图片上传                      | 第 2 节「图片上传」                               |
| 重写落地页 / 换品牌           | AGENTS.md「Template Philosophy」+ 第 5 节可改范围 |

以本文所列基线为接入依据；调用前仅定点核对实际使用连接点的当前参数、归属校验及相关变更，不重新验证全文。发现入口不存在、实际行为冲突或相关源码已变化时，再追踪对应实现。

本文所有文件路径均相对模板根目录；模板复制到业务项目的 `app/` 后，仍从该目录解析。页面 URL 省略 locale 前缀；页面导航使用 `src/core/i18n/navigation.ts` 的 `Link` / router，API 不加 locale。

## 1. 执行原则

- 基础模块是复用基线。新增业务先调用现成页面、API、服务；页面换设计时保留既有业务调用，不另建平行的鉴权、订单、订阅或积分状态。
- 只定点阅读此次连接点。不重新选型、不比较未使用供应商、不开展全模块审计。仅在可复现故障、明确需求不兼容或改动影响基础行为时追踪相关实现。
- 本文列出的限制是模板适用边界，不自动构成修复或重构任务。仅当本次明确需求依赖不同语义时，报告具体差异及必要扩展范围。
- 明确区分页面展示、配置调整、业务扩展、基础行为修改。后两类先说明与现有语义的差异及影响，不默默重构。
- 通用复用规则以本文为真源；仓库开发约束、模块依赖及部署限制见 [AGENTS.md](AGENTS.md)。

## 2. 能力入口：找到即可接入

应用 API 响应见 `src/lib/resp.ts`：成功 `{code:0,message:'ok',data:...}`，错误 `{code:-1,message:...}`，分页 `data:{items,total}`。务必检查 `code`，不能仅检查 HTTP 200。`respData(null)` 实际变成 `data:[]`。better-auth 的 `/api/auth/*` 使用其自身响应协议，客户端方法检查 `result.error`，不套应用的 `code`。

### 账号、会话与保护

页面源码统一位于 `src/app/[locale]/(auth)/`；客户端方法均从 `src/core/auth/client.ts` 导出（`sendVerificationEmail` 使用 `authClient` 对象）。服务端为 `src/core/auth/index.ts:getAuth`，路由桥接为 `src/app/api/auth/[...all]/route.ts`（GET / POST）。以下 auth 子路径由该桥接交给 better-auth；优先调用既有客户端，不手写协议。

| 能力            | 页面 / 组件                                                             | API / 最小调用                                                                                                                                                                                                  | 配置与语义                                                                                                                           |
| --------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 注册            | `/sign-up`，`sign-up/page.tsx`                                          | POST `/api/auth/sign-up/email`；`signUp.email({name,email,password})`                                                                                                                                           | DB `email_auth_enabled`；注册 hook 已授默认角色并调用赠送积分。邀请限制另见下文                                                      |
| 登录            | `/sign-in`，`sign-in/page.tsx`                                          | POST `/api/auth/sign-in/email`；`signIn.email({email,password})`；社交 `signIn.social({provider,callbackURL})`                                                                                                  | Google/GitHub 凭据来自 auth 路由的 DB configs；页面保留 `callbackUrl` 返回机制                                                       |
| 退出            | `src/components/site-user-menu.tsx`、`user-menu.tsx`                    | POST `/api/auth/sign-out`；`await signOut()`                                                                                                                                                                    | 不自行删除 Cookie 或另存登录标志                                                                                                     |
| 会话读取        | 以上页面及 `src/components/app-layout.tsx`                              | GET `/api/auth/get-session`；客户端 `useSession()` / `authClient.getSession()`；服务端 `getAuth().api.getSession({headers:await headers()})`                                                                    | 服务端以 `session?.user` 为准；客户端 hook 有 `isPending`                                                                            |
| 登录保护        | `AppLayout`；`src/app/[locale]/settings/layout.tsx`、`admin/layout.tsx` | 服务端照 `src/app/api/credits/route.ts` 检查会话；后台再调用 `src/modules/rbac/service.ts:hasPermission(userId,permission)`                                                                                     | AppLayout 是客户端门禁，不能替代 API 认证和资源归属检查；后台 API 各自检查权限                                                       |
| 找回 / 重置密码 | `/forgot-password`、`/reset-password`                                   | POST `/api/auth/request-password-reset`：`requestPasswordReset({email,redirectTo})`；POST `/api/auth/reset-password`：`resetPassword({newPassword,token})`                                                      | 邮件发送读取 `getAllConfigs()`；缺邮件配置可能只记录日志，页面成功不等于邮件送达                                                     |
| 邮箱验证        | `/verify-email`                                                         | POST `/api/auth/send-verification-email`：`authClient.sendVerificationEmail({email,callbackURL})`；邮件链接 GET `/api/auth/verify-email`；POST `/api/user/is-email-verified` 无需请求体，返回 `{emailVerified}` | DB `email_verification_enabled==='true'` 且所选邮件商配置完整才开启；注册/登录页显式请求发送；链接有效期 24h；进程内按邮箱 60 秒节流 |

邮件真源：`getAuth` 中 `getEmailProvider`。管理配置 `email_provider` 选择 `resend`（`resend_api_key`、`resend_email_from`）或 `cloudflare`（`cloudflare_email_api_token`、`cloudflare_email_account_id`、`cloudflare_email_sender_email`）。不要将邮件 SDK 的存在视为已配置完成。

邀请与会员是额外连接点：GET `/api/user/info` 返回 `{id,name,email,image,plan,trialEndsAt,authorized,needsInvite}`，调用 `src/modules/invite-codes/service.ts:getUserPlan`。AppLayout 根据 `needsInvite` 引导 `/redeem-invite`。会话存在不等于已取得邀请码资格或业务会员权限；需要同样规则的新服务端入口必须显式检查，不依赖页面跳转。

### 套餐、支付、订阅

| 能力            | 页面 / 组件                                                                                                                   | API / 参数与返回                                                                                                                                                | 服务入口及关键语义                                                                                                                                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 套餐展示        | `/pricing` → `src/blocks/pricing.tsx:Pricing` → `src/components/pricing-table.tsx:PricingTable`；`payment-provider-modal.tsx` | GET `/api/config/public` 读取可公开开关；套餐目录无专用读取 API                                                                                                 | `src/config/pricing.ts:getPricingProduct(productId)`、`listPricingProducts()`；展示与计费一致性见第 4 节                                                                                                                                                          |
| 创建结账        | `Pricing` 的 `startCheckout`                                                                                                  | POST `/api/payment/checkout`，JSON `{product_id:'starter_monthly',payment_provider:'stripe',redirect:'/settings/billing'}`；后两项可省略；返回 `{checkout_url}` | `src/modules/payment/service.ts:createCheckout({userId,userEmail?,paymentOrder,provider?,productName?,planName?,credits?,creditsValidDays?})` 返回 `CheckoutSession`；API 从目录补齐 `paymentOrder`，服务创建供应商结账并保存订单。业务页面直接用 API，不自行建单 |
| 支付返回        | 返回 `/settings/billing` 或同源 redirect                                                                                      | GET `/api/payment/callback?order_no=...&redirect=...`，响应重定向                                                                                               | 同服务 `handlePaymentCallback(orderNo)` 查供应商并复用成功处理；结账服务自动装配 URL，不自行拼接替换；跳转成功不代表已付款，读取本地订单/订阅确认                                                                                                                 |
| webhook         | 无页面                                                                                                                        | POST `/api/payment/notify/[provider]`，接收供应商原始 Request                                                                                                   | 同服务 `handleWebhook({req,provider})` 验证解析后路由事件；成功处理内事务更新订单、建订阅、发积分；真实错误返回供应商重试信号。业务不得再发权益                                                                                                                   |
| 订单查询        | `/settings/payments`；后台 `/admin/payments`                                                                                  | GET `/api/user/orders?page=1&pageSize=20`，可选 `paymentType,status,search`；返回分页订单摘要（含 `orderNo,status,amount,currency,invoiceUrl` 等）              | 同服务 `getUserOrders(userId)` 返回该用户订单数组；分页 API 自行查询且按会话限用户                                                                                                                                                                                |
| 当前 / 历史订阅 | `/settings/billing`                                                                                                           | GET `/api/user/subscriptions/current` 返回订阅行；无记录实际为 `[]`；GET `/api/user/subscriptions` 分页历史                                                     | `src/modules/subscriptions/service.ts:getCurrentSubscription(userId)`、`getSubscriptions({userId?,status?,page?,limit?})`；当前只取 active / pending_cancel / trialing 最新一条，不以日期额外判断到期                                                             |
| 取消订阅        | `/settings/billing`                                                                                                           | POST `/api/user/subscriptions/cancel`，`{subscriptionNo}`；返回更新后的订阅                                                                                     | `src/modules/payment/service.ts:cancelUserSubscription({userId,subscriptionNo})` 校验归属、调用支付商取消后写状态。不要仅调用订阅 CRUD 假装取消扣款；具体语义见第 5 节                                                                                            |

未提供：通用升降级/按比例补差价产品入口、通用退款及追回权益闭环。PayPal 虽有 `src/core/payment/paypal.ts` 和管理测试/前端选项，但当前 `getPaymentManager` 未注册 PayPal，不能按已接通结账能力使用。

### 积分、后台、任务、存储

| 能力            | 页面 / API                                                                                                                                          | 实际服务导出与最小参数                                                                                                                                                                                                                      | 关键语义 / 配置                                                                                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 查询余额 / 流水 | `/settings/credits`；GET `/api/credits` → `{balance,history}`；GET `/api/user/credits?page=1&pageSize=20` → 分页流水，可选 `transactionType,search` | `src/modules/credits/service.ts:getBalance(userId)` → number；`getHistory(userId,limit=50)` → 行数组                                                                                                                                        | 余额只统计有效 grant 的剩余量；列表流水不等于可用余额                                                                                             |
| 消费            | 通用客户端消费 API 未提供                                                                                                                           | 同服务 `consume({userId,credits,scene?,description?,metadata?,tx?})` → `{success,consumedCredit?}`                                                                                                                                          | 在可信服务端定价并校验为正值；保存 `consumedCredit.id` 供失败补偿，不能信任客户端传入的 userId / 成本                                             |
| 返还            | 通用客户端返还 API 未提供                                                                                                                           | 同服务 `revoke(consumeCreditId)` → 无业务返回值                                                                                                                                                                                             | 按消费明细恢复原 grant，不新发积分；详细限制见第 5 节                                                                                             |
| 新用户赠送      | `/admin/settings` 配置；注册成功 hook 自动执行                                                                                                      | 同服务 `grantForNewUser({userId,userEmail?,configs})`                                                                                                                                                                                       | `initial_credits_enabled`、`initial_credits_amount`、`initial_credits_valid_days`、`initial_credits_description`；不要在业务首页/每次登录重复调用 |
| 后台配置        | `/admin/settings`；GET / POST `/api/admin/config`，POST 为配置键值对象                                                                              | `src/modules/config/service.ts:getAdminConfigs()`、`saveConfigs(configs)`、`getAllConfigs()`、`getConfig(name)`                                                                                                                             | GET 需 `admin.settings.read`，POST 需 `admin.settings.write`；secret 显示脱敏；基础数据库及 auth_secret 等受保护，不能经管理台写入                |
| 自定义配置      | 同页；GET / POST `/api/admin/config/custom`                                                                                                         | 同服务 `getCustomConfigs()`、`replaceCustomConfigs(pairs)`，pairs 为 `{key,value}[]`                                                                                                                                                        | 替换整个自定义集合会删除未提交的旧自定义键；不可覆盖保留键；不是套餐定价入口                                                                      |
| AI 任务记录     | 成品生成页面、生成/查询/回调 API **未提供**                                                                                                         | `src/modules/ai-tasks/service.ts:createTask({userId,mediaType,provider,model,prompt,costCredits?,options?})` → task 行；`updateTask({taskId,status,taskResult?})`；`findTask(taskId)`；`getTasks({userId,mediaType?,status?,page?,limit?})` | createTask 内事务建任务并扣积分，余额不足抛错；FAILED 更新尝试自动 revoke；不会自动发起模型任务或轮询                                             |
| AI 供应商接线   | 无通用产品入口；后台设置测试不是业务生成接口                                                                                                        | `src/core/ai/index.ts` 导出 `AIManager`、`aiManager` 和 Replicate/Gemini/Fal/Kie Provider；接口见 `src/core/ai/types.ts`：`generate({params})`、可选 `query({taskId,mediaType?,model?})` → `AITaskResult`                                   | manager 默认无已注册 Provider；调用方需按使用的模型接线。`replicate_api_token` 有环境兜底；其他管理台模型配置不代表已自动装配到业务 manager       |
| 图片上传        | POST `/api/storage/upload-image`，登录后 multipart 重复字段 `files`；返回 `{urls,results:[{url,key,filename,deduped}]}`                             | `src/modules/storage/service.ts:isStorageConfigured()`、`getStorage()` → storageManager；`uploadFile({body,key,contentType,disposition?})`                                                                                                  | 只接受 image MIME；已配 S3 兼容存储按内容 hash 去重；未配则返回 data URL，调用方负责持久化，默认每图 2048KB；不是任意文件上传产品 API             |

后台账号授权复用 `pnpm rbac:init` 和 `pnpm rbac:assign`（脚本为 `scripts/init-rbac.ts`、`scripts/assign-role.ts`，执行前查看参数）。不要绕过 `hasPermission`，也不要给业务用户默认管理员角色。

## 3. 新工具最短接入流程

### 共同前置：认证、归属与余额

API 骨架（会话读取、respData/respErr、错误收口）直接复制第 7.1，无需读源码样例。所有 owner 使用 session user id，按需附加邀请/会员/权限判断；客户端复用 `useSession`、`AppLayout`。查询或更新已有资源前校验其归属。

`getBalance(session.user.id)` 用于展示/预提示，实际是否允许执行以扣费结果为准。下面两条计费路径按是否使用任务服务内置扣费**二选一**，不是依次执行；同一次操作不得两边都扣费。

### 路径 A：直接消费积分的业务

1. 调用 `consume({userId:session.user.id,credits:服务端确定的正数,scene:业务标识})`；`success:false` 时停止该次业务执行。
2. 成功后保存 `consumedCredit.id`，执行业务。若随后失败，由业务按保存的消费 ID 调用一次 `revoke`；不要另发 grant 作为补偿。
3. 此路径不再用带 `costCredits` 的 `createTask` 扣费。需要任务服务内置计费时，改走路径 B。

### 路径 B：复用 AI 任务服务内置计费

1. 调用 `createTask`，传 `costCredits` 即已扣费，不能预先再 `consume`。任务插入与扣费同一事务，余额不足抛错并回滚。返回 task 是插入时的行（`pending`），不保证包含后来写入的 `taskInfo.creditId`；需要时 `findTask(task.id)` 重读。
2. 业务入口选择配置好的 Provider、调用 `generate`，实现本次需要的结果查询/回调。模板未提供完整模型执行编排，也没有自动保存外部 taskId 关联的处理；`options` 参数当前未被写入。
3. 为本次业务明确外部 taskId 的持久化位置及结果更新方式，不默认把结果字段当关联表。若使用现有 `taskResult` JSON 字段，固定数据结构：`updateTask` 在传入 truthy 的 `taskResult` 时会 **JSON 整体替换，不做合并**；省略时保留原值。每次写入都须显式保留所需关联，避免轮询或终态结果覆盖外部 taskId。内部 `taskInfo.creditId` 是扣费凭证，不要覆盖；不要把两者混为同一字段。
4. 查询时先 `findTask` 并校验 `task.userId===session.user.id`，或用限用户的 `getTasks`；解析 JSON 结果字段展示。模型最终成功调用 `updateTask({taskId,status:AITaskStatus.SUCCESS,taskResult})`；失败调用 FAILED，服务内部会尝试返还，调用方不再额外 `revoke`。异常与供应商失败都要收口；CANCELED 不自动返还，补偿及状态边界见第 5 节。模板未提供补偿重试队列，需验证本次业务状态闭环。

### 余额不足：复用购买与订阅入口

引导 `/pricing` 或复用 `Pricing` 的结账调用。只发 `product_id` 及可选 provider/同源 redirect；跳转 `data.checkout_url`。回来重新查 `/api/credits` 和 `/api/user/subscriptions/current`；不要按 URL 成功标志建单、建订阅或发权益。

以上只补本次工具缺失的业务执行与结果入口，不另造鉴权、积分账本或订阅系统。

## 4. 配置真源与生效时机

### 套餐与支付商

- **计费权威**：`src/config/pricing.ts:pricingCatalog`，包含 `productId`、`type`、`priceInCents`（最小货币单位）、`currency`、`credits`、`creditsValidDays`、`plan.interval/intervalCount`。API 忽略客户端价格/额度/周期。
- **展示是另一份静态配置**：`src/blocks/pricing.tsx` 的 groups/价格/额度，加 `src/config/locale/messages/{en,zh}/landing.json` 的套餐文案。当前并非自动从目录生成；修改套餐要同步核对 productId、价格、额度、周期和文案。诸如“无限积分”只是展示，实际发放有限目录额度。
- 管理台不能改目录价格；`${provider}_test_amount` 为结账金额覆盖（正整数最小单位），**保留目录积分额度**。当前实际 `order.amount` 也存覆盖后的 chargeAmount，不能依源码注释声称订单仍记原价；上线前核对测试金额开关。
- `src/modules/payment/service.ts:getPaymentManager`（内部函数）读取 `getAllConfigs()` 装配实际商户，业务直接调用 checkout API。前端的 `${provider}_enabled` 决定展示，不等于后端通用启用校验；例如 Stripe 后端按凭据注册，Creem 还要求 `creem_enabled==='true'`。
- 商品映射为 DB 配置 `creem_product_ids_mapping` / `waffo_product_ids_mapping`，JSON 形如 `{"starter_monthly":"<provider-product-id>"}`。未映射时退回模板 productId，并不保证支付商接受。Stripe 当前按传入金额/plan 创建，无同名商品映射机制。
- webhook 通知地址为 `<app-url>/api/payment/notify/<provider>`；支付宝/微信还读 `alipay_notify_url` / `wechat_notify_url`。返回地址由 checkout/service 自动生成，基于 `configs.app_url`；需确保公网域名与商户设置一致。签名配置以服务构造参数为准：Stripe 优先 `stripe_webhook_secret` 再 `stripe_signing_secret`；Creem `creem_signing_secret`；Waffo `waffo_webhook_public_key`。
- Waffo 现有配置工具 `scripts/waffo-setup.ts`，环境白名单 `scripts/waffo.config.{test,prod}.jsonc`（按需生成，参考 `scripts/waffo.config.example.jsonc`）；`--env=test` 用 `.env.development`，`--env=prod` 用 `.env.production`，涉及外部商品和 DB 写入，只有明确配置任务才执行。

### 环境、DB 与管理台

| 读取位置                                 | 实际来源及优先级                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/config/index.ts:envConfigs`         | 模块加载时由 `process.env` 映射成小写键；只映射声明的变量，不是任意环境变量都能进配置                                      |
| `getDbConfigs()`                         | DB `config` 表；内存缓存 1h，读取失败返回 `{}`                                                                             |
| `getAllConfigs()` / `getConfig()`        | `{...envConfigs,...dbConfigs}`，DB 覆盖 env，包括空字符串                                                                  |
| auth 路由                                | 特别使用 `getDbConfigs()` 传 `getAuth(configs)`，不能假定社交登录/开关都有 env fallback；auth_secret 始终直接读 envConfigs |
| `getStorage()` / `isStorageConfigured()` | 直接读 envConfigs 的 STORAGE 映射，不读 DB；后台存储测试通过不证明业务上传已配置                                           |
| 管理台                                   | 字段定义 `src/modules/config/settings.ts`，API 写同一 config 表；不是独立第四层配置                                        |

最少本地启动（新业务项目首次初始化时执行）：

```bash
cp .env.example .env.development
# 在本地填写占位项，勿在聊天/日志中输出密钥
pnpm install
pnpm db:setup
pnpm db:push
pnpm dev
```

最少变量为 `NEXT_PUBLIC_APP_URL=http://localhost:3000`、`NEXT_PUBLIC_APP_NAME=<业务名>`、`DATABASE_PROVIDER=sqlite`、`DATABASE_URL=file:data/local.db`、`AUTH_SECRET=<本地生成值>`。按使用范围补 `STRIPE_SECRET_KEY` / `STRIPE_SIGNING_SECRET`、`RESEND_API_KEY` / `RESEND_EMAIL_FROM`、`STORAGE_ENDPOINT` / `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` / `STORAGE_BUCKET` / `STORAGE_PUBLIC_DOMAIN`、`REPLICATE_API_TOKEN`；精确环境映射看 `src/config/index.ts`，管理字段看 settings.ts。不使用的供应商无需配置或测试。

- `scripts/with-env.ts` 与 `scripts/db-setup.mjs`：已有非空进程变量优先；指定 `ENV_FILE` 时只加载该文件，否则依次 `.env.{NODE_ENV}.local` → `.env.{NODE_ENV}` → `.env.local` → `.env`，先填入的非空值保留；NODE_ENV 默认 development。开发统一用 `.env.development` 避免多文件冲突。
- `pnpm dev` 实际为 `vinext dev`，不是 `next dev`，不经过 with-env 包装；当前安装的 vinext CLI（`node_modules/vinext/dist/config/dotenv.js`）顺序为已有进程变量 → `.env.development.local` → `.env.local` → `.env.development` → `.env`，已有值（包括空字符串）不覆盖；与脚本顺序不同，避免同名冲突。Workers 构建的驱动选择还由 `vite.config.ts` 优先读取 `wrangler.jsonc` 的 `vars.DATABASE_PROVIDER`；Workers 的 DB/Hyperdrive 绑定见 AGENTS.md，不将本地 DATABASE_URL 当作远端绑定。
- `pnpm db:setup` **会覆盖** `src/config/db/schema.ts`，`pnpm build` 的 prebuild 也会执行它；新增表需同步所用 dialect 模板，不能只改工作副本再构建。不要对已有业务 schema 无检查地重复 setup。
- 改环境配置需重启本地进程；前端静态变量、套餐、代码修改生产需重新构建交付。DB 保存会清当前实例缓存，后台 config API 还调用 `revalidatePath`；其他实例/直接 DB 改值可能等待至 1h。
- PaymentManager 仅按部分配置键变化重建，不覆盖所有签名密钥等字段；更换支付凭据/环境/签名配置后重启实例可避免旧 manager。Storage manager 只初始化一次，也需重启；auth 仅对部分配置变化重建，不承诺所有配置即时热更新。

## 5. 改动边界与商业语义

通常可改：`src/blocks/` 的品牌展示和组合、`src/app/[locale]/page.tsx` 与业务页面、`src/config/locale/messages/` 文案、`public/` 品牌资源、settings/admin layout 导航、`src/config/pricing.ts` 套餐和对应展示。新增业务放 `src/modules/<feature>/service.ts` 和薄 API，优先复用 `src/components/`；shadcn UI 与模块依赖约束按 AGENTS.md。

通常直接复用：`src/core/auth/`、`src/core/payment/`、`src/core/db/`、`src/modules/payment/`、`subscriptions/`、`credits/`、`rbac/`、`config/`，以及已有 API、账号页、设置/后台入口。修改这些基础行为必须说明影响，不能借换皮重建。

必须先报告需求差异的语义：

- **消费顺序**：代码实际 `orderBy(asc(credit.expiresAt))`，不是按创建时间 FIFO。无到期值 NULL 的排序依数据库方言，不能承诺“永久积分最后消费”或同到期先入先出。只消费 active、remaining>0 且未过期 grant；过期记录无需先改状态便被余额/消费排除。大规模积分批次（循环最多 10×1000）或特殊并发保证属于需额外确认的边界，不声称支持任意账本规模。
- **有效期**：`calculateCreditExpirationTime` 在 validDays 缺省/<=0 时返回 null（永不过期），即使有订阅 periodEnd 也如此；validDays>0 且有 periodEnd 时直接用 periodEnd，否则 now+days。默认目录未设 validDays，不能声称订阅积分每月清零。年付额度按年付目录一次发，不是自动每月拆发。
- **失败返还**：`revoke` 恢复原 grant 的 remaining，不延长原有效期，所以恢复不一定增加可用余额；已标 deleted 的消费串行再返会跳过，不应当作有严格并发幂等保证。AI `updateTask(FAILED)` 才尝试返还，CANCELED 不自动返；任务状态更新和返还不是一个事务，返还异常被捕获，不保证自动重试或状态机防回退。需要严格补偿/并发终态保证时先报告差异。
- **取消订阅**：服务接受 canceled/expired 为已结束直接返回，否则调用商户并采用其状态；Stripe 使用立即 cancel，Creem 调 cancel 端点，Waffo 可返回 pending_cancel。不能统一承诺“期末取消仍可用”。取消本身不退款、不追回已发积分；当前订阅查询也不按日期裁定权限。
- **续费**：webhook 的成功 renewal 更新周期、建续费订单、按已存订阅 creditsAmount/validDays 发积分；不重新读最新目录，不自动回收旧额度。按 provider+transactionId 检查重复（有 transactionId 才检查）；不要另建定时发放。未提供自动补漏对账、通用退款追回、升级补差价等完整商业流程。
- **一次性 lifetime**：目录 type 是 one-time，发有限积分；没有仅凭 lifetime 文案建立永久订阅资格的逻辑。多个订阅也不会由 current 查询自动合并权益。需要会员、配额、团队共享、冻结预扣等新语义时明确设计差异，不能假定已有支持。

## 6. 验证边界与停止条件

- 新业务验证新增功能闭环、实际使用连接点及关联影响；未改基础模块，无需重新展开所有商户/数据库/模型完整矩阵。
- 按 AGENTS.md，代码改动后执行 `pnpm build`；注意其 prebuild 会复制 schema。`pnpm lint`、`pnpm format:check` 是 package.json 已有检查入口，按改动选用；仅文档可用 `pnpm exec prettier --check AGENTS.md TEMPLATE-REUSE.md` 做定点格式检查，不必跑全仓 format。
- 仅 schema 变动才按开发/生产流程使用 db 命令；生产迁移遵守 AGENTS.md 的审阅要求。无需为了接 UI 重建数据库。
- 缺支付、邮件、模型配置时，记录变量/管理字段缺项与未验证范围，停止依赖该配置的真实调用和验证，不反复尝试；继续完成可独立执行的页面、接线和本地检查。交付区分实现完成、模拟验证和真实服务验证未完成，是否满足阶段交付由本次任务验收标准决定。模拟返回不能证明真实扣款、发信或模型已通过；后台测试也不能代替产品全链路。
- 真实故障先分配置缺失（包括配置源/缓存）、接入错误（参数、会话、归属、重复扣费）、模板缺陷；只定位相关入口。超出现有语义先记录差异与需确认事实，再决定扩展。
- 交付前自检实际使用的路径/导出/参数、SDK 与产品边界、重复扣费/权益风险及配置来源。只报告实际执行过的验证，不读取或输出真实密钥、Token、Cookie。

## 7. 代码骨架（直接复制，不读样例源码）

以下骨架逐字对照源码并标注出处，常规写作任务复制后改业务字段即可；语义边界不在本节展开（见第 2、3、5 节）。本节维护规则见末尾。

### 7.1 业务 API 路由

源：`src/app/api/credits/route.ts`。业务逻辑放 `src/modules/<feature>/service.ts`，路由保持薄包装。

```ts
import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { myAction } from '@/modules/my-feature/service';
import { respData, respErr } from '@/lib/resp';

export async function POST(req: Request) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      return respErr('Unauthorized');
    }

    const { input } = await req.json();
    // owner 一律用 session.user.id；查询/更新已有资源前校验归属
    const result = await myAction({ userId: session.user.id, input });
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Failed');
  }
}
```

### 7.2 直接消费积分（路径 A）

源：`src/modules/credits/service.ts` 的 `consume` / `revoke`。返还语义限制见第 5 节「失败返还」。

```ts
import { consume, revoke } from '@/modules/credits/service';

const { success, consumedCredit } = await consume({
  userId: session.user.id,
  credits: 10, // 服务端定价的正数，不信任客户端
  scene: 'my-tool',
  description: '生成一张图',
});
if (!success) {
  return respErr('Insufficient credits'); // 停止本次业务执行
}
// 后续业务失败时凭保存的消费明细返还一次；不要另发 grant 作为补偿
await revoke(consumedCredit!.id);
```

### 7.3 AI 任务内置扣费（路径 B）

源：`src/modules/ai-tasks/service.ts` 的 `createTask` / `updateTask`。`taskResult` 整体替换、`taskInfo.creditId` 不可覆盖等边界见第 3 节路径 B。

```ts
import {
  AITaskStatus,
  createTask,
  updateTask,
} from '@/modules/ai-tasks/service';

// 传 costCredits 即已扣费（同一事务），不得再预先 consume
const task = await createTask({
  userId: session.user.id,
  mediaType: 'image',
  provider: 'replicate',
  model: 'xxx',
  prompt,
  costCredits: 10,
});
// 成功：taskResult 整体替换，写入前带上需保留的外部 taskId
await updateTask({
  taskId: task.id,
  status: AITaskStatus.SUCCESS,
  taskResult: { providerTaskId, url },
});
// 失败：内部自动尝试返还，调用方不再 revoke
await updateTask({ taskId: task.id, status: AITaskStatus.FAILED });
```

### 7.4 新页面（服务端 + 客户端表单拆分）

页面放 `src/app/[locale]/<feature>/page.tsx`，默认服务端组件，交互部分拆同目录 `'use client'` 文件（AGENTS.md 关键模式）。导航用 `@/core/i18n/navigation` 的 `Link`（自动带 locale）。完整客户端页面样例参考 `src/app/[locale]/settings/credits/page.tsx`。

```tsx
// page.tsx（服务端）
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { MyFeatureForm } from './form';

export default async function Page() {
  const t = await getTranslations('my-feature');
  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <MyFeatureForm />
    </div>
  );
}

// form.tsx（客户端）
('use client');

export function MyFeatureForm() {
  const t = useTranslations('my-feature');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setLoading(true);
    const res = await fetch('/api/my-feature', {
      method: 'POST',
      body: JSON.stringify({ input: '...' }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setLoading(false);
    if (res?.code !== 0) {
      // 展示 res.message；缺配置/余额不足的处理见第 6 节停止条件
      return;
    }
    // 使用 res.data
  };

  return <button disabled={loading}>{t('submit')}</button>;
}
```

### 7.5 前端调用应用 API 的固定检查

源：`src/app/[locale]/settings/credits/page.tsx`。应用 API 必须检查 `code`，不能只看 HTTP 200（协议见第 2 节开头）。例外：`/api/auth/*` 是 better-auth 协议，客户端方法检查 `result.error`，不套此模式。

```ts
const res = await fetch('/api/credits').then((r) => r.json());
if (res?.code === 0) {
  // 使用 res.data
}
```

### 7.6 加翻译文案

源：`src/config/locale/index.ts`。往既有 namespace（`common` / `settings` / `landing` / `admin` / `cookies`）加 key 只改对应 JSON；新建 namespace 才需要登记路径。en / zh 两侧都要加。

```json
// src/config/locale/messages/en/my-feature.json
{ "title": "My Feature", "submit": "Run" }
```

```ts
// src/config/locale/index.ts —— 仅新 namespace 需要
export const localeMessagesPaths = [
  'common',
  'settings',
  'admin',
  'landing',
  'cookies',
  'my-feature',
];
```

### 7.7 加设置页导航项

源：`src/app/[locale]/settings/layout.tsx` 的 `navItems`。label 走 `settings.json` 的 `nav` 下新 key；后台导航同理在 `src/app/[locale]/admin/layout.tsx`。

```tsx
{
  href: '/settings/my-feature',
  label: t('settings.nav.my_feature'),
  icon: Sparkles, // lucide-react 图标
  group,
},
```

### 7.8 新建数据表

在三个 dialect 模板的「Custom tables」区各加一份（`db:setup` 与 build prebuild 会用模板覆盖 `schema.ts`，只改工作副本会被冲掉）；列类型按 dialect 调整，参考区内已有的 `invite_code` 示例。开发期 `pnpm db:push`；生产走 `db:generate` + 审阅 + `db:migrate`（AGENTS.md「Schema change workflow」）。

```ts
// src/config/db/schema.{sqlite,postgres,mysql}.ts — Custom tables 区
export const myRecord = table(
  'my_record',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    content: text('content').notNull().default(''),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('idx_my_record_user').on(t.userId)]
);

export type MyRecord = typeof myRecord.$inferSelect;
export type NewMyRecord = typeof myRecord.$inferInsert;
```

### 7.9 加环境变量

`src/config/index.ts` 的 `envConfigs` 加映射（只映射显式声明的变量），同步补 `.env.example` 条目与注释；生效需重启 dev 进程 / 重新构建（第 4 节生效时机）。

```ts
// src/config/index.ts
my_feature_key: process.env.MY_FEATURE_KEY ?? '',
```

### 本节维护规则

- 以下情形必须重核本节并同步骨架：sync-upstream 之后；`src/core/`、`src/modules/` 或骨架出处文件发生行为变更时。骨架与源码冲突时以源码为准。
- 新增高频连接点时补一行场景速查 + 一段骨架并标注出处；语义、边界、配置说明仍归第 2–5 节，本节不放语义。

## 文档核对记录

本节仅记录本文制作过程，不替代后续业务开发的验证要求。

- 首次核对日期：2026-10-16；模板 commit：`965c50d84cbf6325817f36ce72beee22006a9d55`。
- 首次核对开始时 tracked 文件无未提交修改；存在未跟踪的 `.zcode/`、`.zcodeignore`、`docs/`，未作为能力依据，未发现影响本文入口的已跟踪差异。
- 首次编写进行了能力入口及配置来源的定点静态核对；本轮阅读与流程修订仅额外核对 `src/modules/ai-tasks/service.ts:updateTask` 的 JSON 替换行为。修订开始时已有上一轮 `AGENTS.md`、`README.md` 文档修改及未跟踪的本文，模板 commit 未变；未重新审计所有能力。
- 两轮文档工作均未运行构建、数据库或外部服务测试；文档格式与差异检查不代表产品运行验证。
- 2026-10-28 新增「场景速查」与第 7 节代码骨架（核对时模板 commit `0c1c6dc`，自基线后仅新增部署脚本、上传大小限制与文档，未触及骨架出处文件）；骨架逐字对照工作区源码。第 3 节共同前置的源码引用改为指向第 7.1。
