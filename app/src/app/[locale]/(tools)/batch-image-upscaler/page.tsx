import type { Metadata } from 'next';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('batch-image-upscaler');
}

export default function Page() {
  return <ToolPage slug="batch-image-upscaler" />;
}
