import { getTranslations } from 'next-intl/server';

import { TOOL_PAGES } from '@/config/tool-pages';
import {
  SiteFooter,
  type FooterColumn,
} from '@/components/site-footer';
import { CookieSettingsLink } from '@/components/consent/cookie-settings-link';

export async function Footer() {
  const t = await getTranslations('landing');

  // Tool links are grouped by the registry's `group` field, so the nav chrome
  // and the header dropdown stay in sync from a single source.
  const sizeLinks = TOOL_PAGES.filter((page) => page.group === 'size').map(
    (page) => ({ label: page.shortName, href: `/${page.slug}` })
  );
  const typeLinks = TOOL_PAGES.filter((page) => page.group === 'type').map(
    (page) => ({ label: page.shortName, href: `/${page.slug}` })
  );

  const columns: FooterColumn[] = [
    {
      title: t('footer.by_size'),
      links: [{ label: t('nav.upscaler'), href: '/#workbench' }, ...sizeLinks],
    },
    {
      title: t('footer.by_type'),
      links: typeLinks,
    },
    {
      title: t('footer.learn'),
      links: [
        { label: t('nav.use_cases'), href: '/#use-cases' },
        { label: t('nav.how_it_works'), href: '/#how-it-works' },
        { label: t('nav.faq'), href: '/#faq' },
        { label: t('footer.free_access'), href: '/pricing' },
      ],
    },
    {
      title: t('footer.legal'),
      links: [
        { label: t('footer.privacy'), href: '/privacy-policy' },
        { label: t('footer.terms'), href: '/terms-of-service' },
        { label: t('footer.cookie_policy'), href: '/cookie-policy' },
        { node: <CookieSettingsLink label={t('footer.cookie_settings')} /> },
      ],
    },
  ];

  return (
    <SiteFooter tagline={t('footer.tagline')} columns={columns} socials={[]} />
  );
}
