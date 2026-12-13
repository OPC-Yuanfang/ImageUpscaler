import type { MetadataRoute } from 'next';

import { baseUrl } from '../config/locale';
import { TOOL_PAGES } from '../config/tool-pages';

// Fixed dates only — a lastmod that changes on every crawl stops being
// trusted. Tool pages carry their registry date; the other pages carry the
// date their content last actually changed.
const POLICY_DATE = '2026-12-08';
const HOME_AND_PRICING_DATE = '2026-12-13';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: baseUrl,
      lastModified: HOME_AND_PRICING_DATE,
      changeFrequency: 'weekly',
      priority: 1,
    },
    ...TOOL_PAGES.map((page) => ({
      url: `${baseUrl}/${page.slug}`,
      lastModified: page.lastModified,
      changeFrequency: page.changefreq,
      priority: page.priority,
    })),
    {
      url: `${baseUrl}/pricing`,
      lastModified: HOME_AND_PRICING_DATE,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/privacy-policy`,
      lastModified: POLICY_DATE,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms-of-service`,
      lastModified: POLICY_DATE,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/cookie-policy`,
      lastModified: POLICY_DATE,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}
