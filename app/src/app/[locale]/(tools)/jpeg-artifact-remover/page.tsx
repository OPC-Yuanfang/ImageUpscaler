import type { Metadata } from 'next';
import Link from 'next/link';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('jpeg-artifact-remover');
}

export default function Page() {
  return (
    <>
      <ToolPage slug="jpeg-artifact-remover" />
      <section aria-labelledby="fourk-jpg-links-heading" className="border-border border-t">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 id="fourk-jpg-links-heading" className="text-foreground text-2xl font-semibold">
            From cleanup to 4K
          </h2>
          <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
            Once the blocky compression noise is rebuilt away, the{' '}
            <Link
              href="/4k-image-upscaler"
              className="text-foreground font-medium underline underline-offset-4"
            >
              4K image upscaler
            </Link>{' '}
            takes the same image to a 3840px long edge — cleaned edges stay clean at 4K.
          </p>
        </div>
      </section>
    </>
  );
}
