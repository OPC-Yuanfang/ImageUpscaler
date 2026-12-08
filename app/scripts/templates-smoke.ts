/**
 * 冒烟测试：模板域 service 全链路（词表→模型→模板→发布校验→回滚→重算）。
 * 直连本地 sqlite 开发库，数据自建自清；仅开发环境使用。
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./smoke-loader.mjs', pathToFileURL('./scripts/'));

const { eq, inArray } = await import('drizzle-orm');
const { db } = await import('@/core/db');
const { aiModel, template, templateRevision, templateTerm } =
  await import('@/config/db/schema');
const terms = await import('@/modules/templates/terms');
const models = await import('@/modules/templates/ai-models');
const svc = await import('@/modules/templates/service');

const USER = 'smoke-test-user';
let failures = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) console.log(`  ok: ${name}`);
  else {
    failures++;
    console.error(`  FAIL: ${name}${detail ? ' — ' + detail : ''}`);
  }
}

async function expectError(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    failures++;
    console.error(`  FAIL: ${name} — expected error, got success`);
  } catch (e: any) {
    check(`${name} (rejected: ${e.message})`, true);
  }
}

const inputSpec = {
  version: 1 as const,
  inputs: [
    {
      id: 'photo',
      type: 'image' as const,
      cardinality: 'one' as const,
      label: 'Your photo',
      required: true,
      accept: ['image/jpeg', 'image/png'],
      maxCount: 1,
      minSide: 512,
      tips: [],
    },
  ],
  options: [],
};

const smokeDescriptor = {
  version: 1 as const,
  endpointId: 'fal-ai/smoke-model',
  revision: 'smoke-1',
  fetchedAt: new Date().toISOString(),
  sourceUrl: 'https://example.com/openapi.json',
  capability: 'image2video',
  uiProfile: 'image_to_video' as const,
  inputSchema: { required: ['image_url', 'prompt'], properties: {} },
  outputSchema: {},
  fields: [
    {
      pointer: '/prompt',
      labelKey: 'prompt',
      role: 'prompt',
      group: 'content',
      widget: 'prompt',
      allowedSources: ['fixed'],
      schema: { type: 'string' },
    },
    {
      pointer: '/image_url',
      labelKey: 'image_url',
      role: 'startFrame',
      group: 'inputs',
      widget: 'mediaSlot',
      allowedSources: ['fixed', 'user'],
      schema: { type: 'string' },
      media: { kind: 'image', multiple: false, accept: ['image/jpeg'] },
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
  ],
  semanticRules: [],
  result: { kind: 'video' as const, pointer: '/video' },
};

const basePayload = (modelId: string) => ({
  slug: 'smoke-fu-cat',
  name: 'Smoke Fu Cat',
  tagline: 'smoke',
  description: 'smoke test template',
  coverUrl: 'https://example.com/cover.jpg',
  previewKind: 'concept' as const,
  samples: [],
  categorySlugs: ['smoke-cat'],
  tagSlugs: ['smoke-tag'],
  inputSpec,
  modelConfig: {
    version: 1 as const,
    mode: 'single' as const,
    modelId,
    descriptorRevision: 'smoke-1',
    input: {
      prompt: { source: 'fixed' as const, value: 'a kung fu cat' },
      image_url: { source: 'user' as const, inputId: 'photo' },
      duration: { source: 'fixed' as const, value: '5' },
    },
  },
  creditCost: 100,
  sort: 0,
});

async function cleanup() {
  await db()
    .delete(templateRevision)
    .where(
      inArray(templateRevision.templateId, [
        ...(
          await db()
            .select({ id: template.id })
            .from(template)
            .where(inArray(template.slug, ['smoke-fu-cat', 'smoke-no-cover']))
        ).map((r: { id: string }) => r.id),
      ])
    );
  await db()
    .delete(template)
    .where(inArray(template.slug, ['smoke-fu-cat', 'smoke-no-cover']));
  await db()
    .delete(templateTerm)
    .where(inArray(templateTerm.slug, ['smoke-cat', 'smoke-tag']));
  await db().delete(aiModel).where(eq(aiModel.id, 'fal-ai/smoke-model'));
}

async function main() {
  await cleanup();

  console.log('1) 词表');
  const cat = await terms.create({
    slug: 'smoke-cat',
    type: terms.TermType.CATEGORY,
    label: 'Smoke Category',
  });
  const tag = await terms.create({
    slug: 'smoke-tag',
    type: terms.TermType.TAG,
    label: 'Smoke Tag',
  });
  check('terms created', !!cat.id && !!tag.id);
  check(
    'activeSlugs contains new category',
    (await terms.activeSlugs(terms.TermType.CATEGORY)).includes('smoke-cat')
  );

  console.log('2) 模型未登记时：模板可建，发布必须失败');
  const created = await svc.create(USER, basePayload('fal-ai/smoke-model'));
  check('template created as draft', created.status === 'draft');
  await expectError('publish without model registered', () =>
    svc.publish(USER, created.id, 'should fail')
  );

  console.log('3) 登记模型后发布成功，快照落库');
  await models.create({
    id: 'fal-ai/smoke-model',
    provider: 'fal',
    capability: 'image2video',
    displayName: 'Smoke Model',
    spec: JSON.stringify(smokeDescriptor),
  });
  const published = await svc.publish(USER, created.id, 'first publish');
  check(
    'published',
    published.status === 'published' && !!published.publishedAt
  );
  const revs = await svc.listRevisions(created.id);
  check(
    'revisions >= 2 (created + publish)',
    revs.length >= 2,
    `got ${revs.length}`
  );

  console.log('4) 缺封面不允许发布');
  const noCover = await svc.create(USER, {
    ...basePayload('fal-ai/smoke-model'),
    slug: 'smoke-no-cover',
    coverUrl: '',
  });
  await expectError('publish without cover', () =>
    svc.publish(USER, noCover.id)
  );

  console.log('5) 修改已发布模板自动追加快照');
  await svc.update(
    created.id,
    { ...basePayload('fal-ai/smoke-model'), name: 'Smoke Fu Cat v2' },
    USER
  );
  const revsAfterUpdate = await svc.listRevisions(created.id);
  check(
    'auto snapshot on published update',
    revsAfterUpdate.length === revs.length + 1,
    `got ${revsAfterUpdate.length}`
  );

  console.log('6) 回滚到首次发布快照（内容恢复，状态不变）');
  const targetRev = revsAfterUpdate.find(
    (r: { comment: string | null }) => r.comment === 'first publish'
  );
  check('found publish revision', !!targetRev);
  if (targetRev) {
    const rolled = await svc.rollback(USER, created.id, targetRev.id);
    const after = await svc.getById(created.id);
    check(
      'name restored',
      after?.name === 'Smoke Fu Cat',
      `got ${after?.name}`
    );
    check('status stays published', rolled.status === 'published');
  }

  console.log('7) usageCount 重算（无任务 → 0）');
  check(
    'usageCount = 0',
    (await svc.recalculateUsageCount(created.id)).usageCount === 0
  );

  console.log('8) 被引用的模型不能删除');
  await expectError('delete referenced model', () =>
    models.remove('fal-ai/smoke-model')
  );

  await cleanup();
  console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await cleanup().catch(() => {});
  process.exit(1);
});
