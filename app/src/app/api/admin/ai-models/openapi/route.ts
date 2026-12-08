import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import { extractPageOverlay } from '@/lib/ai-model-config';
import {
  fetchKieSpec,
  getKieLlmsIndex,
  resolveKieDocPages,
} from '@/lib/ai-model-config/kie-docs';
import { respData, respErr } from '@/lib/resp';

// Server-side fetch of descriptor import sources. Browser-side fetch would
// hit CORS; this endpoint is admin-gated and whitelists:
//  - fal: the queue openapi.json (schema base) and the model page (UI overlay)
//  - kie: a docs.kie.ai *.md page (embeds the jobs/createTask openapi spec),
//    or a model id resolved through the docs llms.txt index

const QUEUE_OPENAPI_URL =
  /^https:\/\/fal\.ai\/api\/openapi\/queue\/openapi\.json\?endpoint_id=[\w./%-]+$/;
const MODEL_PAGE_URL = /^https:\/\/fal\.ai\/models\/[\w./-]+$/;
const KIE_DOC_URL =
  /^https:\/\/docs\.kie\.ai\/(?!cn\/)[a-z0-9-]+(?:\/[a-z0-9-]+)*\.md$/;

export async function POST(req: Request) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return respErr('Unauthorized');
    const isAdmin = await hasPermission(session.user.id, 'admin.*');
    if (!isAdmin) return respErr('Forbidden');

    const body = (await req.json()) as {
      url?: string;
      provider?: string;
      modelId?: string;
    };
    const target = (body.url || '').trim();

    // kie by model id: reverse-lookup the doc page via llms.txt, then try the
    // candidates until one exposes a jobs/createTask spec.
    if (body.provider === 'kie' && !target) {
      const modelId = (body.modelId || '').trim();
      if (!modelId) return respErr('modelId is required for kie import');
      const candidates = resolveKieDocPages(await getKieLlmsIndex(), modelId);
      if (candidates.length === 0) {
        return respErr(
          `No kie doc page found for "${modelId}" — open https://docs.kie.ai, find the model's API page and paste its .md URL`
        );
      }
      for (const pageUrl of candidates) {
        const result = await fetchKieSpec(pageUrl);
        if (result) return respData({ ...result, pageUrl });
      }
      return respErr(
        `None of the candidate pages expose jobs/createTask: ${candidates.join(', ')} — paste the exact .md URL`
      );
    }

    // kie by explicit doc URL.
    if (KIE_DOC_URL.test(target)) {
      const result = await fetchKieSpec(target);
      if (!result) {
        return respErr(
          'No jobs/createTask openapi found on the page — check the URL'
        );
      }
      return respData({ ...result, pageUrl: target });
    }

    const isQueueOpenapi = QUEUE_OPENAPI_URL.test(target);
    const isModelPage = MODEL_PAGE_URL.test(target);
    if (!isQueueOpenapi && !isModelPage) {
      return respErr('Only fal.ai or docs.kie.ai source URLs are accepted');
    }

    const upstream = await fetch(target, { redirect: 'follow' });
    if (!upstream.ok) {
      return respErr(`Source returned ${upstream.status}`);
    }

    // Model pages embed the playground UI overlay (important flags +
    // richer enums) as escaped JSON inside HTML — extract it server-side.
    if (isModelPage) {
      const html = await upstream.text();
      const overlay = extractPageOverlay(html);
      if (!overlay || Object.keys(overlay.fields).length === 0) {
        return respErr('No embedded input schema found on the model page');
      }
      return respData(overlay);
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      return respErr('Source did not return JSON — check the endpoint id');
    }
    const json = await upstream.json();
    return respData(json);
  } catch (error: any) {
    return respErr(error?.message || 'fetch openapi failed');
  }
}
