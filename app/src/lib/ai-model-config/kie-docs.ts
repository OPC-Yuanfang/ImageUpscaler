// Server-side kie.ai docs helpers for descriptor import.
//
// docs.kie.ai is an Apidog-hosted SPA with no public openapi.json. The stable
// machine-readable sources are:
//   1. https://docs.kie.ai/llms.txt — index of every docs page
//   2. each model page's .md — embeds the full jobs/createTask OpenAPI spec
//      as a ```yaml code block (per-model input schema + model id enum)
// Server-side only: network access plus the yaml parser live here, and the
// browser would hit CORS fetching these directly.

import { parse as parseYaml } from 'yaml';

const KIE_LLMS_URL = 'https://docs.kie.ai/llms.txt';

// Task pages only — skip callbacks/webhooks/credits so reverse lookup
// doesn't drown in non-createTask pages.
const KIE_PAGE_EXCLUDE =
  /callback|webhook|credit|download-url|verification|quickstart|get-task|old-model/;

let llmsCache: { text: string; fetchedAt: number } | null = null;
const LLMS_TTL_MS = 60 * 60 * 1000;

export async function getKieLlmsIndex(): Promise<string> {
  if (llmsCache && Date.now() - llmsCache.fetchedAt < LLMS_TTL_MS) {
    return llmsCache.text;
  }
  const resp = await fetch(KIE_LLMS_URL);
  if (!resp.ok) throw new Error(`llms.txt returned ${resp.status}`);
  const text = await resp.text();
  llmsCache = { text, fetchedAt: Date.now() };
  return text;
}

/**
 * Reverse-lookup candidate doc pages for a kie model id via the llms.txt
 * index. market/{vendor}/{model}.md slugs usually equal the model id; legacy
 * section pages miss and fall back to the manual-URL import path.
 */
export function resolveKieDocPages(llms: string, modelId: string): string[] {
  const links = new Set<string>();
  for (const m of llms.matchAll(
    /\((https:\/\/docs\.kie\.ai\/[^)\s]+\.md)\)/g
  )) {
    const url = m[1];
    if (url.includes('/cn/') || KIE_PAGE_EXCLUDE.test(url)) continue;
    links.add(url);
  }

  const target = modelId.toLowerCase().replace(/^\/+|\/+$/g, '');
  const targetLast = target.split('/').pop() || target;
  const scored: { url: string; score: number }[] = [];
  for (const url of links) {
    const path = url
      .replace('https://docs.kie.ai/', '')
      .replace(/\.md$/, '')
      .toLowerCase();
    const bare = path.startsWith('market/')
      ? path.slice('market/'.length)
      : path;
    const last = bare.split('/').pop() || bare;
    let score = 0;
    if (bare === target) score = 4;
    else if (bare.endsWith(`/${target}`)) score = 3;
    else if (last === targetLast) score = 2;
    else if (targetLast && bare.includes(targetLast)) score = 1;
    if (score > 0) scored.push({ url, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  // Substring matches (score 1) are too weak to act on automatically.
  return scored
    .filter((s) => s.score === top && top >= 2)
    .map((s) => s.url)
    .slice(0, 6);
}

export interface KieSpecResult {
  spec: Record<string, unknown>;
  modelEnum: string[];
}

/**
 * Fetch a docs .md page and extract its embedded openapi spec. Returns null
 * when the page has no yaml block or no jobs/createTask request schema
 * (callback pages, guides, …).
 */
export async function fetchKieSpec(
  pageUrl: string
): Promise<KieSpecResult | null> {
  const resp = await fetch(pageUrl);
  if (!resp.ok) return null;
  const md = await resp.text();

  const block = md.match(/```yaml\s*\n([\s\S]*?)\n```/);
  if (!block) return null;
  let spec: Record<string, unknown>;
  try {
    spec = parseYaml(block[1]) as Record<string, unknown>;
  } catch {
    return null;
  }

  const schema =
    (spec['paths'] as Record<string, any> | undefined)?.[
      '/api/v1/jobs/createTask'
    ]?.post?.requestBody?.content?.['application/json']?.schema ?? null;
  if (!schema) return null;

  const modelEnumProp = (
    schema['properties'] as Record<string, any> | undefined
  )?.['model']?.['enum'];
  const modelEnum = Array.isArray(modelEnumProp)
    ? modelEnumProp.map(String)
    : [];
  return { spec, modelEnum };
}
