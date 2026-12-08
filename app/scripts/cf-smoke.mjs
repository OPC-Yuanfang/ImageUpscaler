import { findProjectRoot, publicUrl, readConfig } from './cf-config.mjs';

const config = readConfig(findProjectRoot());
const url = publicUrl(
  config.vars.CF_HEALTHCHECK_URL ||
    new URL('/', config.vars.NEXT_PUBLIC_APP_URL).href,
  'Health check URL'
);
let healthy = false;
for (let attempt = 1; attempt <= 6; attempt++) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      redirect: 'follow',
    });
    await response.body?.cancel();
    if (response.ok) {
      console.log(`Public health check passed: ${url} (${response.status})`);
      healthy = true;
      break;
    }
    console.error(`Health check attempt ${attempt}: HTTP ${response.status}`);
  } catch {
    console.error(`Health check attempt ${attempt}: request failed`);
  }
  if (attempt < 6) await new Promise((resolve) => setTimeout(resolve, 5000));
}
if (!healthy) process.exitCode = 1;
