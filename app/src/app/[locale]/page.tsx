import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { baseUrl } from '@/config/locale';
import { Cta } from '@/blocks/cta';
import { Faq } from '@/blocks/faq';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { Hero } from '@/blocks/hero';
import { HowItWorks } from '@/blocks/how-it-works';
import { OutputGuide } from '@/blocks/output-guide';
import { PopularUses } from '@/blocks/popular-uses';
import { UseCases } from '@/blocks/use-cases';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing');
  return {
    title: { absolute: t('hero.title') },
    openGraph: {
      title: t('hero.title'),
      description: t('hero.subheadline'),
      type: 'website',
      siteName: 'ImageUpscaler',
      url: baseUrl,
      images: ['/og/index.jpg'],
    },
    twitter: {
      card: 'summary_large_image',
      title: t('hero.title'),
      description: t('hero.subheadline'),
      images: ['/og/index.jpg'],
    },
    description: t('hero.subheadline'),
    alternates: { canonical: '/' },
  };
}

export default async function HomePage() {
  const t = await getTranslations('landing');

  // JSON-LD strictly mirrors the visible FAQ content — no invented ratings.
  const faqItems = Object.values(
    t.raw('faq.items') as Record<string, { q: string; a: string }>
  );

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
        <HowItWorks />
        <OutputGuide />
        <UseCases />
        <PopularUses />
        <Faq items={faqItems} />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
