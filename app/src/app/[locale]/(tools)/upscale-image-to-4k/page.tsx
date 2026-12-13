import type { Metadata } from 'next';
import Link from 'next/link';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('upscale-image-to-4k');
}

export default function Page() {
  return (
    <>
      <ToolPage slug="upscale-image-to-4k" />
      <section aria-labelledby="fourk-guide-links-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-guide-links-heading" className="text-foreground text-2xl font-semibold">
            Prefer a dedicated 4K tool?
          </h2>
          <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
            This page is the walkthrough. If you would rather just drop in a file and go, the{' '}
            <Link
              href="/4k-image-upscaler"
              className="text-foreground font-medium underline underline-offset-4"
            >
              4K image upscaler
            </Link>{' '}
            is the same Real-ESRGAN engine with the 4K preset preselected — free, no sign-up, and
            nothing leaves your browser.
          </p>
        </div>
      </section>
    </>
  );
}
