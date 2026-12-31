import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  OG_FALLBACKS,
  SCREENSHOT_PAGE_DATE,
  TOOL_PAGES,
  TOOL_PAGE_DATE,
  getToolPage,
} from './tool-pages';
import { EXTRA_SAMPLES, SHOWCASE_SAMPLES, getSampleById } from '../lib/upscaler/samples';
import sitemap from '../app/sitemap';

const APP_ROOT = path.resolve(process.cwd());
const SLUGS = TOOL_PAGES.map((p) => p.slug);

const TOOLS_JSON: Record<string, Record<string, unknown> | string> = JSON.parse(
  fs.readFileSync(
    path.join(APP_ROOT, 'src/config/locale/messages/en/tools.json'),
    'utf8'
  )
);

const ENGINE_VALUES = ['ai', 'fast'] as const;
const SCALE_VALUES = ['2x', '4x', 'hd', '4k'] as const;
const FORMAT_VALUES = ['png', 'jpeg', 'webp'] as const;
const MODE_VALUES = ['single', 'batch'] as const;

interface PageTexts {
  slug: string;
  intro: string;
  bodies: string[];
  steps: string[];
  faqAnswers: string[];
  relatedNote: string;
}

function pageTexts(slug: string): PageTexts {
  const page = TOOLS_JSON[slug] as Record<string, never>;
  const sections = page.sections as Array<{
    heading: string;
    body: string[];
    after?: string | string[];
  }>;
  return {
    slug,
    intro: page.intro as string,
    bodies: sections.flatMap((s) => [
      ...s.body,
      ...(Array.isArray(s.after) ? s.after : s.after ? [s.after] : []),
    ]),
    steps: page.steps as string[],
    faqAnswers: (page.faq as Array<{ q: string; a: string }>).map((f) => f.a),
    relatedNote: page.relatedNote as string,
  };
}

