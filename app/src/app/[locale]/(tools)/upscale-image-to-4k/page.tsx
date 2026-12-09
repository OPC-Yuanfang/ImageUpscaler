import type { Metadata } from 'next';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('upscale-image-to-4k');
}

export default function Page() {
  return <ToolPage slug="upscale-image-to-4k" />;
}
