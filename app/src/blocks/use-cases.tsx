import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/core/i18n/navigation';
import { SHOWCASE_SAMPLES } from '@/lib/upscaler';
import { BeforeAfterSlider } from '@/components/upscaler/before-after-slider';

// "{item.action}" deep-links to the inner page preset for each scenario.
const USE_CASE_HREFS: Record<string, string> = {
  photos: '/upscale-image-to-4k',
  ecommerce: '/upscale-product-photos',
  portraits: '/increase-image-resolution',
  artwork: '/ai-art-upscaler',
};

interface UseCaseItem {
  sampleId: string;
  title: string;
  description: string;
  href: string;
  action: string;
}

export async function UseCases() {
  const t = await getTranslations('landing');

  const items: UseCaseItem[] = (
    ['photos', 'ecommerce', 'portraits', 'artwork'] as const
  ).map((key) => ({
    sampleId: t('use_cases.items.' + key + '.sample'),
    title: t('use_cases.items.' + key + '.title'),
    description: t('use_cases.items.' + key + '.description'),
    href: USE_CASE_HREFS[key],
    action: t('use_cases.items.' + key + '.action'),
  }));

  const sampleFor = (id: string) =>
    SHOWCASE_SAMPLES.find((s) => s.id === id) ?? SHOWCASE_SAMPLES[0];

  return (
    <section id="use-cases" className="scroll-mt-24 pb-14 sm:pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('use_cases.title')}
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('use_cases.description')}
          </p>
        </div>

        <div className="mt-10 grid gap-x-8 gap-y-12 md:grid-cols-2">
          {items.map((item) => {
            const sample = sampleFor(item.sampleId);

            return (
              <div key={item.title} className="min-w-0">
                <div>
                  <BeforeAfterSlider
                    beforeSrc={sample.beforeSrc}
                    afterSrc={sample.afterSrc}
                    alt={`${item.title} — before and after 4× Real-ESRGAN upscale`}
                    beforeLabel="Before"
                    afterLabel="After"
                    lazy
                  />
                  <p className="text-muted-foreground mt-2 text-center font-mono text-xs tabular-nums">
                    {sample.beforeWidth}×{sample.beforeHeight} →{' '}
                    {sample.afterWidth}×{sample.afterHeight} · 4× · Real-ESRGAN
                    v3
                  </p>
                </div>
                <div className="mt-4">
                  <h3 className="text-2xl font-semibold tracking-tight">
                    {item.title}
                  </h3>
                  <p className="text-muted-foreground mt-3 leading-relaxed">
                    {item.description}
                  </p>
                  <Link
                    href={item.href}
                    className="text-primary mt-4 inline-flex items-center gap-1.5 text-sm font-semibold hover:opacity-80"
                  >
                    {item.action}
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
