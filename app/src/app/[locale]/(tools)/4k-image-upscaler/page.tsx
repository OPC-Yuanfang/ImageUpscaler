import type { Metadata } from 'next';
import Link from 'next/link';

import { UpscalerWorkbench } from '@/components/upscaler/upscaler-workbench';
import { baseUrl } from '@/config/locale';
import { GROWTH_DAY_MERGE_DATE, type ToolPreset } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: '4K Image Upscaler — Free & Online',
    description:
      'Free browser-based 4K image upscaler: Real-ESRGAN enlarges any image to a 3840px long edge. No upload, no account, no watermark — PNG or JPEG export.',
    alternates: { canonical: `${baseUrl}/4k-image-upscaler` },
  };
}

/**
 * Growth-day (2026-12-12) standalone page for the covered keyword
 * "4k image upscaler". On the 2026-12-20 growth day the verb-phrase intent
 * ("upscale image to 4k") was merged into this page — see the H2 section
 * and FAQ below — instead of shipping a competing new route
 * (anti-cannibalization). It ships outside
 * the pinned 10-page registry, so it cannot use the shared `ToolPage` block
 * (no tools.json entry); it renders the same workbench with the 4K preset
 * plus its own answer-first copy, entity facts and FAQ. The visible date
 * comes from the registry's `GROWTH_DAY_MERGE_DATE` — never `new Date()`.
 */
const FOUR_K_PRESET: ToolPreset = {
  engine: 'ai',
  scale: '4k',
  format: 'png',
  quality: 0.92,
  mode: 'single',
  sampleId: 'scenery',
};

// 47 words — the canonical answer-first passage for "4k image upscaler".
const QUICK_ANSWER =
  'The 4K image upscaler enlarges any image to 4K UHD — a 3840px long edge — with Real-ESRGAN AI, free and without sign-up, directly in your browser. Nothing is uploaded and no watermark is added. Drop in a file, pick 4K, and download a clean PNG, JPEG or WebP.';

const ENTITY_FACTS: Array<{ label: string; value: string }> = [
  { label: 'Cost', value: 'Free, ad-supported — no account, no paid 4K tier' },
  { label: 'Output', value: '4K UHD = 3840px long edge, ratio kept; export cap 8192px (~33.5MP)' },
  { label: 'Input', value: 'JPG, PNG or WebP, up to 20MB per image' },
  { label: 'Privacy', value: 'Runs 100% locally — images never leave your browser' },
  { label: 'Last updated', value: GROWTH_DAY_MERGE_DATE },
];

const FOUR_K_FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'Is the 4K image upscaler free?',
    a: 'Yes — free and ad-supported. The 4K preset, unlimited runs and watermark-free export need no account, and because everything runs on your own device there is no server cost to gate behind a paywall.',
  },
  {
    q: 'What resolution do I get, exactly?',
    a: '4K mode sets the long edge to 3840px and keeps your aspect ratio: a 16:9 landscape becomes 3840×2160, a 3:2 photo becomes 3840×2560. Exports stop at 8192px long edge (about 33.5MP) — comfortably above every 4K target.',
  },
  {
    q: 'Will it sharpen detail my photo never had?',
    a: 'Partly. Real-ESRGAN rebuilds plausible texture and clean edges while it enlarges, so the result looks sharper — but information the original never captured cannot be invented. The smaller or more compressed the input, the softer the 4K result.',
  },
  {
    q: 'Which export format should I pick at 4K?',
    a: 'PNG for lossless quality (largest files), WebP for the best size/quality balance, JPEG at quality 92 for photos. A 3840px PNG can easily exceed 10MB, so switch to WebP or JPEG when file size matters.',
  },
  {
    q: 'How do I upscale an image to 4K?',
    a: 'Drop your file into the workbench above — the 4K preset is already selected. It sets the long edge to 3840px while keeping your aspect ratio (a 16:9 photo becomes 3840 × 2160, uncropped), and exports stop at 8192px on the long edge, well above the 4K target. Keep PNG for lossless output or pick JPEG or WebP in Advanced settings, then download the result — free and without an account.',
  },
];

