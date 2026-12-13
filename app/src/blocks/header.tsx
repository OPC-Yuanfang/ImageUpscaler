import { getTranslations } from 'next-intl/server';

import { TOOL_PAGES } from '@/config/tool-pages';
import { SiteHeader, type NavLink } from '@/components/site-header';

/**
 * variant="home" → Tools dropdown + Use Cases + FAQ, CTA scrolls to the
 * homepage workbench. variant="tool" (inner pages) → Tools dropdown only,
 * CTA scrolls to this page's own workbench preset.
 */
export async function Header({
  variant = 'home',
}: {
  variant?: 'home' | 'tool';
}) {
  const t = await getTranslations('landing');

  const toolLinks = (group: 'size' | 'type'): NavLink[] =>
    TOOL_PAGES.filter((page) => page.group === group).map((page) => ({
      href: `/${page.slug}`,
      label: page.shortName,
    }));

  const toolGroups = [
    { label: t('footer.by_size'), links: toolLinks('size') },
    { label: t('footer.by_type'), links: toolLinks('type') },
  ];

  const navLinks =
    variant === 'home'
      ? [
          { href: '/#how-it-works', label: t('nav.how_it_works') },
          { href: '/#use-cases', label: t('nav.use_cases') },
          { href: '/#faq', label: t('nav.faq') },
        ]
      : [];

  return (
    <SiteHeader
      navLinks={navLinks}
      toolGroups={toolGroups}
      ctaHref={variant === 'tool' ? '#workbench' : '/#workbench'}
      ctaLabel={t('nav.cta')}
    />
  );
}
