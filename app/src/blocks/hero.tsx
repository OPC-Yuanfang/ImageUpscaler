import { getTranslations } from 'next-intl/server';

import { UpscalerWorkbench } from '@/components/upscaler/upscaler-workbench';

export async function Hero() {
  const t = await getTranslations('landing');

  return (
    <section className="px-4 pt-8 pb-10 sm:pt-10 sm:pb-14">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-foreground text-3xl leading-[1.1] font-bold tracking-tight sm:text-5xl">
            {t('hero.headline')}
          </h1>
          <p className="text-muted-foreground mx-auto mt-4 max-w-2xl text-base leading-relaxed sm:text-lg">
            {t('hero.subheadline')}
          </p>
        </div>
        <div className="mt-8">
          <UpscalerWorkbench />
        </div>
      </div>
    </section>
  );
}
