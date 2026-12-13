import { getTranslations } from 'next-intl/server';

export async function HowItWorks() {
  const t = await getTranslations('landing');

  const steps = (['one', 'two', 'three', 'four'] as const).map((key, i) => ({
    number: String(i + 1).padStart(2, '0'),
    title: t('how_it_works.steps.' + key + '.title'),
    description: t('how_it_works.steps.' + key + '.description'),
  }));

  return (
    <section
      id="how-it-works"
      className="bg-muted/35 scroll-mt-16 border-y py-12 sm:py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('how_it_works.title')}
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('how_it_works.description')}
          </p>
        </div>

        <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <div
              key={step.number}
              className="border-primary/30 border-l-2 pl-4"
            >
              <div className="text-primary font-mono text-xs font-bold">
                {step.number}
              </div>
              <h3 className="mt-2 font-semibold">{step.title}</h3>
              <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
