# fal.ai 生图与生视频参数调研及组件封装方案

调研日期：2026-10-28。面向当前 ShipAny / MeowFlick 工作区，供 zcode 实现。本文只交付调研与实现约定，不包含应用代码修改。

## 1. 结论与范围

建议采用 **类型组件组织业务操作 + endpoint 描述定义真实参数 + 共用字段控件 + 统一请求序列化器**。

- 模板按一次模型调用设计，不引入流水线、步骤卡片或节点画布。
- **不考虑旧模板兼容。** 新单模型契约是唯一实现目标，不实现旧数据读取、格式转换、双版本解析、适配层或原始管线 JSON 回退入口。
- 类型决定“页面怎么组织”，完整 endpoint ID 决定“请求到底发送什么”。同属图生视频的模型，也不一定使用相同的图片字段、时长类型、枚举和默认值。
- 模型注册时导入并审核参数描述；运营创建特效时，只需要选模型、填固定提示词、提供参考素材、设置参数，以及指定哪些素材由用户上传。
- 用户不接触固定提示词和任意模型参数。参数默认由运营固定；明确开放的用户选项才进入用户表单和计费逻辑。
- 先保证参数正确、保存无损，再优化视觉。不能用一个更整齐的通用字符串表单替代正确的数据建模。

本次聚焦生图和生视频，覆盖 6 个相关 capability：`text2image`、`image_edit`、`text2video`、`image2video`、`reference2video`、`motion_control`。核对 18 个代表性 endpoint 的参数差异，并指出类型内需要拆分的交互形态；不是对 fal 全目录逐一列举，也不代表已验证生成质量。样本用于验证组件覆盖面，不是模型选型推荐名单。

事实来自 fal 官方模型 API 页及公开 OpenAPI；本文的组件名、数据结构、优先级是本项目的设计建议。未提交付费生成请求，未验证动物主体效果、成功率、真实耗时或成本。独立音频模型、口型同步、视频编辑/增强、实时 WebSocket / WebRTC、训练、3D、LLM、跨模型编排不在本次范围。视频模型自身的 `generate_audio` / 原声选项仍属于视频参数，需要保留。

## 2. 当前实现的问题：需要一起修复

核对对象包含用户本次尚未提交的单模型编辑器改动。以下路径相对仓库根目录，以符号名定位。

| 优先级 | 当前行为与定位                                                                                                                                                                      | 实现要求                                                                                                       |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| P0     | `editors/types.ts` 的 `ModelConfigState.params` 是 `Record<string, string>`；`parseModelSpec`、`modelConfigFromPipeline` 会将值字符串化；`model-config-editor.tsx` 未按 `type` 渲染 | 保留 JSON 原始类型。本地只读复现：`false` 变 `"false"`，对象变 `"[object Object]"`，数组变 `"a,b"`             |
| P0     | `modelConfigFromPipeline` 把第一个 HTTP URL 猜成参考素材                                                                                                                            | 按 endpoint 的真实字段及明确角色读取。本地复现：单图编辑的固定 `image_url` 加载再保存后丢失                    |
| P0     | `page.tsx` 在模型列表未加载完成时，根据空 mapping 自动关闭用户上传                                                                                                                  | “描述尚未就绪”与“模型不支持此输入”必须分开；加载过程不能修改已有表单值                                         |
| P0     | `resolveMapping` 根据 capability 猜 `image_url`、`video_url` 和参考媒体类型                                                                                                         | 禁止猜测。比如参考生成可能接收 `image_urls`，也可能接收 `video_urls`；同样是 I2V，首帧可能叫 `start_image_url` |
| P0     | 保存/发布主要检查宽松结构与模型启用状态，没有完整的模型请求校验                                                                                                                     | 客户端反馈与服务端发布共用同一套参数、来源、条件约束校验；服务端是最终校验方                                   |
| P0     | `promptParam` 仅被解析；`src/core/ai/fal.ts` 仍要求非空 `prompt` 并先构造 `{prompt}`                                                                                                | 是否要求提示词由具体 endpoint 决定，例如动作迁移的提示词可省略，不能由 provider 统一强制非空                   |
| P1     | 枚举控件可能显示 `choices[0]`，state 中却未设置；切模型只重置部分 params                                                                                                            | 显示默认值与实际提交保持一致；切换 endpoint 时按目标描述重新初始化，不混入前一个模型的参数                     |
| P1     | `MediaInput` 与素材上传入口支持 image/video，但当前用户输入 schema 只支持 image                                                                                                     | 先覆盖用户照片与运营固定图片/视频；如果开放用户视频，还需同步扩展输入校验和运行时，不能只增加上传控件          |
| P1     | `ai_model.spec` 有数据库字段，模型管理表单却没有完整的导入/维护入口                                                                                                                 | 注册模型时完成 schema 导入、角色审核和支持状态登记，缺描述时显示“模型待配置”                                   |

相关文件：`src/app/[locale]/admin/templates/[id]/editors/{types,model-config-editor,user-input-editor,media-input}.tsx`（`types` 为 `.ts`）、同目录上级 `page.tsx`、`src/modules/templates/{validation,service,ai-models}.ts`、`src/app/[locale]/admin/ai-models/page.tsx`、`src/app/api/admin/templates/media/route.ts`、`src/core/ai/fal.ts`。

## 3. 官方参数描述从哪里来

### 3.1 模型目录与具体模型 Schema 要分开

