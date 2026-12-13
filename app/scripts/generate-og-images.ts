/**
 * Generate the 1200x630 Open Graph images (home + 10 inner tool pages).
 *
 * Reuses the headless-Chrome rasterization approach from generate-samples.ts:
 * an HTML card (brand mark + page H1 + the page's sample "after" image) is
 * rendered by Chrome at exactly 1200x630 and converted to JPEG q88 via sips.
 *
 * Titles come from the en tools.json; sample mapping comes from the tool-page
 * registry, so this script stays in sync with the pages automatically.
 *
 * Usage: node --import tsx scripts/generate-og-images.ts [index | tool slug ...]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { hero } from '../src/config/locale/messages/en/landing.json';
import { getSampleById } from '../src/lib/upscaler/samples';
import { TOOL_PAGES } from '../src/config/tool-pages';

const CHROME_PATH =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_ROOT = path.resolve(import.meta.dirname, '..');
const OG_DIR = path.join(APP_ROOT, 'public/og');
const PUBLIC_DIR = path.join(APP_ROOT, 'public');

const MESSAGES: Record<string, { h1: string }> = JSON.parse(
  fs.readFileSync(
    path.join(APP_ROOT, 'src/config/locale/messages/en/tools.json'),
    'utf8'
  )
);

const BRAND = 'ImageUpscaler';
const DOMAIN = 'imageupscaler.dev';

interface CardSpec {
  file: string; // output file name (without extension)
  title: string;
  sampleAfterSrc: string;
  meta: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildHtml(spec: CardSpec): string {
  const title = escapeHtml(spec.title);
  const meta = escapeHtml(spec.meta);
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; overflow: hidden; position: relative;
    background: oklch(0.988 0.003 250); color: oklch(0.19 0.015 255);
    font-family: -apple-system, 'Segoe UI', 'Inter', sans-serif;
  }
  .glow {
    position: absolute; inset: 0;
    background:
      radial-gradient(720px 420px at 8% -10%, oklch(0.95 0.025 245 / 0.9), transparent 65%),
      radial-gradient(640px 420px at 108% 115%, oklch(0.942 0.024 248 / 0.8), transparent 60%);
  }
  .frame { position: absolute; inset: 24px; border: 1px solid oklch(0.905 0.008 250); border-radius: 28px; }
  .brand {
    position: absolute; top: 58px; left: 72px;
    display: flex; align-items: center; gap: 12px;
    font-size: 22px; font-weight: 600; letter-spacing: -0.01em;
  }
  .brand img { width: 32px; height: 32px; }
  .brand .domain { color: oklch(0.49 0.015 255); font-weight: 400; font-size: 18px; }
  .main { position: absolute; left: 72px; top: 178px; width: 560px; }
  .accent { width: 64px; height: 6px; border-radius: 3px; background: oklch(0.51 0.19 258); margin-bottom: 22px; }
  h1 { font-size: 50px; line-height: 1.14; letter-spacing: -0.02em; font-weight: 700; }
  .sub { margin-top: 18px; color: oklch(0.49 0.015 255); font-size: 20px; }
  .card {
    position: absolute; right: 72px; top: 118px; width: 440px;
    background: #fff; border: 1px solid oklch(0.905 0.008 250); border-radius: 24px;
    box-shadow: 0 28px 60px oklch(0.19 0.015 255 / 0.14); overflow: hidden;
  }
  .card img { display: block; width: 100%; height: 330px; object-fit: cover; }
  .badge {
    padding: 14px 18px; text-align: center;
    font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 15px;
    color: oklch(0.49 0.015 255); border-top: 1px solid oklch(0.905 0.008 250);
    background: oklch(0.956 0.006 250);
  }
</style></head>
<body>
  <div class="glow"></div>
  <div class="frame"></div>
  <div class="brand">
    <img src="file://${path.join(PUBLIC_DIR, 'logo.svg')}" alt="">
    ${BRAND}&nbsp;<span class="domain">· ${DOMAIN}</span>
  </div>
  <div class="main">
    <div class="accent"></div>
    <h1>${title}</h1>
    <div class="sub">Free · Real-ESRGAN AI · Runs in your browser</div>
  </div>
  <div class="card">
    <img src="file://${path.join(PUBLIC_DIR, spec.sampleAfterSrc.replace(/^\//, ''))}" alt="">
    <div class="badge">${meta}</div>
  </div>
</body></html>`;
}

function renderCard(spec: CardSpec, tmpDir: string): void {
  const htmlPath = path.join(tmpDir, `og-${spec.file}.html`);
  const pngPath = path.join(tmpDir, `og-${spec.file}.png`);
  const jpgPath = path.join(OG_DIR, `${spec.file}.jpg`);

  fs.writeFileSync(htmlPath, buildHtml(spec));

  execFileSync(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1200,630',
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'pipe' }
  );

  execFileSync(
    'sips',
    ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', pngPath, '--out', jpgPath],
    { stdio: 'pipe' }
  );

  const size = fs.statSync(jpgPath).size;
  console.log(
    `[og] ${spec.file}.jpg ${(size / 1024).toFixed(1)}KB ${size < 250 * 1024 ? 'OK' : 'TOO LARGE'}`
  );
}

async function main() {
  fs.mkdirSync(OG_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upscaler-og-'));

  const cards: CardSpec[] = [
    {
      file: 'index',
      title: hero.headline,
      sampleAfterSrc: '/samples/general-after.webp',
      meta: '320 × 240 → 1280 × 960 · Real-ESRGAN 4×',
    },
    ...TOOL_PAGES.map((page) => {
      const sample = getSampleById(page.preset.sampleId)!;
      return {
        file: page.slug,
        title: MESSAGES[page.slug].h1,
        sampleAfterSrc: sample.afterSrc,
        meta: `${sample.beforeWidth} × ${sample.beforeHeight} → ${sample.afterWidth} × ${sample.afterHeight} · Real-ESRGAN ${sample.scale === '4k' ? '4K' : '4×'}`,
      };
    }),
  ];

  const requested = process.argv.slice(2);
  for (const spec of cards) {
    if (requested.length && !requested.includes(spec.file)) continue;
    renderCard(spec, tmpDir);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
