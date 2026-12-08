# 法律页模板（三档选段，英文正文）

> **使用说明（交付前删除本段）**
>
> 执行顺序、必要适配、定点核验、阻塞边界与阶段验收以 [04 SKILL](../SKILL.md) 为唯一规则来源。本文件只提供选段和填充素材，不构成法律意见。
>
> - 定档：已指定时沿用；否则无登录 → **T1**，有登录无支付 → **T2**，有登录与支付 → **T3**（支付必含登录）。`【仅 account】` 用于 T2/T3，`【仅 paid】` 用于 T3；附加块只按已批准业务触发，市场块只按目标市场触发。
> - 标记作用范围：**标题上的标记作用于该标题及其下全部内容，直到下一同级或更高级标题；段首、列表项首的标记只作用于该完整段或列表项。** 删除未触发块，保留块删除标记，移除选段后空置的标题。章节中仍需逐项检查附加标记；不得靠删除半句选段。
> - 填写保留块的变量，未选定供应商写服务类别并登记待补；未知数据流、留存或权限不能按模板默认认定已实现。法律页中的待补文字是草案占位，发布前必须补齐。
> - 输出独立 Privacy、Terms，T3 另加 Refund，route 默认 /privacy、/terms、/refund，别名须 308。只对模板未覆盖或与已批准规则冲突的内容做必要适配；工程算法留在交接。
> - 分析与广告模块不因模板存在就启用。涉及依法必须事先取得同意的技术或处理，应登记为**启用前必须完成**，不得列为上线后优化。

## 变量表

| 变量 | 来源 | 缺省处理 |
|---|---|---|
| `{{site_name}}` | 00/02 定位 | 必填 |
| `{{operator_entity}}` / `{{operator_address}}` | 用户提供 | 缺省登记“发布前补齐”待补事实 |
| `{{contact_email}}` | 用户/域名邮箱 | 必填；无域名邮箱时登记待补 |
| `{{service_description}}` | 02 一句话定位 | 必填 |
| `{{ai_service_category}}` | 已批准的 AI 功能/0708 实现事实 | 仅 AI 块使用；未定写 "third-party AI generation providers" + 待补，不把偏好当成已接入 |
| `{{payment_processor}}` | 03/0708 | 仅 paid 块使用；未定写 "our third-party payment processor" + 待补 |
| `{{payment_card_data_disclosure}}` | 03/0708 已确认支付数据流 | 仅数据流已确认时声明本站是否接收或保存完整卡号；未知填 `[发布前待补：支付数据流与完整卡号处理披露]` 并登记待补 |
| `{{analytics_service}}` / `{{analytics_data_and_cookie_use}}` | 已批准的分析口径/0708 实现事实 | 仅分析块使用；服务商未定写 "our analytics provider" + 待补；数据及 Cookie 行为未知时明确占位，不默认无广告 Cookie |
| `{{technical_data}}` | 已批准技术数据需求/0708 实现事实 | 仅技术日志块使用；填写已确认数据类别，未知列待补 |
| `{{subscription_billing_terms}}` / `{{subscription_cancellation_terms}}` | 03 已批准规则 | 仅订阅块使用；准确沿用续费、取消及权益生效规则，未知报告冲突，不自行补商业规则 |
| `{{effective_date}}` | 交付日期 | 必填 |
| 退款口径（refund 文档） | 03 已批准规则 | 无已批准口径时报告冲突，不自行编造 |

---

# 文档一：Privacy Policy（/privacy）

## Privacy Policy

**Effective date:** {{effective_date}}

This Privacy Policy explains how {{site_name}} ("we", "us") collects, uses, and shares information when you use our website and services. {{site_name}} is operated by {{operator_entity}}, {{operator_address}}. Questions? Contact us at {{contact_email}}.

### Information We Collect

- 【仅 account】**Account information.** When you create an account, we process your email address and sign-in information.
- 【附加：上传】**Uploaded content.** We process the files, photos, and other content you upload to provide the service you request.
- 【附加：AI】**AI inputs and outputs.** We process the inputs you provide and the outputs generated for you when you use our AI features.
- 【仅 paid】**Purchase information.** When you make a purchase, we collect transaction details such as the items or credits purchased, the amount, and the date. Checkout is handled by {{payment_processor}}. {{payment_card_data_disclosure}}
- 【附加：技术日志】**Technical information.** We process {{technical_data}} to operate and secure the service.
- 【附加：分析】**Usage analytics.** We use {{analytics_service}} to understand how the site is used. {{analytics_data_and_cookie_use}}

### How We Use Information

We use information to provide and maintain {{site_name}} and respond to support requests.

【附加：AI】We use your inputs to generate the outputs you request.

【仅 paid】We use purchase information to process transactions and prevent fraud.

【附加：分析】We use analytics information to understand aggregate usage patterns and improve the service.

### How We Share Information

We do not sell your personal information. We share information with providers that help us run the service, limited to what is necessary for the purposes described in this policy, including:

- Hosting and infrastructure providers
- 【仅 account】Authentication providers
- 【附加：AI】AI generation providers — your inputs are processed by {{ai_service_category}} to produce your results
- 【附加：分析】Analytics providers
- 【仅 paid】Payment processors — {{payment_processor}}

We may also disclose information if required by law or to protect our rights, and in connection with a business transfer.

- 【附加：UGC 公开展示】**Public content.** Content you choose to publish or share through the service is visible to other users and may be displayed within the service.

### Advertising【附加：广告】

