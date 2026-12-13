import { baseUrl } from '@/config/locale';
import {
  faq,
  footer,
  hero,
  how_it_works,
  output_guide,
  pricing,
} from '@/config/locale/messages/en/landing.json';
import tools from '@/config/locale/messages/en/tools.json';
import { TOOL_PAGES } from '@/config/tool-pages';
import type {
  ToolFaqItem,
  ToolSection,
} from '@/components/tool-page/tool-page-view';

function link(label: string, path: string) {
  return `[${label}](${new URL(path, baseUrl).href})`;
}

export function toolDirectory() {
  return (
    [
      `# ${hero.headline}`,
      `> ${hero.subheadline}`,
      '## Image tools',
      [
        `- ${link(hero.title, '/')}`,
        ...TOOL_PAGES.map(
          ({ shortName, slug, seoDescription }) =>
            `- ${link(shortName, '/' + slug)}: ${seoDescription}`
        ),
      ].join('\n'),
      '## Reference',
      [
        `- ${link(pricing.title, '/pricing')}: ${pricing.description}`,
        `- ${link(footer.privacy, '/privacy-policy')}`,
        `- ${link(footer.terms, '/terms-of-service')}`,
        `- ${link(footer.cookie_policy, '/cookie-policy')}`,
        `- ${link('Full guides and answers', '/llms-full.txt')}`,
      ].join('\n'),
    ].join('\n\n') + '\n'
  );
}

function questions(items: ToolFaqItem[]) {
  return items.map(({ q, a }) => `#### ${q}\n\n${a}`);
}

function sectionText({ heading, body, table, after }: ToolSection) {
  const paragraphs = [`### ${heading}`, ...body];
  if (table) {
    const rows = [table.headers, table.headers.map(() => '---'), ...table.rows];
    paragraphs.push(rows.map((row) => `| ${row.join(' | ')} |`).join('\n'));
  }
  if (after) paragraphs.push(...(Array.isArray(after) ? after : [after]));
  return paragraphs;
}

export function toolGuides() {
  const paragraphs = [
    `# ${link(hero.headline, '/')}`,
    hero.subheadline,
    `## ${how_it_works.title}`,
    how_it_works.description,
    Object.values(how_it_works.steps)
      .map(
        ({ title, description }, i) => `${i + 1}. **${title}** — ${description}`
      )
      .join('\n'),
    `## ${output_guide.title}`,
    output_guide.description,
    output_guide.note,
    `## ${link(pricing.title, '/pricing')}`,
    pricing.description,
    Object.values(pricing.included_items)
      .map((item) => `- ${item}`)
      .join('\n'),
    `### ${pricing.ads_title}`,
    pricing.ads_description,
    `## ${faq.title}`,
    ...questions(Object.values(faq.items)),
  ];

  for (const { slug } of TOOL_PAGES) {
    const page = tools[slug as keyof typeof tools];
    if (!page || typeof page === 'string') {
      throw new Error(`Missing tool page content for ${slug}`);
    }
    paragraphs.push(
      `## ${link(page.h1, '/' + slug)}`,
      page.intro,
      ...page.sections.flatMap(sectionText),
      `### ${page.stepsTitle}`,
      page.steps.map((step, i) => `${i + 1}. ${step}`).join('\n'),
      `### ${page.faqTitle}`,
      ...questions(page.faq)
    );
  }

  // Readers may consume the Markdown outside the site.
  return (
    paragraphs
      .join('\n\n')
      .replace(
        /\]\((\/[^)]+)\)/g,
        (_, path) => `](${new URL(path, baseUrl).href})`
      ) + '\n'
  );
}
