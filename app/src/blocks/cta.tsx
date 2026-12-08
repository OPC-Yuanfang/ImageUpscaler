import { ArrowUp } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export async function Cta() {
  const t = await getTranslations('landing');

  return (
    <section className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="bg-card border-border/60 mx-auto max-w-3xl rounded-2xl border p-8 text-center shadow-sm sm:p-12">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {t('cta.title')}
          </h2>
          <p className="text-muted-foreground mx-auto mt-3 max-w-xl text-base leading-relaxed">
            {t('cta.description')}
          </p>
          <a
            href="#workbench"
            className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <ArrowUp className="size-4" />
            {t('cta.button')}
          </a>
        </div>
      </div>
    </section>
  );
}