官方 Model Search 支持 `GET https://api.fal.ai/v1/models`，可通过 `endpoint_id` 查找完整 endpoint，并用 `expand=openapi-3.0` 获取返回项的 `openapi`。这适合模型注册时导入；不要在每次打开模板编辑器时扫描全目录。官方页面说明模型搜索认证可选，携带密钥有更高限流额度；若使用密钥，只能在服务端使用。本次未验证该接口的实际目录响应。[官方 Model Search](https://fal.ai/docs/platform-apis/v1/models)

本次实际核对的公开模型 Schema 入口示例：

```text
https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/flux/dev
```

它包含该 endpoint 的输入/输出定义、引用和 Queue 路由，可与对应 `/models/<完整 endpoint>/api` 页互相核对。[FLUX Dev 模型 OpenAPI](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/flux/dev)

`https://api.fal.ai/v1/openapi.json` 则是 **Platform API 本身**的 OpenAPI，不能拿它充当所有模型的输入 Schema。[Platform API OpenAPI 说明](https://fal.ai/docs/api-reference/platform-apis/openapi-schema)

### 3.2 导入时必须保留的信息

1. 从准确的调用路径找到 POST 的 `requestBody`，解析 `$ref` 得到输入 Schema。不能按“第一个 schema”或 `*Input` 名字猜。
2. 输出取结果 GET 对应的业务响应 Schema。Queue 提交时返回的是请求状态，不是生成结果。
3. 保留 `required`、原始 `type`、`enum`、`const`、`default`、`nullable`、数值/长度/数组约束、`properties/items`、`anyOf/oneOf/allOf` 和 `additionalProperties`。兼容实际描述中出现的 nullable union。
4. 优先使用 `x-fal-order-properties` 确定初始字段顺序，使用 `x-fal` 等媒体元数据补充文件约束；它们不是所有模型都有。
5. 需要额外审核业务语义：输入是首帧还是身份参考、图片还是视频、是否支持多张、提示词互斥、朝向限制等。不能仅靠字段名结尾 `_url` 自动发布描述。
6. 不支持的 Schema 分支明确标记为未支持，禁止以不完整配置新建或发布；不能把它降级为字符串。

官方也明确说明每个模型定义自己的输入 Schema，`image_size` 与 `aspect_ratio` 等参数并非可以互换。[通用模型参数说明](https://fal.ai/docs/documentation/model-apis/model-arguments)

### 3.3 信息冲突的处理

- Schema 编码的字段类型、必填、枚举、上下限作为导入基础；官方参数描述补充 Schema 没有编码的条件。
- 页面概述、字段描述和机器 Schema 冲突时，标记为待复核，不静默放宽限制。
- 产品自定的限制需要标为“产品规则”。例如本站只允许 1 张用户照片，不代表模型最多只接受 1 张。
- 模型描述更新必须显式比较差异，不能在打开已发布配置时自动替换其参数或默认值。

## 4. 按类型调研：参数、差异与组件要求

以下“必填”指官方 Schema 的 `required`，单独注明的条件属于官方描述或本项目规则。未列出的可选字段不代表整个 endpoint 没有其他参数；实施时应导入完整 Schema。枚举示例只在明确写“全部”时表示完整集合。

### 4.1 文生图：`TextToImageConfig`

| Endpoint / 官方来源                                                      | 必填                          | 主要可选参数与已核对约束                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`fal-ai/flux/schnell`](https://fal.ai/models/fal-ai/flux/schnell/api)   | `prompt:string`               | `num_inference_steps:integer` 1–12，默认 4；`guidance_scale:number` 1–20，默认 3.5；`num_images:integer` 1–4，默认 1；`image_size` 为预设字符串或 `{width,height}`；`seed:integer\|null`；`output_format:jpeg/png`，默认 jpeg；`acceleration:none/regular/high`，默认 none |
| [`fal-ai/flux/dev`](https://fal.ai/models/fal-ai/flux/dev/api)           | `prompt:string`               | 结构相近，但 `num_inference_steps` 1–50，默认 28，不能复用 Schnell 的范围                                                                                                                                                                                                  |
| [`fal-ai/nano-banana`](https://fal.ai/models/fal-ai/nano-banana/api)     | `prompt:string`，长度 3–50000 | `num_images` 1–4，默认 1；`aspect_ratio` 默认 `1:1`；`output_format:jpeg/png/webp`，默认 png；`safety_tolerance` 是字符串枚举 `"1"`…`"6"`，默认 `"4"`；`limit_generations:boolean=true`                                                                                    |
| [`fal-ai/nano-banana-2`](https://fal.ai/models/fal-ai/nano-banana-2/api) | `prompt:string`，长度 3–50000 | `resolution:0.5K/1K/2K/4K`，默认 1K；比例默认 auto；张数 1–4，默认 1；格式 jpeg/png/webp，默认 png；`enable_web_search=false`、`enable_image_search=false`                                                                                                                 |

FLUX 的结果是 `images[]`，另有 seed、timings 等；Nano Banana 另有 `description`。不能假设所有模型都有步数、guidance 或同一套尺寸字段。上述四个端点已核对机器 Schema；[Schnell 原始 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/flux/schnell)也能看到尺寸 union 和真正的 number/boolean 类型。

Nano Banana 2 的 `resolution + aspect_ratio` 与 FLUX 的 `image_size` 是两套配置。它还有 system_prompt、thinking_level、temperature、top_p、history/context 等高级能力；本项目先支持单次出图与基础输出设置，联网开关放高级区，会话/多模态 context 暂不开放。不要为了接入此端点顺带扩展成聊天产品，也不要把未声明的 `enable_google_search` 当成别名。[Nano Banana 2 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/nano-banana-2)

**组件：** 固定提示词 → 输出尺寸/比例 → 张数与格式 → 高级参数。`ImageSizeField` 支持预设/自定义尺寸切换，自定义值仍为对象。只有 endpoint 声明了的字段才显示和提交。

### 4.2 图像编辑：`ImageEditConfig`，细分 single / multi / masked

| Endpoint / 官方来源                                                                    | 必填                                   | 主要差异                                                                                                                                                          |
| -------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`fal-ai/flux-pro/kontext`](https://fal.ai/models/fal-ai/flux-pro/kontext/api)         | `prompt:string`、`image_url:string`    | 单图；`aspect_ratio` 可空；张数 1–4，默认 1；`guidance_scale` 1–20，默认 3.5；`enhance_prompt=false`；格式 jpeg/png；`safety_tolerance` 默认字符串 `"2"`          |
| [`fal-ai/nano-banana/edit`](https://fal.ai/models/fal-ai/nano-banana/edit/api)         | `prompt:string`、`image_urls:string[]` | 多图；提示词长度 3–50000；比例默认 `auto`；张数 1–4，默认 1；格式 jpeg/png/webp，默认 png；安全档位字符串默认 `"4"`；`limit_generations=true`                     |
| [`fal-ai/flux-lora/inpainting`](https://fal.ai/models/fal-ai/flux-lora/inpainting/api) | `prompt`、`image_url`、`mask_url`      | 原图和蒙版是独立角色；`strength:number` 0.01–1，默认 0.85；steps 1–50，默认 28；guidance 0–35，默认 3.5；`loras:{path:string,scale?:number}[]`，scale 0–4，默认 1 |

这三个 endpoint 输出均以 `images[]` 为主，机器 Schema 已核对。Nano Banana Edit 的 Schema 没有声明图片组数量上下限，不能把示例中两张图当成上限。[Nano Banana Edit 原始 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/nano-banana/edit)

**组件：** single 是一个原图槽；multi 是可排序图片列表；masked 是原图＋蒙版两个具名槽。图片列表允许组合用户照片和运营固定参考图，保留顺序，序列化为 JSON 数组。第一版蒙版支持上传即可，不附带实现绘画工具；未经核对不硬编码蒙版黑白语义。

### 4.3 文生视频：`TextToVideoConfig`

| Endpoint / 官方来源                                                                                                | 必填/条件                                                                   | 主要参数                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`fal-ai/kling-video/v3/pro/text-to-video`](https://fal.ai/models/fal-ai/kling-video/v3/pro/text-to-video/api)     | Schema 未提供 required 列表；官方描述要求 `prompt` 与 `multi_prompt` 二选一 | `duration:string`，全部枚举 `"3"`…`"15"`，默认 `"5"`；`aspect_ratio:16:9/9:16/1:1`，默认 16:9；`generate_audio=true`；`cfg_scale:number` 0–1，默认 0.5；`shot_type:customize/intelligent`，默认 customize    |
| [`fal-ai/veo3.1`](https://fal.ai/models/fal-ai/veo3.1/api)                                                         | `prompt:string`，最长 20000                                                 | `duration:"4s"/"6s"/"8s"`，默认 8s；比例 16:9/9:16，默认 16:9；`resolution:720p/1080p/4k`，默认 720p；`generate_audio=true`；`auto_fix=true`；可选 `negative_prompt`、`seed`；安全档位为字符串               |
| [`bytedance/seedance-2.0/fast/text-to-video`](https://fal.ai/models/bytedance/seedance-2.0/fast/text-to-video/api) | `prompt:string`                                                             | `duration:string`，全部枚举 auto、`"4"`…`"15"`，默认 auto；比例默认 auto；分辨率 480p/720p，默认 720p；`generate_audio=true`；`codec:auto/H264/H265`，默认 auto；`bitrate_mode:standard/high`，默认 standard |

Kling `prompt` 最长 2500；`multi_prompt` 是 `{prompt:string,duration?:string}[]`，镜头时长枚举 `"1"`…`"15"`，默认 `"5"`；负面词默认 `"blur, distort, and low quality"`。二选一规则没有完整编码到原始 Schema，需额外语义校验。[Kling 文生视频 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/kling-video/v3/pro/text-to-video)

上述端点输出 `video.url`，Seedance 还返回 seed。[Seedance T2V Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=bytedance/seedance-2.0/fast/text-to-video)

**组件：** 固定提示词、时长、比例、生成声音，再按模型展开高级选项；Kling 可增加单镜头/分镜模式。分镜是一次调用里的数组，不是多步流水线。界面可显示“5 秒”，请求必须保留 endpoint 的原值 `"5"`、`"4s"` 或 `"auto"`，不能统一转成数字。

### 4.4 图生视频：`ImageToVideoConfig`，细分 first_frame / first_last_frame

| Endpoint / 官方来源                                                                                                  | 必填                                                                                     | 主要差异                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`fal-ai/kling-video/v3/pro/image-to-video`](https://fal.ai/models/fal-ai/kling-video/v3/pro/image-to-video/api)     | `start_image_url:string`；提示词/分镜另按二选一处理                                      | `end_image_url` 可选；时长字符串 3–15，默认 5；可生成音频；支持 `elements`；此 endpoint 没有 `aspect_ratio` 或 `resolution` 参数                                           |
| [`fal-ai/veo3.1/image-to-video`](https://fal.ai/models/fal-ai/veo3.1/image-to-video/api)                             | `prompt`、`image_url`                                                                    | 时长 4s/6s/8s，默认 8s；比例 auto/16:9/9:16，默认 auto；分辨率 720p/1080p/4k，默认 720p；`generate_audio=true`，`auto_fix=false`                                           |
| [`fal-ai/veo3.1/first-last-frame-to-video`](https://fal.ai/models/fal-ai/veo3.1/first-last-frame-to-video/api)       | `prompt`、`first_frame_url`、`last_frame_url`                                            | 两个具名图片都必填；其他时长/比例/分辨率及 auto_fix 默认值与其 I2V 相近                                                                                                    |
| [`fal-ai/wan/v2.7/image-to-video`](https://fal.ai/models/fal-ai/wan/v2.7/image-to-video/api)                         | Schema 无 required；图片模式要求有效 image_url；视频续写模式使用 video_url，两者不能同传 | `duration:integer`，全部枚举 2–15，默认数字 5；`resolution:720p/1080p`，默认 1080p；可选 `end_image_url`；`enable_prompt_expansion=true`；可选 prompt/negative_prompt/seed |
| [`bytedance/seedance-2.0/fast/image-to-video`](https://fal.ai/models/bytedance/seedance-2.0/fast/image-to-video/api) | `prompt`、`image_url`                                                                    | `end_image_url` 可选；时长 auto、字符串 4–15，默认 auto；比例 auto/21:9/16:9/4:3/1:1/3:4/9:16，默认 auto；分辨率 480p/720p 默认 720p；支持生成音频、codec、bitrate_mode    |

Kling 首尾图片各 ≤50MiB，宽高 ≥300，宽高比 0.4–2.5；`elements` 是嵌套对象数组，包含角色图像组或视频，不能当字符串保存。元素视频有独立文件/尺寸/时长限制；首期可不开放角色元素编辑；未支持时禁止配置该能力，并给出明确提示。[Kling I2V Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/kling-video/v3/pro/image-to-video)

Wan 2.7 说明时长也可能是数字而非字符串。该端点还支持视频续写和可选 `audio_url`；第一批仅开放图片模式，续写和音频驱动作为单独能力登记，不通过当前图片表单悄悄启用。结果为 `video`、seed、可选 actual_prompt。[Wan 2.7 I2V Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/wan/v2.7/image-to-video)

Seedance I2V 的当前输入 Schema 没有 seed、negative_prompt 或 camera_fixed，不能从其他版本照搬；输出有 seed 不代表允许输入 seed。`end_user_id` 属于系统集成字段，不能让运营随意填写。其首尾图片描述上限为各 30MB，允许格式仍以具体描述登记。[Seedance I2V Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=bytedance/seedance-2.0/fast/image-to-video)

**组件：** 首帧、尾帧和人物参考分别建模。先由 endpoint 决定尾帧是可选还是必填；模式切换可能需要更换 endpoint，不能仅显示另一个上传框。人物参考用独立 `SubjectElementsField`，不混进首尾帧。结果为 `video.url`。

### 4.5 参考生视频：`ReferenceToVideoConfig`，细分 image_references / video_references

| Endpoint / 官方来源                                                                              | 必填                            | 主要参数与限制                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`fal-ai/veo3.1/reference-to-video`](https://fal.ai/models/fal-ai/veo3.1/reference-to-video/api) | `prompt`、`image_urls:string[]` | `duration` 是 **const `"8s"`**；比例 16:9/9:16；分辨率 720p/1080p/4k；`generate_audio=true`、`auto_fix=false`；没有该家 I2V 的 seed/negative_prompt；Schema 未声明图片数量上限                  |
| [`wan/v2.6/reference-to-video`](https://fal.ai/models/wan/v2.6/reference-to-video/api)           | `prompt`、`video_urls:string[]` | 注意 ID 没有 `fal-ai/` 前缀；描述要求 1–3 个视频，每段 2–30 秒、FPS ≥16；时长 `"5"/"10"` 默认 `"5"`；分辨率 720p/1080p 默认 1080p；五种比例；`enable_prompt_expansion=true`、`multi_shots=true` |

Veo 此处不能复用同系列 I2V 的时长枚举。[Veo 参考生成 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/veo3.1/reference-to-video)

Wan 的 `multi_shots` 仅在启用 prompt expansion 时生效；提示词使用 `@Video1` 等引用视频身份，输出除 `video` 外还有 seed/actual_prompt。页面概述写每段 ≤30MB，而机器媒体元数据为 100MiB，需在正式登记该模型时复核；如本站暂限 30MB，应标为保守产品限制，不能宣称两份资料一致。[Wan 参考生成 Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=wan/v2.6/reference-to-video)

**组件：** 支持明确的图片列表或视频列表及稳定排序。视频身份参考与动作迁移是不同业务；不能因为有参考视频就自动套用 Motion Control。只有 endpoint 声明引用语法时才提供相应引用插入器。

### 4.6 动作迁移：`MotionControlConfig`

以 [`fal-ai/kling-video/v3/pro/motion-control`](https://fal.ai/models/fal-ai/kling-video/v3/pro/motion-control/api) 为例：

| 参数                    | 类型/约束                                           | 表单含义                             |
| ----------------------- | --------------------------------------------------- | ------------------------------------ |
| `image_url`             | 必填 string                                         | 角色照片                             |
| `video_url`             | 必填 string                                         | 动作参考视频                         |
| `character_orientation` | 必填 `image/video`，Schema 无默认值                 | 朝向以照片或视频为依据，不能暗中省略 |
| `keep_original_sound`   | boolean，默认 true                                  | 保留参考视频声音                     |
| `prompt`                | 可省略，string/null，最长 2500                      | 可选效果描述，不能当通用必填         |
| `elements`              | 可选对象数组；描述限定最多一个，且仅 video 朝向可用 | 高级角色参考                         |

主图 ≤10MiB，尺寸 340–3850px、比例 0.4–2.5；动作视频 ≤100MiB，尺寸 340–3850px，3–30.05 秒。方向为 image 时另有限制最长 10 秒，video 时最长 30 秒，需做条件校验。该 endpoint 不提供独立的生成时长或输出比例参数。[Motion Control Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=fal-ai/kling-video/v3/pro/motion-control)

**组件：** 角色照片 → 动作视频 → 朝向依据 → 原声开关 → 可选提示词。动作视频默认适合运营固定上传，角色照片默认适合用户上传；这是产品默认方案，不是 API 的限制。结果为 `video.url`。

### 4.7 端点生命周期与未解决事项

本次核对的四个 Veo3.1 API 页均标记 **2026-11-17 弃用**。它们在本文中用于说明参数差异，不应被直接设为新模板默认模型；后续实施需重新确认实际接入 endpoint。本文不猜测替代 ID。[Veo3.1 API 弃用标记](https://fal.ai/models/fal-ai/veo3.1/api)

Wan 文件大小冲突须在对应模型上线前解决。未公开的媒体数量/大小限制不以示例推断。所有模型仍需使用真实猫咪样本验证效果；参数合法不代表效果满足产品要求。

## 5. 组件封装：类型布局复用，字段约束独立

### 5.1 类别组件与路由

保留现有 capability 用于筛选与统计，新增 endpoint 描述中的 `uiProfile` 决定实际组件。image_edit 的单图/多图/蒙版和 image2video 的首帧/首尾帧可通过明确子型区分，不必为布局拆分立即修改数据库字段。

| capability      | uiProfile                                             | 类别组件                 | 关键业务分组                            |
| --------------- | ----------------------------------------------------- | ------------------------ | --------------------------------------- |
| text2image      | text_to_image                                         | `TextToImageConfig`      | 固定提示词、输出尺寸、数量/格式、高级项 |
| image_edit      | image_edit_single / image_edit_multi / image_inpaint  | `ImageEditConfig`        | 原图/图片组、蒙版、编辑指令、输出       |
| text2video      | text_to_video                                         | `TextToVideoConfig`      | 提示词/分镜、时长、画面、声音           |
| image2video     | image_to_video / first_last_frame                     | `ImageToVideoConfig`     | 首帧、尾帧、动作描述、输出              |
| reference2video | reference_images_to_video / reference_videos_to_video | `ReferenceToVideoConfig` | 身份参考组、引用说明、提示词、输出      |
| motion_control  | motion_control                                        | `MotionControlConfig`    | 角色照片、动作视频、朝向、原声          |

组件名是封装边界，不要求每个名字都堆出一份独立、重复的表单实现。类别组件只负责语义布局；字段编辑、校验、序列化共享。禁止在组件里写 `if (modelId.includes('kling'))` 来猜参数。

### 5.2 共用字段组件

| 字段组件                                   | 适用值                           | 必须保留的语义                                                      |
| ------------------------------------------ | -------------------------------- | ------------------------------------------------------------------- |
| `PromptField` / `TextField`                | string                           | 按模型决定必填、长度、固定提示词或分镜模式                          |
| `TypedEnumField`                           | string / number / boolean enum   | 显示 label 与提交 value 分开；`"4"` 与 `4` 不混用                   |
| `NumberField` / `IntegerField`             | number / integer                 | 校验范围、步长；输入中的空串/负号单独留在 draft state，不能立即变 0 |
| `BooleanField`                             | boolean                          | false 是有效值；可选字段还需表达“使用模型默认”                      |
| `DurationField`                            | endpoint 声明的 string 或 number | 文案显示秒，存储提交原值；const 时只读显示，不伪造选择器            |
| `AspectRatioField`                         | endpoint 的实际 enum             | 仅展示模型支持比例；auto 只有模型声明才出现                         |
| `ImageSizeField`                           | enum 或 `{width,height}`         | union 分支切换保持类型；不把尺寸对象字符串化                        |
| `MediaSlotField`                           | image / video，单个 URL          | 明确角色、来源、格式、数量、尺寸/时长限制                           |
| `MediaListField`                           | 有序 URL 数组                    | 支持增加/删除/排序；混合用户输入和固定素材，不能逗号拼接            |
| `ObjectListField` / `SubjectElementsField` | LoRA、分镜、角色元素等对象数组   | 根据嵌套 Schema 渲染，支持条件和数量校验                            |
| `AdvancedFields`                           | 已支持的其他字段                 | 默认折叠，不以原始英文参数名作为唯一标签                            |
| `RequestPreview` / `ResultPreview`         | 只读真实 JSON / 图片或视频       | 与服务端共用编译器；用样例值解析用户输入，不能向 fal 发送占位字符串 |

同名控件不等于同名 API 字段。尺寸、时长、生成声音和保留原声的真实映射都由 endpoint 描述提供。枚举 ID 可能只是 UI 字符串，最终值必须按选项携带的原始类型取回。

### 5.3 运营界面行为

1. 选模型后显示该模型对应的类型表单；只显示它真正支持的字段。
2. 媒体字段有明确的来源选择：**用户上传 / 运营固定素材**。用户默认只提供产品需要的输入，固定素材在后台完成上传。
3. 普通参数默认固定；可选地设置“交给用户选择”，并配置用户可见文案、允许值、默认值和积分差价。
4. 基础区先放必要素材、固定提示词、常用输出参数；模型专属低频项放高级区。
5. 字段旁显示可操作的错误；保存/发布后有汇总定位。模型描述尚未加载时显示加载状态，不能变更上传开关或重建配置。
6. 对用户表单做实时预览，不显示 API key、endpoint 字段名、内部绑定和固定提示词。

安全开关、传输模式、回调 URL、队列控制等先作为系统/管理员策略，不自动暴露给模板运营或最终用户。图像端点的 `sync_mode:boolean` 会影响返回方式，不能当成生成效果选项；模型输入与传输设置分开处理。

## 6. 数据约定与请求编译

### 6.1 `ai_model.spec` 升级成版本化描述

复用现有 text 字段，不因组件拆分新增表。保留原始输入/输出 Schema 与 UI overlay 的职责分离，以下是建议结构，不是 fal 官方返回格式：

```ts
type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

interface ModelDescriptor {
  version: 1;
  endpointId: string;
  revision: string; // 内容 hash；不能将 hash 本身当作可恢复的历史快照
  fetchedAt: string;
  sourceUrl: string;
  capability: string;
  uiProfile: string; // 实现时收窄为上表的判别联合
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  fields: Array<{
    pointer: string; // JSON Pointer，例如 /image_url；不是根据标签反推字段
    labelKey: string;
    role: string; // prompt/startFrame/endFrame/referenceImages/motionVideo 等受控语义
    group: 'inputs' | 'content' | 'output' | 'advanced' | 'system';
    widget: string; // 受控组件注册名
    allowedSources: Array<'fixed' | 'user'>;
    media?: {
      kind: 'image' | 'video';
      multiple: boolean;
      accept?: string[];
      maxBytes?: number;
      minDurationSec?: number;
      maxDurationSec?: number;
    };
  }>;
  semanticRules: Array<{
    ruleId: string; // 白名单纯函数校验器，不执行远程代码
    args: JsonValue;
    origin: 'provider-description' | 'product';
    sourceUrl?: string;
  }>;
  result: {
    kind: 'images' | 'video';
    pointer: string; // 如 /images、/video
  };
}
```

媒体尺寸、FPS、数组数量等完整约束可以继续扩展媒体定义，不能仅在浏览器里检查。基础约束以 Schema 为准，overlay 不重复手抄全部 enum/default；明确的产品覆盖另存并标注来源。示例里的 `Record<string, unknown>` 是原始 Schema 容器，不能拿来替代经过验证的参数值类型。

模型管理需要“导入/刷新参数描述 → 查看差异 → 审核媒体角色和布局 → 校验 → 保存”。同类模型只要已有类型组件与控件能够覆盖，新增模型应通过登记数据完成，无需改组件代码；新增交互形态或未支持的复杂 Schema 才需要开发。

### 6.2 表单 state 与持久化保留类型

编辑中不完整的文本与已校验值分开。不要以 `Record<string,string>` 作为模型参数真源，也不要将非法 JSON 捕获后转换成 `{}`。

字段“使用模型默认”“固定值”“由用户提供”必须可区分：

- 使用默认：编辑时显示描述中的默认值；草稿预览可以省略。发布时将当前选中 Schema 分支里影响效果、且明确声明了默认值的参数物化为固定值。没有默认值的可选参数继续省略；不能创建本来未启用的可选对象。只记录默认值快照、实际请求却仍省略字段，不能保证默认行为稳定。
- 固定值：可以是 string/number/boolean/null/array/object；`false`、`0`、空数组不能因 falsy 判断被删除，空字符串是否允许由 Schema 决定。
- 用户输入：通过内部稳定 ID 绑定到用户输入定义，媒体类型和基数必须兼容；允许的枚举选项只能是模型合法值的子集。

### 6.3 单一配置格式与存储边界

直接定义唯一的 `SingleModelConfig` 和 `TemplateInputSpec`，替换当前字符串绑定结构。`input` 支持混合图片数组及嵌套对象中的用户输入；输入定义支持具名的单图/多图、按需开放的视频及用户选项。

可继续使用现有 `pipeline` text 列存储新的单模型配置，服务端对外统一称为 `modelConfig`；复用列只是存储选择，不保留旧 `steps/vars/inputs` 结构，也不做双读双写。新对象的 `version: 1` 是本次新契约的起始版本，不表示支持原管线格式。

建议的内部结构：

```ts
type InputValue =
  | { source: 'fixed'; value: JsonValue }
  | { source: 'user'; inputId: string }
  | { source: 'array'; items: InputValue[] }
  | { source: 'object'; fields: Record<string, InputValue> }
  | { source: 'spread-user'; inputId: string }; // 仅允许作为数组子项

interface SingleModelConfig {
  version: 1;
  mode: 'single';
  modelId: string; // 完整 endpoint ID
  descriptorRevision: string;
  input: Record<string, InputValue>; // key 为 provider 原始顶层字段名
}
```

未设置/使用默认的字段不出现在 `input`。`spread-user` 只用于将一个用户多图输入展开到媒体列表，保持顺序；普通 `user` 对数组输入返回数组，不做隐式 flatten。它们都是系统内部的值来源，运营通过字段控件配置，不编辑表达式，也不引入步骤引用、任意脚本或流程语言。

示例：Nano Banana Edit 的图片列表为“用户上传照片在前、固定参考图在后”：

```json
{
  "version": 1,
  "mode": "single",
  "modelId": "fal-ai/nano-banana/edit",
  "descriptorRevision": "<实际导入描述的hash>",
  "input": {
    "prompt": { "source": "fixed", "value": "<运营固定的编辑指令>" },
    "image_urls": {
      "source": "array",
      "items": [
        { "source": "user", "inputId": "photo" },
        { "source": "fixed", "value": "https://cdn.example.com/style.png" }
      ]
    },
    "num_images": { "source": "fixed", "value": 1 },
    "limit_generations": { "source": "fixed", "value": true }
  }
}
```

此例 `photo` 必须定义为**单图标量 URL**。编译后 `image_urls` 才是 `string[]`；若用户输入是多图数组，须使用对应的展开来源，不能得到嵌套数组。

`inputSpec` 是从同一个编辑状态投影出的用户输入定义，不让运营去另一个编辑器重复维护绑定。保存由服务端校验并原子更新配置及输入定义，拒绝重复 ID、悬空引用、类型不匹配和未被消费的用户字段。所有新模板统一使用本节的对象绑定格式，不增加第二套简化存储格式。

`TemplateInputSpec` 的媒体输入至少显式保存 `id/type/cardinality/required/label/accept` 及数量、尺寸等产品约束；`cardinality` 区分单 URL 与 URL 数组，不能仅凭 `maxCount=1` 在运行时猜值形状。用户选项的 choices 保留 `id/label/creditDelta`，另增加原始类型的 `value:string|number|boolean`。用户提交 choice ID 后，服务端查找受允许的 choice 并取其 value；例如 Wan 2.7 取得数字 `5`，Kling 取得字符串 `"5"`，不能靠 `Number(choiceId)` 统一强转。输入项和选项的绑定 ID 使用同一唯一命名空间。

建议的输入定义接口如下；`default` 指 choice ID，最终取对应的 typed value：

```ts
interface TemplateInputSpec {
  version: 1;
  inputs: Array<{
    id: string;
    type: 'image' | 'video';
    cardinality: 'one' | 'many';
    label: string;
    required: boolean;
    accept: string[];
    maxCount: number;
    minSide?: number;
    maxBytes?: number;
    minDurationSec?: number;
    maxDurationSec?: number;
    tips: string[];
  }>;
  options: Array<{
    id: string;
    type: 'enum';
    default?: string;
    choices: Array<{
      id: string;
      label: string;
      value: string | number | boolean;
      creditDelta: number;
    }>;
  }>;
}
```

静态校验要求：one 的 maxCount 必须为 1，many 仍返回数组；required 输入不得提交空值/空数组；可选输入缺失时不编译成字符串 `"undefined"`。用户输入限制与模型限制取交集，不允许产品设置放宽模型约束。新界面的统一编辑状态同时包含模型配置和上述用户输入定义，两份 JSON 是保存投影，不是两个独立配置入口。

### 6.4 单一请求编译器

提供两个无 React 依赖的入口，共享描述解析、类型与语义规则；静态校验不冒充真实用户请求的校验：

```text
validateTemplateConfig(descriptor, modelConfig, inputSpec)
  → 检查字段、绑定来源、类型、基数、用户选项与固定参数
  → 校验配置阶段可确定的条件
  → 返回字段错误，或可发布的静态配置

compileModelInput(descriptor, modelConfig, inputSpec, userValues)
  → 检查模型/版本与来源
  → 解析固定值、用户输入、数组/对象
  → 按显式缺省策略处理默认值
  → 校验完整 inputSchema
  → 执行 endpoint 语义规则
  → 返回 providerInput JSON 或带字段位置的错误
```

- 模板发布调用静态校验，处理默认值物化并冻结描述；没有真实用户照片时校验输入槽类型、约束和绑定结构，不用假 URL 满足完整输入 Schema。实际生成时调用编译入口，再校验用户真实素材与完整请求。
- 请求只包含 endpoint 允许的模型输入，使用其原始 snake_case 和大小写；内部来源信息、积分、本站内部 ID、回调/队列配置不任意混入业务参数。endpoint 明确支持的系统字段（如 end_user_id）由服务端集成策略注入。
- Prompt 的必填性与字段映射由 endpoint 决定；`image_urls` 必须是数组，首帧/尾帧/动作视频分别映射到其真实字段。
- 必填不能只靠 Schema `required`：Kling prompt/multi_prompt 二选一、motion 朝向时长、参考数量合计等需语义规则补充。
- 预览中可以给用户槽提供临时样例值；正式请求不得出现 `$input.photo`、`<照片URL>` 等占位内容。
- 不在 UI 内实现独立的请求拼接，也不让 Fal provider 再做第二套猜测/重命名。模板调用使用明确的 `endpointId + input` 提交路径；修改公共 Fal provider 时核对仍在使用的其他调用方。
- 结果按 descriptor 归一化为 `images` 或 `video`，同时保留必要原始元数据；先解包实际业务响应，不能把 Queue 状态当作媒体结果。

### 6.5 新格式校验与模型描述更新

1. 注册模型、保存模板、发布、请求编译统一使用本次新契约；不实现旧格式解析、适配或迁移。
2. 缺少模型描述、字段类型不受支持、存在悬空来源或条件不满足时，给出字段错误并阻止保存/发布，不回退为原始管线 JSON。
3. 不以第一个 URL 的位置猜媒体角色，不以 capability 猜字段，不在模型描述加载期间重建模板。
4. 新格式的保存、读取、再次保存必须保持类型和值一致。高级参数仍通过 typed 控件编辑；保留只读请求预览。
5. 共享 zod、编辑状态、服务端保存与修订快照使用一致的新结构，防止未声明字段被 zod 剥离。
6. 用现有 `metadata.modelContract` 保存发布时执行所需的描述快照（输入/输出 Schema、语义规则、字段策略、结果映射及 revision），随新格式修订一起保存；服务端校验其结构与 `descriptorRevision` 一致。进行中任务使用创建时冻结的配置。
7. 模型描述有新版本时显式检查字段增删、枚举/类型变化、默认值及媒体约束变化，再更新配置。快照和差异确认服务于新系统自身的运行稳定性，不包含旧模板恢复能力。

## 7. 素材、用户选项与架构约束

### 7.1 素材入口必须与字段类型一致

- 图片与视频使用同一套 `MediaSlotField` 交互外壳，但校验与预览按媒体类型区分；上传成功后持久化自家存储 URL。
- 继续复用现有本地上传/URL 转存入口，补充与模型字段角色一致的 MIME/大小/尺寸/时长校验。
- 上传接口接收可验证的模型 ID/描述版本与字段位置，由服务端读取约束；不能信任客户端传来的“最大大小”等任意规则。
- URL 转存也要检查目标媒体种类，不能让图片字段接收视频。文件名后缀不能替代实际媒体校验；没有可靠元数据时，不宣称已通过尺寸/FPS/时长检查。
- 把素材作为固定参考值与把它作为封面/预览视频区分；运营上传的动作参考视频不自动成为公开橱窗视频。

### 7.2 用户选项和计费

模型支持某个时长，不等于运营应该开放所有时长。每个开放选项保存模型原始值、显示文案和积分差价；界面可显示“10 秒”，请求保持模型所需的 `"10"` 或其他原值。服务端只接受模板允许的值，最终扣费从服务端模板配置计算，不信任客户端价格。

时长、清晰度、数量等有成本影响，换模型或修改可选范围时必须重新核对积分价格。本文不引入自动美元成本系统，也不提供未经实际调用验证的价格估算。

### 7.3 遵守仓库的 Blocks / Components 分工

- 类别组件和字段组件放 `src/components/`，只接收 props，不读取 i18n、不查询注册表、不调用 API。
- 翻译、模型加载、权限、保存与页面编排留在 block/容器；按仓库约定将翻译读取放到 `src/blocks/` 的配置层。
- descriptor 解析、请求编译、参数校验放共享纯函数层，例如 `src/lib/ai-model-config/`；不能从共享逻辑反向依赖 React 编辑器目录。
- 数据库模型读写继续在 `src/modules/templates/`；不引入新的跨模块内部依赖，不手改 `components/ui/*`。

## 8. 给 zcode 的实施顺序与交付边界

### 第一批：当前照片特效所需能力

1. 直接实现唯一的新单模型配置格式，解决第 2 节的类型损坏、加载竞态和错误映射；不编写旧格式 adapter。
2. 实现新 descriptor 的校验/导入与维护入口；不能让普通模板编辑依赖运营手写 JSON 描述。
3. 实现共享 typed 控件、媒体角色/来源和请求编译器。
4. 首批交付覆盖上述 6 类的基础布局：文生图、图像编辑、文生视频、图生视频、参考生视频和动作迁移；按当前照片特效需求优先验证 I2V、Motion Control、图像编辑和图片参考。默认只开放业务实际需要的照片输入，其余素材由运营固定。
5. 支持当前已核实的首尾帧、图片数组和可选 Prompt 差异；不支持的高级角色元素按未开放能力处理，禁止配置。
6. 预览用户输入表单与只读请求 JSON。使用本文的 endpoint 描述构造 fixture，确认序列化正确后再接真实生成。

### 第二批：高级模型能力与更多 endpoint

在第一批基础上完善分镜、角色元素、复杂条件、描述刷新和更多同类 endpoint。组件可以提前封装，但**只有素材、校验、请求和结果都支持的 profile 才允许模板发布**。不在这一批扩展独立音频、口型同步或视频增强。

当前仓库未见完整模板生成 API/执行器；已有 `ai-tasks` 任务能力和 Fal adapter 不等于模板调用已接通。UI 交付应明确区分“配置/序列化已完成”与“真实生成已验证”，不要顺带声称已经实现 Queue 回调、退款或产物转存闭环。

### 建议修改位置

| 位置                                                            | 责任                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------ |
| `src/lib/ai-model-config/`（新增目录建议）                      | 描述解析、类型、条件校验、请求编译，纯函数                         |
| `src/components/ai-model-config/`（新增目录建议）               | 共用字段与类别组件，内容通过 props 提供                            |
| `src/blocks/` 的模型配置容器                                    | i18n 文案、模型数据和纯组件配置                                    |
| `src/app/[locale]/admin/templates/[id]/page.tsx` 与现有 editors | 接入新类型组件，处理加载状态/高级参数/预览/保存                    |
| `src/app/[locale]/admin/ai-models/page.tsx`、模型管理 API       | 模型描述导入、审核、刷新、支持状态                                 |
| `src/modules/templates/validation.ts`、`service.ts`             | 新契约 schema、服务端保存/发布约束、描述与配置快照                 |
| `src/app/api/admin/templates/media/route.ts`                    | 按描述校验图片/视频素材的类型与约束                                |
| `src/core/ai/fal.ts` 与后续模板生成入口                         | 接受编译后的真实 input，避免强制 Prompt/二次猜映射，按描述处理结果 |
| `src/config/locale/messages/{en,zh}/admin.json`                 | 生图/生视频类型名称、字段语义、来源选择、错误与帮助文案            |

不要在本次编码中自动新增通用 DAG、节点画布、模型市场、全量目录同步、自动定价或新的数据库表。替换 JSON 契约不要求增加数据库列；若后续确需新增列，再按三方言 schema 和迁移规则处理。

## 9. 验收案例

以下检查验证实际契约，优先做纯函数与服务端校验 fixture；不能只靠截图或“表单能保存”。基础参数、素材来源、类型与新格式读写一致性属于第一批验收；分镜、角色元素和 LoRA 对象列表编辑属于第二批。第一批对尚未开放的高级能力只要求明确提示，并禁止配置和发布不完整能力，不要求提前实现其完整编辑 UI。

| 案例                   | 必须满足                                                                        |
| ---------------------- | ------------------------------------------------------------------------------- |
| FLUX Schnell 与 Dev    | 分别显示合法步数范围/默认值；数字提交为 number                                  |
| Nano Banana 文生图     | 不显示不存在的 FLUX steps/guidance；安全档位保持 string                         |
| Nano Banana 2          | 分辨率与比例分别提交；网络搜索默认为 false；不把会话上下文误做普通参数          |
| Kontext 单图编辑       | 固定 `image_url` 加载保存不丢失；用户图正确编译到该字段                         |
| Nano Banana 多图编辑   | `image_urls` 为有序数组，用户图与固定图不合并成字符串、不出现嵌套数组           |
| Inpainting             | 原图与 mask 各自必填；LoRA 的 scale 保持 number                                 |
| Kling / Veo I2V        | 分别使用 start_image_url / image_url；只显示对应 endpoint 支持的参数            |
| Wan 2.7 / Seedance I2V | 相同“5 秒”选项分别编译为数字 5 / 字符串 "5"；输出 seed 不被误认作支持 seed 输入 |
| 首尾帧模式             | 必填性按 endpoint；不能把两张图当无角色的普通参考组                             |
| Kling 分镜             | prompt/multi_prompt 互斥校验；分镜仍是一次调用；数组/对象无损                   |
| Motion Control         | 朝向必填；image/video 方向分别校验 10/30 秒限制；不伪造 duration 字段           |
| Wan 视频参考           | 使用无 fal-ai 前缀的正确 ID；video_urls 是数组；依赖选项关系有效                |
| 新格式读写一致性       | 新建配置保存、读取、再次保存后，固定值/输入来源/数组顺序/嵌套对象及原始类型一致 |
| 缺省与类型             | 省略、null、false、0、空串、空数组各按 Schema 保留或报错；UI 默认与请求一致     |
| 异步加载/模型缺失      | 模型后加载不关闭用户上传；模型不在前 100 项时按 ID 查找，不能猜映射             |
| 切换模型               | 按目标 endpoint 重新初始化；不混入前一个模型的参数或参考素材                    |
| 客户端绕过             | 服务端拒绝非法 enum、未允许参数、悬空来源、错误媒体和客户端伪造价格             |
| 发布/回滚              | 仅对新格式修订保存并恢复所需描述与配置；描述刷新不自动改变已发布配置            |

实施代码后按仓库要求执行 `pnpm build` 及上述有意义的契约测试。本次仅维护这一份调研文档，按文档验证边界做定点格式检查，不运行构建、数据库命令或真实模型生成。
