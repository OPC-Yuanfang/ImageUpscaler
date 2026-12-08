import { Check } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

/**
 * Honest "Free & Open Access" transparency page — replaces the template's
 * demo Starter/Pro/Enterprise paid tiers. No prices, no checkout, no VIP.
 */
export async function Pricing() {
  const t = await getTranslations('landing');

  const includedItems = (
    [
      'single',
      'batch',
      'engines',
      'formats',
      'privacy',
      'limits',
    ] as const
  ).map((key) => t('pricing.included_items.' + key));

  return (
    <section className="px-4 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('pricing.title')}
          </h1>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('pricing.description')}
          </p>
        </div>

        <div className="bg-card border-border/60 mt-10 rounded-2xl border p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-semibold">{t('pricing.included_title')}</h2>
          <ul className="mt-5 space-y-3.5">
            {includedItems.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Check className="text-primary mt-0.5 size-5 shrink-0" />
                <span className="text-muted-foreground text-sm leading-relaxed">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-muted/35 mt-6 rounded-2xl border p-6 sm:p-8">
          <h2 className="text-xl font-semibold">{t('pricing.ads_title')}</h2>
          <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
            {t('pricing.ads_description')}
          </p>
        </div>

        <div className="mt-8 text-center">
          <a
            href="/#workbench"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {t('pricing.back_to_tool')}
          </a>
        </div>
      </div>
    </section>
  );
}
