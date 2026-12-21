import type { MetadataRoute } from 'next';

import { baseUrl } from '../config/locale';
import { SCREENSHOT_PAGE_DATE, TOOL_PAGES } from '../config/tool-pages';

// Fixed dates only — a lastmod that changes on every crawl stops being
// trusted. Tool pages carry their registry date; the other pages carry the
// date their content last actually changed.
const POLICY_DATE = '2026-12-08';
const PRICING_DATE = '2026-12-13';
// Home gained the "upscale screenshot" task card when /upscale-screenshot
// shipped, so its entry carries that change's fixed date. Pricing content
// did not change and keeps its own date.
const HOME_DATE = SCREENSHOT_PAGE_DATE;

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: baseUrl,
      lastModified: HOME_DATE,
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
      lastModified: PRICING_DATE,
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
