import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getToolPage, TOOL_PAGES } from '@/config/tool-pages';
import { baseUrl } from '@/config/locale';
import { UpscalerWorkbench } from '@/components/upscaler/upscaler-workbench';
import {
  ToolPageView,
  type ToolFaqItem,
  type ToolSection,
} from '@/components/tool-page/tool-page-view';

export async function ToolPage({ slug }: { slug: string }) {
  const page = getToolPage(slug);
  if (!page) notFound();

  const t = await getTranslations('tools');

  const sections = t.raw(`${slug}.sections`) as ToolSection[];
  const steps = t.raw(`${slug}.steps`) as string[];
  const faq = t.raw(`${slug}.faq`) as ToolFaqItem[];

  const relatedTools = page.relatedSlugs
    .map((relatedSlug) => {
      const related = TOOL_PAGES.find((p) => p.slug === relatedSlug);
      if (!related) return null;
      return {
        href: `/${related.slug}`,
        name: related.shortName,
        description: t.raw(`${related.slug}.intro`) as string,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // JSON-LD strictly mirrors the visible content — breadcrumb + this page's FAQ.
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: t.raw('breadcrumbHome') as string,
        item: baseUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: page.shortName,
        item: `${baseUrl}/${page.slug}`,
      },
    ],
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <ToolPageView
        shortName={page.shortName}
        homeLabel={t.raw('breadcrumbHome') as string}
        h1={t.raw(`${slug}.h1`) as string}
        intro={t.raw(`${slug}.intro`) as string}
        workbench={<UpscalerWorkbench initialPreset={page.preset} />}
        sections={sections}
        stepsTitle={t.raw(`${slug}.stepsTitle`) as string}
        steps={steps}
        faqTitle={t.raw(`${slug}.faqTitle`) as string}
        faq={faq}
        relatedTitle={t.raw(`${slug}.relatedTitle`) as string}
        relatedNote={t.raw(`${slug}.relatedNote`) as string}
        relatedTools={relatedTools}
        ctaLabel={t.raw('ctaLabel') as string}
      />
    </>
  );
}
