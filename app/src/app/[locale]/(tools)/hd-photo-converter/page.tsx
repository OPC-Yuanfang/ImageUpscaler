import type { Metadata } from 'next';

import { ToolPage } from '@/blocks/tool-page';
import { getToolPageMetadata } from '@/config/tool-pages';

export async function generateMetadata(): Promise<Metadata> {
  return getToolPageMetadata('hd-photo-converter');
}

export default function Page() {
  return <ToolPage slug="hd-photo-converter" />;
}
