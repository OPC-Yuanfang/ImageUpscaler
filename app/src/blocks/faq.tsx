import { ChevronDown } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export async function Faq() {
  const t = await getTranslations('landing');

  const items = (
    [
      'free',
      'privacy',
      'difference',
      'max_size',
      'scale_choice',
      'batch',
      'formats',
      'export',
      'mobile',
      'watermark',
    ] as const
  ).map((key) => ({
    q: t('faq.items.' + key + '.q'),
    a: t('faq.items.' + key + '.a'),
  }));

  return (
    <section id="faq" className="scroll-mt-24 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('faq.title')}
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('faq.description')}
          </p>
        </div>

        <div className="mt-10 space-y-3">
          {items.map((item) => (
            <details
              key={item.q}
              className="bg-card border-border/60 group rounded-xl border"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-4 px-5 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="text-muted-foreground border-border/60 border-t px-5 py-4 text-sm leading-relaxed">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
