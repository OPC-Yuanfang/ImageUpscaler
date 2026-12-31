import {
  ArrowUpRight,
  FileImage,
  Frame,
  Image as ImageIcon,
  Layers,
  MonitorSmartphone,
  ScanLine,
  Type,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/core/i18n/navigation';

// Each popular use maps to the inner tool page preset for that job.
const POPULAR_HREFS: Record<string, string> = {
  batch: '/batch-image-upscaler',
  png: '/upscale-png',
  ai: '/ai-art-upscaler',
  social: '/hd-photo-converter',
  archives: '/jpeg-artifact-remover',
  anime: '/anime-image-upscaler',
  screenshot: '/upscale-screenshot',
};

export async function PopularUses() {
  const t = await getTranslations('landing');

  const items = (
    [
      ['batch', Layers],
      ['png', ScanLine],
      ['ai', Frame],
      ['social', MonitorSmartphone],
      ['archives', FileImage],
      ['anime', ImageIcon],
      ['screenshot', Type],
    ] as const
  ).map(([key, Icon]) => ({
    title: t('popular.items.' + key + '.title'),
    description: t('popular.items.' + key + '.description'),
    href: POPULAR_HREFS[key],
    Icon,
  }));

  return (
    <section className="bg-muted/35 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('popular.title')}
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('popular.description')}
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Link
              key={item.title}
              href={item.href}
              className="group bg-card border-border/60 hover:border-primary/60 rounded-xl border p-5 transition-colors"
            >
              <div className="flex items-start justify-between">
                <item.Icon className="text-primary size-6" />
                <ArrowUpRight className="text-muted-foreground group-hover:text-primary size-4 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <h3 className="mt-3 font-semibold">{item.title}</h3>
              <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                {item.description}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
