/**
 * §9 acceptance fixtures (fal-model-components-research): descriptor-driven
 * compile checks on the pure layer — no DB, no network. Run: npx tsx scripts/ai-config-fixture.ts
 */
import {
  compileModelInput,
  validateTemplateConfig,
  type ModelDescriptor,
} from '../src/lib/ai-model-config/index';

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    console.log(`  ok: ${name}`);
  } else {
    failures++;
    console.error(`  FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const baseDescriptor: ModelDescriptor = {
  version: 1,
  endpointId: 'fal-ai/demo',
  revision: 'r1',
  fetchedAt: '2026-01-01T00:00:00Z',
  sourceUrl: 'https://example.com',
  capability: 'image2video',
  uiProfile: 'image_to_video',
  inputSchema: { required: ['image_url'], properties: {} },
  outputSchema: {},
  fields: [
    {
      pointer: '/prompt',
      labelKey: 'prompt',
      role: 'prompt',
      group: 'content',
      widget: 'prompt',
      allowedSources: ['fixed'],
      schema: { type: 'string', maxLength: 2500 },
    },
    {
      pointer: '/image_url',
      labelKey: 'image_url',
      role: 'startFrame',
      group: 'inputs',
      widget: 'mediaSlot',
      allowedSources: ['fixed', 'user'],
      schema: { type: 'string' },
      media: { kind: 'image', multiple: false, accept: [] },
    },
    {
      pointer: '/duration',
      labelKey: 'duration',
      role: 'duration',
      group: 'output',
      widget: 'duration',
      allowedSources: ['fixed'],
      schema: { type: 'string', enum: ['5', '10'], default: '5' },
    },
    {
      pointer: '/num_images',
      labelKey: 'num_images',
      role: 'numImages',
      group: 'output',
      widget: 'integer',
      allowedSources: ['fixed'],
      schema: { type: 'integer', minimum: 1, maximum: 4 },
    },
  ],
  semanticRules: [],
  result: { kind: 'video', pointer: '/video' },
};

const inputSpec = {
  version: 1 as const,
  inputs: [
    {
      id: 'photo',
      type: 'image' as const,
      cardinality: 'one' as const,
      label: 'Your photo',
      required: true,
      accept: ['image/jpeg'],
      maxCount: 1,
      tips: [],
    },
  ],
  options: [],
};

const fixed = {
  prompt: { source: 'fixed' as const, value: 'a cat' },
  image_url: { source: 'user' as const, inputId: 'photo' },
  duration: { source: 'fixed' as const, value: '10' },
  num_images: { source: 'fixed' as const, value: 2 },
};

console.log('1) 保留原始类型：duration 字符串 "10"，num_images 数字 2');
const compiled = compileModelInput(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: fixed,
  },
  inputSpec,
  { photo: { url: 'https://cdn.example.com/cat.jpg' } }
);
check(
  'compile ok',
  compiled.ok,
  compiled.ok ? '' : JSON.stringify((compiled as any).issues)
);
if (compiled.ok) {
  check('duration is string "10"', compiled.value.duration === '10');
  check('num_images is number 2', compiled.value.num_images === 2);
  check(
    'image_url resolved from user',
    compiled.value.image_url === 'https://cdn.example.com/cat.jpg'
  );
}

console.log('2) 缺少必填用户输入：编译报错');
const missing = compileModelInput(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: fixed,
  },
  inputSpec,
  {}
);
check('compile fails', !missing.ok);
if (!missing.ok) {
  check(
    'error points at input:photo',
    missing.issues.some((i) => i.path === 'input:photo')
  );
}

console.log('3) revision 不匹配：静态校验拦截');
const stale = validateTemplateConfig(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'old',
    input: fixed,
  },
  inputSpec
);
check('stale revision rejected', !stale.ok);

console.log('4) 未声明的字段：拒绝');
const unknown = validateTemplateConfig(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: {
      ...fixed,
      camera: { source: 'fixed' as const, value: 'pan' },
    },
  },
  inputSpec
);
check('undeclared field rejected', !unknown.ok);
if (!unknown.ok) {
  check(
    'error points at /camera',
    unknown.issues.some((i) => i.path === '/camera')
  );
}

console.log('5) 媒体角色：视频绑到图片字段被拒');
const videoSpec = {
  ...inputSpec,
  inputs: [{ ...inputSpec.inputs[0], id: 'clip', type: 'video' as const }],
};
const wrongType = validateTemplateConfig(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: {
      ...fixed,
      image_url: { source: 'user' as const, inputId: 'clip' },
    },
  },
  videoSpec
);
check('video-to-image-field rejected', !wrongType.ok);
if (!wrongType.ok) {
  check(
    'type mismatch reported',
    wrongType.issues.some((i) => i.message.includes('image'))
  );
}

console.log('6) xor-fields 语义规则（Kling prompt/multi_prompt 二选一）');
const kling: ModelDescriptor = {
  ...baseDescriptor,
  endpointId: 'fal-ai/kling-demo',
  inputSchema: { required: ['start_image_url'], properties: {} },
  fields: [
    ...baseDescriptor.fields,
    {
      pointer: '/multi_prompt',
      labelKey: 'multi_prompt',
      role: 'generic',
      group: 'advanced',
      widget: 'text',
      allowedSources: ['fixed'],
      schema: { type: 'string' },
    },
  ],
  semanticRules: [
    {
      ruleId: 'xor-fields',
      args: { fields: ['prompt', 'multi_prompt'] },
      origin: 'provider-description',
    },
  ],
};
const both = compileModelInput(
  kling,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/kling-demo',
    descriptorRevision: 'r1',
    input: {
      ...fixed,
      multi_prompt: { source: 'fixed' as const, value: 'storyboard' },
    },
  },
  inputSpec,
  { photo: { url: 'https://x/img.jpg' } }
);
check('both prompts rejected', !both.ok);
if (!both.ok) {
  check(
    'mutually exclusive reported',
    both.issues.some((i) => i.message.includes('mutually exclusive'))
  );
}
const neither = compileModelInput(
  kling,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/kling-demo',
    descriptorRevision: 'r1',
    input: {
      image_url: { source: 'user' as const, inputId: 'photo' },
      duration: { source: 'fixed' as const, value: '5' },
    },
  },
  inputSpec,
  { photo: { url: 'https://x/img.jpg' } }
);
check('neither prompt rejected', !neither.ok);

console.log('7) 未经消费的用户输入定义：保存报错');
const unconsumed = validateTemplateConfig(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: {
      prompt: { source: 'fixed' as const, value: 'a cat' },
      image_url: { source: 'fixed' as const, value: 'https://x/img.jpg' },
    },
  },
  inputSpec
);
check('unconsumed input rejected', !unconsumed.ok);
if (!unconsumed.ok) {
  check(
    'reports input:photo',
    unconsumed.issues.some((i) => i.path === 'input:photo')
  );
}

console.log('8) 默认值物化（materializeDefaults）');
const mat = compileModelInput(
  baseDescriptor,
  {
    version: 1,
    mode: 'single',
    modelId: 'fal-ai/demo',
    descriptorRevision: 'r1',
    input: {
      prompt: { source: 'fixed' as const, value: 'a cat' },
      image_url: { source: 'user' as const, inputId: 'photo' },
      duration: { source: 'fixed' as const, value: '5' },
      // num_images configured as omitted — but present in input to opt in
    },
  },
  inputSpec,
  { photo: { url: 'https://x/img.jpg' } },
  { materializeDefaults: true }
);
check(
  'omitted field stays omitted',
  mat.ok && mat.value.num_images === undefined
);

console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
