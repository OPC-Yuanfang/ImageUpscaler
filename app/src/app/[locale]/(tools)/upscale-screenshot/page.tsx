import type { Metadata } from 'next';
import Link from 'next/link';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('upscale-screenshot');
}

export default function Page() {
  return (
    <>
      <ToolPage slug="upscale-screenshot" />
      <section aria-labelledby="screenshot-links-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="screenshot-links-heading" className="text-foreground text-2xl font-semibold">
            Transparent captures and manual settings
          </h2>
          <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
            Working with transparent UI captures? The{' '}
            <Link
              href="/upscale-png"
              className="text-foreground font-medium underline underline-offset-4"
            >
              PNG upscaler
            </Link>{' '}
            keeps the alpha channel intact while enlarging. Or{' '}
            <Link
              href="/"
              className="text-foreground font-medium underline underline-offset-4"
            >
              open the main upscaler
            </Link>{' '}
            to set the engine, scale and export format yourself from the start.
          </p>
        </div>
      </section>
    </>
  );
}
