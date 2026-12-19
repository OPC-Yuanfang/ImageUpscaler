// Post-deploy public smoke check, kept in the repository as an offline
// reference for the platform's live verification of imageupscaler.dev.
// It performs real HTTP requests only when run manually (never as repo CI
// evidence). All targets derive from wrangler.jsonc — no hardcoded staging
// host: the homepage comes from CF_HEALTHCHECK_URL (falling back to the
// APP_URL root), plus two representative inner pages (e.g. a tool page)
// resolved from the deployed site's sitemap so real routes are checked.
import { findProjectRoot, publicUrl, readConfig } from './cf-config.mjs';

const config = readConfig(findProjectRoot());
const appUrl = publicUrl(
  config.vars.NEXT_PUBLIC_APP_URL,
  'vars.NEXT_PUBLIC_APP_URL'
);
const homeUrl = publicUrl(
  config.vars.CF_HEALTHCHECK_URL || new URL('/', appUrl).href,
  'Health check URL'
);

const TIMEOUT_MS = 15000;
const RETRY_DELAY_MS = 5000;

async function fetchWithRetry(url, attempts, label) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'follow',
      });
      if (response.ok) {
        console.log(`${label} passed: ${url} (${response.status})`);
        return response;
      }
      await response.body?.cancel();
      console.error(`${label} attempt ${attempt}: HTTP ${response.status}`);
    } catch {
      console.error(`${label} attempt ${attempt}: request failed`);
    }
    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
  return null;
}

async function innerPageUrls(attempts) {
  const base = new URL(appUrl);
  const sitemapUrl = new URL('/sitemap.xml', homeUrl).href;
  const response = await fetchWithRetry(sitemapUrl, attempts, 'Sitemap');
  if (!response) return [];
  const xml = await response.text();
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)]
    .map((match) => {
      try {
        return new URL(match[1].trim(), base);
      } catch {
        return null;
      }
    })
    .filter(
      (url) =>
        url?.origin === base.origin &&
        url.pathname !== '/' &&
        !url.pathname.endsWith('.xml')
    )
    .map((url) => url.href)
    .slice(0, 2);
}

let healthy = true;

const homeResponse = await fetchWithRetry(homeUrl, 6, 'Homepage');
if (!homeResponse) {
  healthy = false;
} else {
  await homeResponse.body?.cancel();
}

const innerUrls = await innerPageUrls(3);
if (innerUrls.length < 2) {
  console.error('Sitemap did not provide two inner pages to check.');
  healthy = false;
}
for (const url of innerUrls) {
  const response = await fetchWithRetry(url, 3, 'Inner page');
  if (!response) {
    healthy = false;
  } else {
    await response.body?.cancel();
  }
}

if (healthy) {
  console.log(`Smoke check passed for ${appUrl}`);
} else {
  console.error(`Smoke check failed for ${appUrl}`);
  process.exitCode = 1;
}
