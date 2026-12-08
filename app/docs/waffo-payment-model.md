# Waffo 支付模型：订阅、一次性购买与 pricing.ts 的关系

> 本文解释 Waffo 渠道下「商品目录 → 支付类型 → Waffo 远端商品」三层如何配合，
> 以及订阅和一次性购买在 webhook 层的分叉。开通配置见 README 的「Waffo Payments」章节。

## 核心心智模型：三层东西

这三者不在同一个层面——不是三个并列的概念，而是**一份目录、两种类型、一份远端镜像**：

```
pricing.ts（你的代码）                Waffo 平台（远端）
┌─────────────────────────┐         ┌──────────────────────────┐
│ 商品目录（真源）            │         │ Waffo 商品（PROD_xxx）      │
│ 定义：卖什么、发多少积分、类型 │ ──映射──▶ │ 定义：收多少钱、怎么续扣      │
│ type: 订阅 or 一次性        │         │ subscription or onetime    │
└─────────────────────────┘         └──────────────────────────┘
```

### 1. `src/config/pricing.ts` = 本地商品目录（SOURCE OF TRUTH）

静态定义可售 SKU，每个 SKU 带四个关键信息：

- `priceInCents` —— 标价（订单入账、积分换算依据）
- `credits` / `creditsValidDays` —— 发多少积分、有效期
- `type` —— `PaymentType.SUBSCRIPTION` 或 `PaymentType.ONE_TIME`
- `plan` —— 订阅周期（interval/intervalCount），仅订阅商品有

前端定价页渲染它；checkout API 用它做服务端校验——客户端只传
`product_id`，请求体里的价格、积分一律忽略（见
`src/app/api/payment/checkout/route.ts` 的 `getPricingProduct` 调用处）。
改价格、改积分只动这个文件，然后重新部署。

### 2. 订阅 vs 一次性购买 = 目录里 `type` 字段的两种取值

类型定义在 `src/core/payment/types.ts` 的 `PaymentType`。
区别在 webhook 层真正展开，见下文第三节。

### 3. Waffo 平台商品 = 远端镜像

Waffo 与 Stripe 最大的架构差异：**价格和计费周期长在 Waffo 商品上，
不在 checkout 请求里**。checkout 请求只传 `productId`，不传金额。

因此每个目录 SKU 都需要在 Waffo 侧有对应商品（`pnpm waffo:setup` 批量建，
或 Dashboard 手动建），再用数据库配置 `waffo_product_ids_mapping`
把目录 id 映射到 Waffo 的 `PROD_xxx`。映射逻辑在
`src/modules/payment/service.ts` 的 `createCheckout` 中（waffo 分支）。

## 购买链路：三层如何接力

以「购买 Pro 月付」为例（`createCheckout` → `WaffoProvider.createPayment`）：

1. 前端只发 `product_id: "pro_monthly"` + provider。
2. 后端从 pricing.ts 查出：2900 分、50000 积分、SUBSCRIPTION、
   interval=month → 落一张订单（`paymentType: 'subscription'`，
   `creditsAmount: 50000`）。
3. 查 `waffo_product_ids_mapping`，把 `pro_monthly` 换成 `PROD_xxx`。
4. `WaffoProvider.createPayment`（`src/core/payment/waffo.ts`）调
   `checkout.createSession({ productId: PROD_xxx, orderMerchantExternalId: orderNo })`
   ——金额、周期都不传。扣多少钱由 Waffo 商品决定；我们自己的 `orderNo`
   作为外部关联号传过去，webhook 与 GraphQL 回查都靠它定位订单行。

由此产生最容易混淆的一点：

> **扣多少钱由 Waffo 说了算（远端商品价）；
> 发多少积分、订单入账多少由 pricing.ts 说了算（本地目录）。**
> 两边必须一致，否则账实不符——这正是 `scripts/waffo.config.example.jsonc`
> products 注释里强调的约束。test 环境可用 admin 的 `waffo_test_amount`
> 只改扣费金额方便联调，但订单金额与积分仍按目录。

## 订阅 vs 一次性：真正的分叉在 webhook

pricing.ts 的 `type` 决定在 Waffo 侧建什么类型的商品，商品类型又决定
Waffo 发什么事件、模板做什么事：

|                     | 订阅（SUBSCRIPTION）                                       | 一次性（ONE_TIME）           |
| ------------------- | ---------------------------------------------------------- | ---------------------------- |
| pricing.ts 里的标志 | 有 `plan`（interval/intervalCount）                        | 没有 `plan`                  |
| Waffo 商品类型      | subscription + billingPeriod                               | onetime，无周期概念          |
| 成功事件            | `subscription.activated`（首期）                           | `order.completed`            |
| 续期事件            | `subscription.payment_succeeded`（每期一次）               | 无                           |
| 本地动作            | 建订阅表行 + **每期都发积分**                              | **只发一次积分**，不建订阅行 |
| 积分有效期          | 跟着 `currentPeriodEnd`（本期内有效）                      | 按 `creditsValidDays` 或永久 |
| 后续状态            | renewed / canceling / canceled / past_due 等持续同步订阅表 | 无后续状态                   |

事件路由在 `waffo.ts` 的 `getPaymentEvent`：

- 一次性走 `order.completed` → 只带支付信息。
- 订阅首期走 `subscription.activated` → 附带 `subscriptionId`（即 Waffo
  的 orderId）与本期起止时间。
- 续期走 `subscription.payment_succeeded`，`periodNumber >= 2` 映射为
  `SubscriptionCycleType.RENEWAL`——每来一次就再发一期积分，
  这就是「订阅每月发 50000 积分」的实现方式。
- 状态变化事件（renewed / recovered / canceling / canceled / past_due 等）
  映射为 `SUBSCRIBE_UPDATED` / `SUBSCRIBE_CANCELED`，持续更新本地订阅表。

支付成功后的落库在 `src/modules/payment/service.ts` 的原子事务中：
只有 session 带 `subscriptionInfo` 时才写订阅表；发积分的判断是
`creditsAmount > 0`。一次性商品没有续期事件，自然只发一次。

## 一句话总结

- **pricing.ts** = 你定义「卖什么、发什么」的目录。
- **订阅 vs 一次性** = 目录 SKU 的 `type`，决定 Waffo 侧建什么商品、
  回什么事件、积分是「每月发」还是「发一次」。
- **Waffo 商品 + `waffo_product_ids_mapping`** = 远端镜像与翻译层；
  价格两边必须手工保持一致。
