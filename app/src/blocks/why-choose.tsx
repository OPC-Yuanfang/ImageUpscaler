import {
  BadgeCheck,
  FolderArchive,
  ImageDown,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export async function WhyChoose() {
  const t = await getTranslations('landing');

  const items = (
    [
      ['ai', Sparkles],
      ['privacy', Lock],
      ['batch', FolderArchive],
      ['free', BadgeCheck],
      ['formats', ImageDown],
      ['safe', ShieldCheck],
    ] as const
  ).map(([key, Icon]) => ({
    title: t('why.items.' + key + '.title'),
    description: t('why.items.' + key + '.description'),
    Icon,
  }));

  return (
    <section className="bg-muted/35 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t('why.title')}
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            {t('why.description')}
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.title}
              className="bg-card border-border/60 rounded-xl border p-5"
            >
              <item.Icon className="text-primary size-6" />
              <h3 className="mt-3 font-semibold">{item.title}</h3>
              <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
