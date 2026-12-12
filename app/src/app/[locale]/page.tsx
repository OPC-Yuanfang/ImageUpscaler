import type { Metadata } from 'next';
import Link from 'next/link';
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
        <section
          aria-label="Related tools"
          className="border-border bg-muted/30 border-y py-8"
        >
          <p className="text-muted-foreground mx-auto max-w-3xl px-4 text-center text-sm">
            Upscaling many files at once? The free{' '}
            <Link
              href="/batch-image-upscaler"
              className="text-foreground font-medium underline underline-offset-4 hover:no-underline"
            >
              batch image upscaler
            </Link>{' '}
            handles up to 10 images per run with the same local Real-ESRGAN engine — no sign-up.
          </p>
        </section>
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
