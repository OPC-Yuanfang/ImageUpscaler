import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { Link } from '@/core/i18n/navigation';
import { computeTargetDimensions } from '@/lib/upscaler/dimensions';

export async function OutputGuide() {
  const t = await getTranslations('landing');
  const labels = t.raw('output_guide.labels') as string[];
  const uses = t.raw('output_guide.uses') as string[];

  return (
    <section className="mx-auto grid max-w-6xl items-center gap-6 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[.8fr_1.2fr] lg:gap-14">
      <div>
        <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          {t('output_guide.title')}
        </h2>
        <p className="text-muted-foreground mt-4 leading-relaxed">
          {t('output_guide.description')}
        </p>
        <Link
          href="/increase-image-resolution"
          className="text-primary mt-5 inline-flex items-center gap-2 text-sm font-semibold hover:underline"
        >
          {t('output_guide.more')} <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="min-w-0">
        <div className="bg-card overflow-hidden rounded-2xl border">
          <table className="w-full text-left text-sm">
            <caption className="border-b px-4 py-3 text-left font-semibold">
              {t('output_guide.heading')}
            </caption>
            <thead className="text-muted-foreground bg-muted/70 text-xs">
              <tr>
                {labels.map((label) => (
                  <th key={label} scope="col" className="px-3 py-2 sm:px-5">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(['2x', '4x', 'hd', '4k'] as const).map((size, index) => {
                const { width, height } = computeTargetDimensions(
                  800,
                  600,
                  size
                );
                return (
                  <tr key={size} className="border-t">
                    <th scope="row" className="text-primary px-3 py-3 sm:px-5">
                      {t('workbench.scale_' + size)}
                    </th>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums sm:px-5">
                      {width} × {height}
                    </td>
                    <td className="text-muted-foreground px-3 py-3 sm:px-5">
                      {uses[index]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
          {t('output_guide.note')}
        </p>
      </div>
    </section>
  );
}
