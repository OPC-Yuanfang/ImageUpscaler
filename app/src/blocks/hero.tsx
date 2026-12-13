import { getTranslations } from 'next-intl/server';

import { UpscalerWorkbench } from '@/components/upscaler/upscaler-workbench';

export async function Hero() {
  const t = await getTranslations('landing');

  return (
    <section className="px-4 pt-6 pb-10 sm:px-6 sm:pt-9 sm:pb-14">
      <div className="mx-auto max-w-[1104px]">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-foreground text-3xl leading-[1.1] font-bold tracking-tight sm:text-5xl">
            {t('hero.headline')}
          </h1>
          <p className="text-muted-foreground mx-auto mt-3 max-w-[680px] text-[15px] leading-relaxed text-balance sm:text-lg">
            {t('hero.subheadline')}
          </p>
        </div>
        <div className="mt-5 sm:mt-7">
          <UpscalerWorkbench />
        </div>
      </div>
    </section>
  );
}