export default function Page() {
  return (
    <>
      <section aria-label="Quick answer and facts" className="border-border bg-muted/40 border-b">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <h1 className="text-foreground text-3xl font-semibold">4K Image Upscaler — Free and Online</h1>
          <p className="text-muted-foreground mt-4 text-base leading-relaxed">
            <span className="text-foreground font-semibold">In short: </span>
            {QUICK_ANSWER}
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {ENTITY_FACTS.map((fact) => (
              <li key={fact.label} className="text-muted-foreground">
                <span className="text-foreground font-medium">{fact.label}:</span> {fact.value}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-label="4K upscaler workbench">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <UpscalerWorkbench initialPreset={FOUR_K_PRESET} />
        </div>
      </section>

      <section aria-labelledby="fourk-how-heading">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-how-heading" className="text-foreground text-2xl font-semibold">
            How to use the 4K image upscaler
          </h2>
          <ol className="text-muted-foreground mt-6 list-decimal space-y-3 pl-5 text-sm leading-relaxed">
            <li>Drop in an image — JPG, PNG or WebP, up to 20MB. It stays on your device.</li>
            <li>The 4K preset is already selected: long edge 3840px, aspect ratio preserved.</li>
            <li>Compare before and after, then export PNG, WebP or JPEG at quality 92.</li>
          </ol>
        </div>
      </section>

      <section aria-labelledby="fourk-verb-heading">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-verb-heading" className="text-foreground text-2xl font-semibold">
            Upscale image to 4K
          </h2>
          <p className="text-muted-foreground mt-6 text-sm leading-relaxed">
            Need to upscale image to 4K without installing anything? Drop a file into the workbench
            above — this page opens with the 4K preset already selected, which sets the long edge
            to 3840px and keeps your aspect ratio, so a 16:9 photo lands at 3840 × 2160 uncropped.
            Real-ESRGAN rebuilds edges and texture while it enlarges, and exports stop at an
            8192px long edge (about 33.5MP), far above the 4K target. Keep PNG for lossless output,
            or switch to JPEG or WebP in Advanced settings when file size matters.
          </p>
        </div>
      </section>

      <section aria-labelledby="fourk-faq-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-faq-heading" className="text-foreground text-2xl font-semibold">
            4K image upscaler FAQ
          </h2>
          <div className="divide-border mt-6 divide-y">
            {FOUR_K_FAQ.map((item) => (
              <details key={item.q} className="py-4">
                <summary className="text-foreground cursor-pointer font-medium">{item.q}</summary>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
          <p className="text-muted-foreground mt-8 text-sm leading-relaxed">
            Prefer the walkthrough? The{' '}
            <Link
              href="/upscale-image-to-4k"
              className="text-foreground font-medium underline underline-offset-4"
            >
              upscale image to 4K
            </Link>{' '}
            guide explains every 4K setting, the{' '}
            <Link
              href="/upscale-png"
              className="text-foreground font-medium underline underline-offset-4"
            >
              PNG upscaler
            </Link>{' '}
            keeps logos transparent, and the{' '}
            <Link
              href="/jpeg-artifact-remover"
              className="text-foreground font-medium underline underline-offset-4"
            >
              JPEG artifact remover
            </Link>{' '}
            cleans compression noise first. Whole folders belong on the{' '}
            <Link
              href="/batch-image-upscaler"
              className="text-foreground font-medium underline underline-offset-4"
            >
              batch image upscaler
            </Link>{' '}
            — or head back to the{' '}
            <Link href="/" className="text-foreground font-medium underline underline-offset-4">
              image upscaler
            </Link>{' '}
            home page.
          </p>
        </div>
      </section>
    </>
  );
}
