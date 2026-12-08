import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Cta } from '@/blocks/cta';
import { Faq } from '@/blocks/faq';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Hero } from '@/blocks/hero';
import { HowItWorks } from '@/blocks/how-it-works';
import { PopularUses } from '@/blocks/popular-uses';
import { UseCases } from '@/blocks/use-cases';
import { WhyChoose } from '@/blocks/why-choose';
import { baseUrl } from '@/config/locale';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing');
  return {
    title: t('hero.headline'),
    description: t('hero.subheadline'),
    alternates: { canonical: '/' },
  };
}

export default async function HomePage() {
  const t = await getTranslations('landing');

  // JSON-LD strictly mirrors the visible FAQ content — no invented ratings.
  const faqItems = (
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

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  const appJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'ImageUpscaler',
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any modern browser',
    description: t('hero.subheadline'),
    url: baseUrl,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
      />
      <Header />
      <main>
        <Hero />
        <UseCases />
        <PopularUses />
        <HowItWorks />
        <WhyChoose />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
