import type { Metadata } from 'next';

import { baseUrl } from './locale';
import type { OutputFormat, ScaleMode, UpscaleEngine } from '../lib/upscaler/types';

/**
 * Single source of truth for the inner tool pages (SEO plan week 1,
 * docs/shipsolo/10-seo/seo-plan.md §3.1; later growth cycles appended
 * entries such as /upscale-screenshot with their own fixed dates). Order
 * here drives sitemap order, the footer tool column and the "related
 * tools" resolution.
 */
export interface ToolPreset {
  engine: UpscaleEngine;
  scale: ScaleMode;
  format: OutputFormat;
  /** 0.70–1.00, applied to jpeg/webp export (mirrors the quality slider). */
  quality: number;
  mode: 'single' | 'batch';
  sampleId: string;
}

export interface ToolPageDef {
  slug: string;
  preset: ToolPreset;
  /** Footer + "related tools" compact label. */
  shortName: string;
  /**
   * Navigation grouping: 'size' = goal/resolution intent (grouped with the
   * homepage upscaler), 'type' = image-type intent.
   */
  group: 'size' | 'type';
  /** Core title WITHOUT the ` · ImageUpscaler` suffix (root layout adds it). */
  seoTitle: string;
  seoDescription: string;
  relatedSlugs: string[];
  priority: number;
  changefreq: 'weekly' | 'monthly' | 'yearly';
  /** Fixed date string — never `new Date()` (keeps sitemap lastmod stable). */
  lastModified: string;
}

export const TOOL_PAGE_DATE = '2026-12-13';

/**
 * Growth-day (2026-12-12) standalone routes: pages shipped outside the
 * pinned 10-page registry carry this fixed date instead (never `new Date()`).
 */
export const GROWTH_DAY_DATE = '2026-12-12';

/**
 * Growth-day (2026-12-20) content merge: the verb-phrase intent
 * "upscale image to 4k" is folded into the existing /4k-image-upscaler
 * page instead of a new route (anti-cannibalization). Pages whose content
 * actually changed that day carry this fixed date — never `new Date()`.
 */
export const GROWTH_DAY_MERGE_DATE = '2026-12-20';

/**
 * Screenshot guide (2026-12-20): the /upscale-screenshot page shipped with
 * its content written this day. Fixed date — never `new Date()`.
 */
export const SCREENSHOT_PAGE_DATE = '2026-12-20';

/**
 * Keyword coverage registry (growth day, 2026-12-12). The `/` homepage owns
 * the head term; each inner page targets a distinct long-tail variant so two
 * pages never compete for the same query. Before assigning a keyword here,
 * check it is not already covered by another entry (including `/`).
 *
 * 4K intent is split by wording: verb phrases (`upscale image to 4k`) stay
 * on the `/upscale-image-to-4k` guide, the noun phrase (`4k image upscaler`)
 * owns the standalone `/4k-image-upscaler` page shipped the same day.
 */
export const COVERED_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  '/': ['image upscaler', 'upscale image online', 'enlarge image online'],
  '/batch-image-upscaler': [
    'batch image upscaler',
    'bulk image upscaler',
    'upscale multiple images at once',
  ],
  '/upscale-image-to-4k': [
    'upscale image to 4k',
    'convert image to 4k',
    'make image 4k',
  ],
  '/4k-image-upscaler': [
    '4k image upscaler',
    '4k image upscaler online',
    'free 4k image upscaler',
  ],
  '/upscale-screenshot': [
    'upscale screenshot',
    'enlarge screenshot',
    'upscale screenshot without blur',
  ],
};

