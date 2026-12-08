import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { getAllConfigs } from '@/modules/config/service';
import { hasPermission } from '@/modules/rbac/service';
import * as aiModels from '@/modules/templates/ai-models';
import {
  compileModelInput,
  parseModelDescriptor,
  singleModelConfigSchema,
  templateInputSpecSchema,
  validateTemplateConfig,
  type ConfigIssue,
} from '@/lib/ai-model-config';
import { respData, respErr } from '@/lib/resp';

// Debug endpoint for the template editor: validate the CURRENT (unsaved)
// config through the full server-side chain and compile the request that
// would be sent to the model's provider (fal queue / kie jobs API).
// Optionally really submits. No credits are involved; admin only.

const FAL_QUEUE_BASE = 'https://queue.fal.run';
const KIE_API_BASE = 'https://api.kie.ai/api/v1';

export async function POST(req: Request) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return respErr('Unauthorized');
    const isAdmin = await hasPermission(session.user.id, 'admin.*');
    if (!isAdmin) return respErr('Forbidden');

    const body = await req.json();
    const sendReal: boolean = body?.sendReal === true;
    const testImageUrl: string =
      typeof body?.testImageUrl === 'string' ? body.testImageUrl.trim() : '';

    // 1. Payload shape.
    // 1. Config shape — only the model contract. Showcase completeness
    // (slug/name/cover) is a save/publish concern, not a debug one.
    const configParsed = singleModelConfigSchema.safeParse(
      body?.payload?.modelConfig
    );
    if (!configParsed.success) {
      const issue = configParsed.error.issues[0];
      return respData({
        success: false,
        issues: [
          {
            path: 'modelConfig',
            message: issue
              ? `${issue.path.join('.')}: ${issue.message}`
              : 'invalid model config',
          },
        ],
      });
    }
    const inputSpecParsed = templateInputSpecSchema.safeParse(
      body?.payload?.inputSpec
    );
    if (!inputSpecParsed.success) {
      return respData({
        success: false,
        issues: [
          {
            path: 'inputSpec',
            message:
              inputSpecParsed.error.issues[0]?.message || 'invalid input spec',
          },
        ],
      });
    }
    const config = configParsed.data;
    const inputSpec = inputSpecParsed.data;

    // 2. Model + descriptor.
    const model = await aiModels.getById(config.modelId);
    if (!model || model.status !== 'active') {
      return respData({
        success: false,
        issues: [
          {
            path: 'model',
            message: `Unknown or inactive model: ${config.modelId}`,
          },
        ],
      });
    }
    const descriptor = parseModelDescriptor(model.spec);
    if (!descriptor) {
      return respData({
        success: false,
        issues: [{ path: 'model', message: 'Model has no valid descriptor' }],
      });
    }
    const provider = model.provider || 'fal';

    // 3. Static validation.
    const staticCheck = validateTemplateConfig(descriptor, config, inputSpec);

    // 4. Compile with the test image standing in for every user binding.
    const userValues: Record<string, { url: string }> = {};
    const walk = (iv: unknown) => {
      const v = iv as {
        source?: string;
        inputId?: string;
        items?: unknown[];
        fields?: Record<string, unknown>;
      };
      if (v?.source === 'user' || v?.source === 'spread-user') {
        if (v.inputId) userValues[v.inputId] = { url: testImageUrl };
      }
      if (Array.isArray(v?.items)) v.items.forEach(walk);
      if (v?.fields) Object.values(v.fields).forEach(walk);
    };
    Object.values(config.input).forEach(walk);

    const compiled = compileModelInput(
      descriptor,
      config,
      inputSpec,
      userValues,
      {
        materializeDefaults: true,
      }
    );

    const issues: ConfigIssue[] = staticCheck.ok ? [] : staticCheck.issues;
    const compiledValue = compiled.ok ? compiled.value : null;
    if (!compiled.ok) issues.push(...compiled.issues);

    // fal's queue takes the model as the URL path; kie's unified jobs API
    // carries it in the request body instead.
    const requestUrl =
      provider === 'kie'
        ? `${KIE_API_BASE}/jobs/createTask`
        : `${FAL_QUEUE_BASE}/${config.modelId}`;
    if (issues.length > 0) {
      return respData({ success: false, issues, requestUrl });
    }

    // 5. Optional real submission — compiled input goes verbatim (kie gets it
    // wrapped in the {model, input} envelope).
    if (sendReal) {
      const configs = await getAllConfigs();
      const apiKey =
        provider === 'kie' ? configs.kie_api_key : configs.fal_api_key;
      if (!apiKey) {
        return respData({
          success: false,
          issues: [
            {
              path: 'submit',
              message: `${provider}_api_key is not configured (Settings → AI)`,
            },
          ],
          requestUrl,
          compiledInput: compiledValue,
        });
      }
      const submitBody =
        provider === 'kie'
          ? { model: config.modelId, input: compiledValue }
          : compiledValue;
      const upstream = await fetch(requestUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization:
            provider === 'kie' ? `Bearer ${apiKey}` : `Key ${apiKey}`,
        },
        body: JSON.stringify(submitBody),
      });
      const responseText = await upstream.text();
      let submitResponse: Record<string, unknown> | null = null;
      try {
        submitResponse = JSON.parse(responseText);
      } catch {
        submitResponse = { raw: responseText.slice(0, 2000) };
      }
      // kie answers HTTP 200 with {code, msg} even on business errors —
      // a non-200 code is a failed submission all the same.
      const kieCode = submitResponse?.code;
      const submitFailed =
        !upstream.ok ||
        (provider === 'kie' && typeof kieCode === 'number' && kieCode !== 200);
      if (submitFailed) {
        const message =
          provider === 'kie' && typeof submitResponse?.msg === 'string'
            ? `kie returned ${kieCode ?? upstream.status}: ${submitResponse.msg}`
            : `${provider} returned ${upstream.status}`;
        return respData({
          success: false,
          issues: [{ path: 'submit', message }],
          requestUrl,
          compiledInput: compiledValue,
          submit: submitResponse ?? undefined,
        });
      }
      return respData({
        success: true,
        requestUrl,
        compiledInput: compiledValue,
        submit: submitResponse,
      });
    }

    return respData({
      success: true,
      requestUrl,
      compiledInput: compiledValue,
    });
  } catch (error: any) {
    console.error('template debug failed:', error);
    return respErr(error?.message || 'template debug failed');
  }
}
