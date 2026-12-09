import type { Metadata } from 'next';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('upscale-product-photos');
}

export default function Page() {
  return <ToolPage slug="upscale-product-photos" />;
}