export const TOOL_PAGES: ToolPageDef[] = [
  {
    slug: 'hd-photo-converter',
    preset: { engine: 'ai', scale: 'hd', format: 'png', quality: 0.92, mode: 'single', sampleId: 'general' },
    shortName: 'HD Photo Converter',
    group: 'size',
    seoTitle: 'HD Photo Converter — Free & Online',
    seoDescription:
      'Convert photos to HD (1920px long edge) in your browser with Real-ESRGAN. Free, no sign-up, no upload — before-and-after preview and PNG export.',
    relatedSlugs: ['upscale-image-to-4k', 'jpeg-artifact-remover', 'batch-image-upscaler', 'increase-image-resolution'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'upscale-image-to-4k',
    preset: { engine: 'ai', scale: '4k', format: 'png', quality: 0.92, mode: 'single', sampleId: 'uhd' },
    shortName: '4K Image Upscaler',
    group: 'size',
    seoTitle: 'Upscale Image to 4K Online — Free AI',
    seoDescription:
      'Upscale any image to 4K UHD (3840px long edge) online for free. Real-ESRGAN AI runs locally in your browser — no upload, no watermark, PNG export.',
    relatedSlugs: ['hd-photo-converter', 'increase-image-resolution', 'batch-image-upscaler', 'upscale-product-photos'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'increase-image-resolution',
    preset: { engine: 'ai', scale: '2x', format: 'png', quality: 0.92, mode: 'single', sampleId: 'portrait' },
    shortName: 'Increase Image Resolution',
    group: 'size',
    seoTitle: 'Increase Image Resolution Online',
    seoDescription:
      'Increase image resolution online with Real-ESRGAN AI. 2×, 4×, HD or 4K, free and watermark-free — images never leave your browser.',
    relatedSlugs: ['upscale-image-to-4k', 'batch-image-upscaler', 'hd-photo-converter', 'real-esrgan-online'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'batch-image-upscaler',
    preset: { engine: 'ai', scale: '4x', format: 'png', quality: 0.92, mode: 'batch', sampleId: 'product' },
    shortName: 'Batch Image Upscaler',
    group: 'size',
    seoTitle: 'Batch Image Upscaler — 10 at Once, Free',
    seoDescription:
      'Upscale up to 10 images at once for free. One shared setting, ZIP download, 100% local processing — no account, no watermark, no batch paywall.',
    relatedSlugs: ['upscale-image-to-4k', 'upscale-product-photos', 'increase-image-resolution', 'anime-image-upscaler'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'real-esrgan-online',
    preset: { engine: 'ai', scale: '4x', format: 'png', quality: 0.92, mode: 'single', sampleId: 'general' },
    shortName: 'Real-ESRGAN Online',
    group: 'size',
    seoTitle: 'Real-ESRGAN Online — Free, In-Browser',
    seoDescription:
      'Run the official Real-ESRGAN realesr-general-x4v3 model online, free, in your browser. No install, no upload — model, version and license documented.',
    relatedSlugs: ['increase-image-resolution', 'upscale-png', 'jpeg-artifact-remover', 'anime-image-upscaler'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'jpeg-artifact-remover',
    preset: { engine: 'ai', scale: '2x', format: 'jpeg', quality: 0.92, mode: 'single', sampleId: 'jpeg' },
    shortName: 'JPEG Artifact Remover',
    group: 'type',
    seoTitle: 'JPEG Artifact Remover — Clean Up JPGs',
    seoDescription:
      'Remove JPEG artifacts online — Real-ESRGAN rebuilds blocky, compressed JPGs while it upscales. Free, in-browser, and nothing is uploaded.',
    relatedSlugs: ['upscale-png', 'hd-photo-converter', 'increase-image-resolution', 'real-esrgan-online'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'upscale-png',
    preset: { engine: 'ai', scale: '4x', format: 'png', quality: 0.92, mode: 'single', sampleId: 'logo' },
    shortName: 'PNG Upscaler',
    group: 'type',
    seoTitle: 'PNG Upscaler — Transparency Preserved',
    seoDescription:
      'Upscale PNG images online with transparency preserved. Free Real-ESRGAN AI in your browser — no upload, no watermark, lossless PNG export.',
    relatedSlugs: ['real-esrgan-online', 'upscale-image-to-4k', 'jpeg-artifact-remover', 'ai-art-upscaler'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'ai-art-upscaler',
    preset: { engine: 'ai', scale: '4k', format: 'png', quality: 0.92, mode: 'single', sampleId: 'artwork' },
    shortName: 'AI Art Upscaler',
    group: 'type',
    seoTitle: 'AI Art Upscaler — Midjourney, DALL·E, SD',
    seoDescription:
      'Upscale AI-generated art to 4K with Real-ESRGAN in your browser. Keeps lines and color clean — free, no sign-up, images never uploaded.',
    relatedSlugs: ['anime-image-upscaler', 'upscale-image-to-4k', 'upscale-png', 'upscale-product-photos'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'anime-image-upscaler',
    preset: { engine: 'ai', scale: '4x', format: 'png', quality: 0.92, mode: 'single', sampleId: 'artwork' },
    shortName: 'Anime Upscaler',
    group: 'type',
    seoTitle: 'Anime Image Upscaler — Free & Online',
    seoDescription:
      'Upscale anime images and illustrations online with Real-ESRGAN. Clean lines, smooth color, free and unlimited — runs locally in your browser.',
    relatedSlugs: ['ai-art-upscaler', 'upscale-image-to-4k', 'batch-image-upscaler', 'real-esrgan-online'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    slug: 'upscale-product-photos',
    preset: { engine: 'ai', scale: '4x', format: 'jpeg', quality: 0.92, mode: 'single', sampleId: 'product' },
    shortName: 'Product Photo Upscaler',
    group: 'type',
    seoTitle: 'Upscale Product Photos — Free AI',
    seoDescription:
      'Upscale product photos to marketplace size requirements with Real-ESRGAN. Free, local, batch-friendly — with an official platform size cheat sheet.',
    relatedSlugs: ['batch-image-upscaler', 'upscale-image-to-4k', 'hd-photo-converter', 'jpeg-artifact-remover'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: TOOL_PAGE_DATE,
  },
  {
    // Growth-cycle addition (2026-12-20): screenshot text-sharpness intent.
    slug: 'upscale-screenshot',
    preset: { engine: 'fast', scale: '2x', format: 'png', quality: 0.92, mode: 'single', sampleId: 'text' },
    shortName: 'Screenshot Upscaler',
    group: 'type',
    seoTitle: 'Upscale Screenshot — Keep Text Sharp',
    seoDescription:
      'Upscale screenshots online without blurring text. Fast Resample keeps lettering crisp at 2×, PNG export avoids recompression — free, no upload.',
    relatedSlugs: ['upscale-png', 'jpeg-artifact-remover', 'increase-image-resolution', 'hd-photo-converter'],
    priority: 0.8,
    changefreq: 'monthly',
    lastModified: SCREENSHOT_PAGE_DATE,
  },
];

export function getToolPage(slug: string): ToolPageDef | undefined {
  return TOOL_PAGES.find((page) => page.slug === slug);
}

/**
 * Slugs whose dedicated OG asset has not shipped yet resolve to the shared
 * site image instead, so metadata never points at a missing file.
 */
export const OG_FALLBACKS: Readonly<Record<string, string>> = {
  'upscale-screenshot': '/og/index.jpg',
};

/** Page metadata for each static inner route (canonical + per-page OG image). */
export function getToolPageMetadata(slug: string): Metadata {
  const page = getToolPage(slug);
  if (!page) return {};

  const ogImage = OG_FALLBACKS[page.slug] ?? `/og/${page.slug}.jpg`;

  return {
    title: page.seoTitle,
    description: page.seoDescription,
    alternates: { canonical: `${baseUrl}/${page.slug}` },
    openGraph: {
      type: 'website',
      title: `${page.seoTitle} · ImageUpscaler`,
      description: page.seoDescription,
      url: `${baseUrl}/${page.slug}`,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${page.shortName} — free Real-ESRGAN preview in your browser`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${page.seoTitle} · ImageUpscaler`,
      description: page.seoDescription,
      images: [ogImage],
    },
  };
}
