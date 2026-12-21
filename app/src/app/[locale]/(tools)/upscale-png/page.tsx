import type { Metadata } from 'next';
import Link from 'next/link';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('upscale-png');
}

export default function Page() {
  return (
    <>
      <ToolPage slug="upscale-png" />
      <section aria-labelledby="fourk-png-links-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-png-links-heading" className="text-foreground text-2xl font-semibold">
            4K output for transparent PNGs
          </h2>
          <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
            Need a logo or sticker at wallpaper size? The{' '}
            <Link
              href="/4k-image-upscaler"
              className="text-foreground font-medium underline underline-offset-4"
            >
              4K image upscaler
            </Link>{' '}
            enlarges to a 3840px long edge and exports PNG, so transparency survives — pair it
            with the lossless export settings on this page.
          </p>
        </div>
      </section>
      <section aria-labelledby="screenshot-links-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="screenshot-links-heading" className="text-foreground text-2xl font-semibold">
            Screenshots with small text
          </h2>
          <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
            Upscaling a capture of an app or website? The{' '}
            <Link
              href="/upscale-screenshot"
              className="text-foreground font-medium underline underline-offset-4"
            >
              screenshot upscaler
            </Link>{' '}
            opens with Fast Resample at 2× and PNG export, so UI lettering keeps its exact
            shapes — pair it with the lossless export settings on this page.
          </p>
        </div>
      </section>
    </>
  );
}
