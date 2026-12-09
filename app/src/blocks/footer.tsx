import { getTranslations } from 'next-intl/server';

import { TOOL_PAGES } from '@/config/tool-pages';
import {
  SiteFooter,
  type FooterColumn,
} from '@/components/site-footer';
import { CookieSettingsLink } from '@/components/consent/cookie-settings-link';

export async function Footer() {
  const t = await getTranslations('landing');

  const columns: FooterColumn[] = [
    {
      title: t('footer.tool'),
      links: [
        { label: t('nav.upscaler'), href: '/#workbench' },
        { label: t('nav.use_cases'), href: '/#use-cases' },
        { label: t('nav.how_it_works'), href: '/#how-it-works' },
        { label: t('nav.faq'), href: '/#faq' },
      ],
    },
    {
      title: t('footer.tools'),
      links: TOOL_PAGES.map((page) => ({
        label: page.shortName,
        href: `/${page.slug}`,
      })),
    },
    {
      title: t('footer.access'),
      links: [{ label: t('footer.free_access'), href: '/pricing' }],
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