We display advertising served by third-party ad networks (such as Google AdSense). These providers may use cookies or similar technologies to deliver and measure ads, including ads based on your visits to this and other sites. You can manage personalized advertising through your browser settings or the provider's opt-out page.

### Photos and Real-Person Content【附加：上传】

If you upload photos of real people, you confirm that you have the right to upload those photos and to have them processed as described in this policy, and that you have any permission required from the people shown.

### Adult Uploads of Children's Photos【附加：成人授权儿童照片】

{{site_name}} is directed at adults and does not offer accounts directly to children. Adults may upload children's photos only when they have the required permission from a parent or guardian and the right to have the photos processed for the requested service. These photos are processed for the purposes described in this policy. If you believe a child's photo was uploaded without the required permission, contact {{contact_email}} to request removal.

### Retention and Security

We keep your information only as long as necessary for the purposes described above and as needed for legal, accounting, or dispute requirements. We use reasonable administrative, technical, and physical safeguards; no method of transmission or storage is completely secure.

### State Privacy Rights (U.S.)【市场：美国】

If you live in a U.S. state with a consumer privacy law (such as California, Virginia, or Colorado), you may have the right to know, access, correct, or delete the personal information we hold about you, and to appeal a refusal to act on a request. To exercise these rights, contact {{contact_email}}.

### Your Rights Under EU/UK Law【市场：欧盟/英国】

If you are located in the European Union or the United Kingdom, you have the right to access, rectify, or erase your personal data, to restrict or object to processing, to data portability, and to lodge a complaint with your local supervisory authority. We process your personal data on these legal bases: performance of a contract (providing the service you request), legitimate interests (operating and improving the service securely), and consent where required. We do not use your data for automated decision-making with legal effects.

### Data Deletion Requests

To request deletion of your personal data, email {{contact_email}} with the subject line "Data Deletion Request" and include enough information to identify the data and verify your request. We will confirm completion within a reasonable timeframe, except where limited retention is required by law.

【仅 account】For account-related requests, include your account email. If you no longer have access to the original account, we will verify ownership through reasonable alternative means.

### Changes to This Policy

We may update this Privacy Policy and publish the updated version with a new effective date. We will provide notice of material changes and obtain consent where required.

### Contact Us

{{operator_entity}}, {{operator_address}} — {{contact_email}}

---

# 文档二：Terms of Service（/terms）

## Terms of Service

**Effective date:** {{effective_date}}

These Terms govern your use of {{site_name}}, operated by {{operator_entity}}. By using the service, you agree to them.

### The Service

{{site_name}} provides {{service_description}}. We may modify, suspend, or discontinue any part of the service; material changes to these Terms will be reflected by the effective date above.

### Your Account【仅 account】

You may need an account to use parts of the service. You are responsible for the accuracy of your information, for keeping your credentials secure, and for activity under your account. To delete your account, contact {{contact_email}}.

### Payments and Credits【仅 paid】

Some features are paid. Prices and available credits or other entitlements are displayed before you purchase. Taxes apply as required by law. Checkout is processed by {{payment_processor}}; refunds are handled under our Refund Policy.

【附加：订阅】{{subscription_billing_terms}}

### Acceptable Use and User Content

You may not use the service to break the law or infringe others' rights.

【附加：上传】You may not submit content you do not have the right to use. You retain ownership of content you submit and grant us a limited license to process it solely to provide the service to you.

【附加：UGC 公开展示】Content you publish is your responsibility; by publishing, you grant other users the ability to view it within the service.

- 【附加：敏感内容】The service is not a medical, financial, or legal advice tool. Do not rely on generated outputs for such decisions.

### AI-Generated Outputs【附加：AI】

Outputs are generated by AI models based on your input. They may be inaccurate or unsuitable for a particular purpose; you are responsible for reviewing results and deciding how to use them. We do not guarantee the uniqueness, accuracy, or availability of any generated output.

### Disclaimers and Limitation of Liability

The service is provided "as is" without warranties of any kind. To the maximum extent permitted by law, {{operator_entity}} is not liable for indirect, incidental, or consequential damages, and our total liability will not exceed the amount you paid us in the twelve months before the claim.

### Termination【仅 account】

We may suspend or terminate accounts that violate these Terms. You may stop using the service at any time.

### Contact

Questions about these Terms: {{contact_email}}.

---

# 文档三：Refund Policy（/refund）【仅 paid】

## Refund Policy

**Effective date:** {{effective_date}}

### Refunds

{{退款口径：从 03 已批准规则填写，例如“未使用的积分自购买之日起 14 天内可申请退款”或“因服务故障无法使用时可申请退款”；无已批准口径时在报告中升级总控，不自行编造。}}

### How to Request a Refund

Email {{contact_email}} with your purchase details. Approved refunds are returned via the original payment method; processing time depends on {{payment_processor}}.

### Cancelling Subscriptions【附加：订阅】

{{subscription_cancellation_terms}}

### Contact

{{contact_email}}

---

# 禁用表达起步清单（固定块；报告引用本清单，agent 只补项目特定项）

以下表达无依据时禁止出现在页面、文案与营销材料：

- absolute / official / certified / guaranteed / 100% accurate 等绝对化与保证类
- 100% free forever / unlimited forever 等永久性承诺（one-time 预设例外规则：仅可写"服务存续期内有效"）
- 无依据的效果保证、对比数据、用户评价、销量或下载量
- 无依据的限时、稀缺性表述（如 only 3 left、ends today）
- medical / legal / financial advice 类专业建议暗示（除非业务已批准）
- 隐私与数据处理承诺（如 we never store your photos）——须与已批准的数据处理口径一致