/** Strip inline-link markup, lowercase, drop punctuation. */
function normalize(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .toLowerCase()
    .replace(/[^a-z0-9\s']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sentences of >= 10 words extracted from a page's prose. */
function longSentences(texts: PageTexts): string[] {
  const all = [
    texts.intro,
    ...texts.bodies,
    ...texts.steps,
    ...texts.faqAnswers,
    texts.relatedNote,
  ];
  const sentences: string[] = [];
  for (const text of all) {
    for (const raw of text.split(/(?<=[.!?])\s+/)) {
      const normalized = normalize(raw);
      if (normalized.split(' ').length >= 10) sentences.push(normalized);
    }
  }
  return sentences;
}

describe('TOOL_PAGES registry', () => {
  it('has exactly the 11 planned slugs in plan order', () => {
    assert.equal(TOOL_PAGES.length, 11);
    assert.deepEqual(SLUGS, [
      'hd-photo-converter',
      'upscale-image-to-4k',
      'increase-image-resolution',
      'batch-image-upscaler',
      'real-esrgan-online',
      'jpeg-artifact-remover',
      'upscale-png',
      'ai-art-upscaler',
      'anime-image-upscaler',
      'upscale-product-photos',
      'upscale-screenshot',
    ]);
    assert.equal(new Set(SLUGS).size, 11, 'slugs must be unique');
  });

  it('carries a valid preset and metadata on every entry', () => {
    for (const page of TOOL_PAGES) {
      const { preset } = page;
      assert.ok(
        ENGINE_VALUES.includes(preset.engine as 'ai'),
        `engine: ${page.slug}`
      );
      assert.ok(
        SCALE_VALUES.includes(preset.scale as '2x'),
        `scale: ${page.slug}`
      );
      assert.ok(
        FORMAT_VALUES.includes(preset.format as 'png'),
        `format: ${page.slug}`
      );
      assert.ok(
        MODE_VALUES.includes(preset.mode as 'single'),
        `mode: ${page.slug}`
      );
      assert.ok(
        preset.quality >= 0.7 && preset.quality <= 1,
        `quality: ${page.slug}`
      );
      assert.ok(
        getSampleById(preset.sampleId),
        `sampleId must resolve: ${page.slug}`
      );

      assert.ok(page.shortName.length > 0 && page.shortName.length <= 30);
      assert.ok(
        ['size', 'type'].includes(page.group),
        `group must be size|type: ${page.slug}`
      );
      const fullTitle = `${page.seoTitle} · ImageUpscaler`;
      assert.ok(
        fullTitle.length <= 60,
        `title too long (${fullTitle.length}): ${fullTitle}`
      );
      assert.ok(
        page.seoDescription.length <= 155,
        `description too long (${page.seoDescription.length}): ${page.slug}`
      );

      assert.ok(
        page.relatedSlugs.length >= 3 && page.relatedSlugs.length <= 4,
        `relatedSlugs count: ${page.slug}`
      );
      for (const related of page.relatedSlugs) {
        assert.ok(getToolPage(related), `related slug exists: ${related}`);
        assert.notEqual(related, page.slug, 'no self-reference');
      }

      assert.equal(
        page.lastModified,
        page.slug === 'upscale-screenshot'
          ? SCREENSHOT_PAGE_DATE
          : TOOL_PAGE_DATE
      );
    assert.ok(page.priority > 0 && page.priority <= 1);
    assert.ok(['weekly', 'monthly', 'yearly'].includes(page.changefreq));
    }
  });

  it('groups pages into size (5) and type (6) with review-agreed shortNames', () => {
    const sizeSlugs = TOOL_PAGES.filter((p) => p.group === 'size').map((p) => p.slug);
    const typeSlugs = TOOL_PAGES.filter((p) => p.group === 'type').map((p) => p.slug);
    assert.deepEqual(sizeSlugs, [
      'hd-photo-converter',
      'upscale-image-to-4k',
      'increase-image-resolution',
      'batch-image-upscaler',
      'real-esrgan-online',
    ]);
    assert.deepEqual(typeSlugs, [
      'jpeg-artifact-remover',
      'upscale-png',
      'ai-art-upscaler',
      'anime-image-upscaler',
      'upscale-product-photos',
      'upscale-screenshot',
    ]);
    assert.equal(
      getToolPage('increase-image-resolution')?.shortName,
      'Increase Image Resolution'
    );
    assert.equal(
      getToolPage('batch-image-upscaler')?.shortName,
      'Batch Image Upscaler'
    );
  });

  it('keeps extra samples separate from SHOWCASE_SAMPLES', () => {
    assert.equal(SHOWCASE_SAMPLES.length, 6);
    assert.ok(!SHOWCASE_SAMPLES.some((s) => s.id === 'jpeg'));
    assert.equal(EXTRA_SAMPLES.length, 3);
    for (const sample of EXTRA_SAMPLES) {
      assert.ok(fs.existsSync(path.join(APP_ROOT, 'public', sample.beforeSrc)));
      assert.ok(fs.existsSync(path.join(APP_ROOT, 'public', sample.afterSrc)));
    }
    const logo = getSampleById(getToolPage('upscale-png')!.preset.sampleId)!;
    const uhd = getSampleById(getToolPage('upscale-image-to-4k')!.preset.sampleId)!;
    assert.match(logo.beforeSrc, /\.png$/);
    assert.match(logo.afterSrc, /\.png$/);
    assert.equal(uhd.afterWidth, 3840);
    assert.equal(getSampleById('jpeg')?.id, 'jpeg');
  });

  it('ships the extra jpeg sample files with real dimensions', () => {
    const jpeg = getSampleById('jpeg')!;
    const beforePath = path.join(APP_ROOT, 'public', jpeg.beforeSrc.replace(/^\//, ''));
    const afterPath = path.join(APP_ROOT, 'public', jpeg.afterSrc.replace(/^\//, ''));
    assert.ok(fs.existsSync(beforePath), `missing ${beforePath}`);
    assert.ok(fs.existsSync(afterPath), `missing ${afterPath}`);

    // JPEG before: scan for SOF0/SOF2 marker
    const beforeBuf = fs.readFileSync(beforePath);
    assert.equal(beforeBuf[0], 0xff);
    assert.equal(beforeBuf[1], 0xd8);
    let offset = 2;
    let dims: { w: number; h: number } | null = null;
    while (offset < beforeBuf.length - 8) {
      if (beforeBuf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = beforeBuf[offset + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        dims = {
          h: beforeBuf.readUInt16BE(offset + 5),
          w: beforeBuf.readUInt16BE(offset + 7),
        };
        break;
      }
      offset += 2 + beforeBuf.readUInt16BE(offset + 2);
    }
    assert.deepEqual(dims, { w: 320, h: 240 });

    // WebP after: RIFF/WEBP magic
    const afterBuf = fs.readFileSync(afterPath);
    assert.equal(afterBuf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(afterBuf.subarray(8, 12).toString('ascii'), 'WEBP');
  });
});

describe('tool routes and OG assets', () => {
  it('has a static route folder per slug (no dynamic [slug] under (tools))', () => {
    assert.equal(
      fs.existsSync(path.join(APP_ROOT, 'src/app/[locale]/(tools)/[slug]')),
      false,
      '(tools)/[slug] would collide with the legal (pages)/[slug] route'
    );
    for (const slug of SLUGS) {
      const routeFile = path.join(
        APP_ROOT,
        `src/app/[locale]/(tools)/${slug}/page.tsx`
      );
      assert.ok(fs.existsSync(routeFile), `missing route: ${routeFile}`);
      const source = fs.readFileSync(routeFile, 'utf8');
      assert.ok(
        source.includes(`getToolPageMetadata('${slug}')`) &&
          source.includes(`<ToolPage slug="${slug}" />`),
        `route content mismatch: ${slug}`
      );
    }
    assert.ok(
      fs.existsSync(path.join(APP_ROOT, 'src/app/[locale]/(tools)/layout.tsx'))
    );
  });

  it('has an OG image for the home page and every slug', () => {
    assert.ok(fs.existsSync(path.join(APP_ROOT, 'public/og/index.jpg')));
    for (const slug of SLUGS) {
      // Slugs whose dedicated asset has not shipped yet fall back to the
      // shared site image (OG_FALLBACKS) — metadata must never point at a
      // missing file.
      const ogFile = path.join(
        APP_ROOT,
        'public',
        (OG_FALLBACKS[slug] ?? `/og/${slug}.jpg`).replace(/^\//, '')
      );
      assert.ok(fs.existsSync(ogFile), `missing OG image: ${ogFile}`);
      const size = fs.statSync(ogFile).size;
      assert.ok(size < 250 * 1024, `OG image too large: ${slug}`);
    }
  });
});

describe('tools.json content', () => {
  it('has shared chrome strings', () => {
    assert.equal(TOOLS_JSON.breadcrumbHome, 'Home');
    assert.ok((TOOLS_JSON.ctaLabel as string).length > 0);
  });

  it('has every required field per page with 3-4 steps and >= 5 FAQs', () => {
    for (const slug of SLUGS) {
      const page = TOOLS_JSON[slug] as Record<string, unknown>;
      for (const field of [
        'h1',
        'intro',
        'sections',
        'stepsTitle',
        'steps',
        'faqTitle',
        'faq',
        'relatedTitle',
        'relatedNote',
      ]) {
        assert.ok(page[field] !== undefined, `missing ${field}: ${slug}`);
      }
      const steps = page.steps as string[];
      assert.ok(
        steps.length >= 3 && steps.length <= 4,
        `steps count: ${slug}`
      );
      const faq = page.faq as Array<{ q: string; a: string }>;
      assert.ok(faq.length >= 5, `faq count: ${slug}`);
      for (const item of faq) {
        assert.ok(item.q.length > 0 && item.a.length > 0);
      }
      const sections = page.sections as Array<Record<string, unknown>>;
      assert.ok(sections.length >= 5, `sections count: ${slug}`);
      for (const section of sections) {
        assert.ok(
          typeof section.heading === 'string' && section.heading.length > 0
        );
        assert.ok(Array.isArray(section.body));
        if (section.table) {
          const table = section.table as { headers: string[]; rows: string[][] };
          assert.ok(table.headers.length > 0);
          assert.ok(table.rows.length > 0);
          for (const row of table.rows) {
            assert.equal(row.length, table.headers.length, `table row width: ${slug}`);
          }
        }
      }
    }
  });

  it('keeps every H2, H1 and FAQ question unique across all pages', () => {
    const h1s: string[] = [];
    const headings: string[] = [];
    const questions: string[] = [];
    for (const slug of SLUGS) {
      const page = TOOLS_JSON[slug] as Record<string, unknown>;
      h1s.push(page.h1 as string);
      const sections = page.sections as Array<{ heading: string }>;
      for (const section of sections) headings.push(section.heading);
      headings.push(page.stepsTitle as string);
      headings.push(page.faqTitle as string);
      headings.push(page.relatedTitle as string);
      for (const item of page.faq as Array<{ q: string }>) {
        questions.push(item.q);
      }
    }
    assert.equal(new Set(h1s).size, 11, 'H1s must be unique');
    assert.equal(
      new Set(headings).size,
      headings.length,
      'all H2s must be unique across pages'
    );
    assert.equal(
      new Set(questions).size,
      questions.length,
      'FAQ questions must be unique across pages'
    );
  });

  it('has zero duplicate long sentences across any two pages', () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const slug of SLUGS) {
      for (const sentence of longSentences(pageTexts(slug))) {
        const owner = seen.get(sentence);
        if (owner && owner !== slug) {
          duplicates.push(`${owner} <-> ${slug}: ${sentence}`);
        }
        if (!owner) seen.set(sentence, slug);
      }
    }
    assert.deepEqual(duplicates, []);
  });
});

describe('sitemap', () => {
  it('returns exactly 16 URLs with fixed-date lastModified', () => {
    const entries = sitemap();
    assert.equal(entries.length, 16);

    const home = entries[0];
    assert.equal(home.url, 'http://localhost:3000');

    const urls = entries.map((e) => e.url);
    assert.equal(new Set(urls).size, 16, 'URLs must be unique');
    for (const slug of SLUGS) {
      assert.ok(
        urls.some((u) => u.endsWith(`/${slug}`)),
        `sitemap missing: ${slug}`
      );
    }
    for (const tail of ['/pricing', '/privacy-policy', '/terms-of-service', '/cookie-policy']) {
      assert.ok(urls.some((u) => u.endsWith(tail)), `sitemap missing: ${tail}`);
    }

    for (const entry of entries) {
      const lastModified = entry.lastModified as string | Date;
      assert.equal(typeof lastModified, 'string', 'lastModified must be a fixed string');
      assert.match(lastModified as string, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(entry.changeFrequency);
      assert.ok(typeof entry.priority === 'number');
    }
  });
});
