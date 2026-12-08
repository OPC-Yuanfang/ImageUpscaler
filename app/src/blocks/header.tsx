import { getTranslations } from 'next-intl/server';

import { SiteHeader } from '@/components/site-header';

export async function Header() {
  const t = await getTranslations('landing');

  const navLinks = [
    { href: '/#workbench', label: t('nav.upscaler') },
    { href: '/#use-cases', label: t('nav.use_cases') },
    { href: '/#how-it-works', label: t('nav.how_it_works') },
    { href: '/#faq', label: t('nav.faq') },
  ];

  return (
    <SiteHeader navLinks={navLinks} ctaHref="/#workbench" ctaLabel={t('nav.cta')} />
  );
}
