import type { Metadata } from 'next';
import Link from 'next/link';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata, TOOL_PAGE_DATE } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('batch-image-upscaler');
}

/**
 * Answer-first addendum rendered above the shared tool view: one canonical
 * 50-word answer for the covered keyword "batch image upscaler", the entity
 * facts a searcher needs up front, and a real FAQ below the workbench.
 * Dates always come from the tool-pages registry (never `new Date()`) so the
 * visible "Last updated" matches the sitemap lastmod exactly.
 */
const QUICK_ANSWER =
  'The batch image upscaler upscales up to 10 images at once with Real-ESRGAN AI, directly in your browser. It is completely free — no account, no watermark, no batch paywall — and nothing is uploaded. Pick one shared setting for the whole batch, preview each result, and download everything as a ZIP.';

const ENTITY_FACTS: Array<{ label: string; value: string }> = [
  { label: 'Cost', value: 'Free, ad-supported — no account and no paid batch tier' },
  { label: 'Limit', value: 'Up to 10 images per run with one shared setting' },
  { label: 'Privacy', value: 'Runs 100% locally — images never leave your browser' },
  { label: 'Export', value: 'Watermark-free PNG, single files or one ZIP' },
  { label: 'Last updated', value: TOOL_PAGE_DATE },
];

const BATCH_FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'Is the batch image upscaler free to use?',
    a: 'Yes — the whole tool is free and ad-supported. Batch processing, the ZIP download and watermark-free export need no account, and there is no paid batch tier.',
  },
  {
    q: 'Why does one batch stop at 10 images?',
    a: 'Upscaling runs on your own device, so the cap keeps memory use safe on ordinary laptops and phones. For bigger jobs, run consecutive batches — nothing is uploaded either way.',
  },
  {
    q: 'Can I apply different settings inside one batch?',
    a: 'No — one batch shares a single setting for engine, scale and format so every file stays consistent. For a different size or format, simply start a new batch.',
  },
];

export default function Page() {
  return (
    <>
      <section aria-label="Quick answer and facts" className="border-border bg-muted/40 border-b">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <p className="text-muted-foreground text-base leading-relaxed">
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

      <ToolPage slug="batch-image-upscaler" />

      <section aria-labelledby="batch-faq-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="batch-faq-heading" className="text-foreground text-2xl font-semibold">
            Batch image upscaler FAQ
          </h2>
          <div className="divide-border mt-6 divide-y">
            {BATCH_FAQ.map((item) => (
              <details key={item.q} className="py-4">
                <summary className="text-foreground cursor-pointer font-medium">{item.q}</summary>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
          <p className="text-muted-foreground mt-8 text-sm">
            Working on a single image instead? The{' '}
            <Link
              href="/increase-image-resolution"
              className="text-foreground font-medium underline underline-offset-4"
            >
              increase image resolution
            </Link>{' '}
            guide covers one-off upscaling, or head back to the{' '}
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
