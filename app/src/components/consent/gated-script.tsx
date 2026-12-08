'use client';

import { useEffect } from 'react';

import { useConsent, type ConsentCategory } from './consent-provider';

// Client-side counterpart of analytics/plausible.tsx & ads/adsense.tsx:
// injects the script tag only after its consent category was granted.
// DOM injection (not JSX <script>) because the grant decision lives in
// client state — the SSR HTML must not contain the tag pre-consent.
export function GatedScript({
  id,
  category,
  src,
  inline,
}: {
  id: string;
  category: ConsentCategory;
  src?: string;
  inline?: string;
}) {
  const { ready, state } = useConsent();
  const granted = ready && state[category];

  useEffect(() => {
    if (!granted) return;
    if (document.getElementById(id)) return;

    if (src) {
      const el = document.createElement('script');
      el.id = id;
      el.src = src;
      el.async = true;
      document.head.appendChild(el);
    } else if (inline) {
      const el = document.createElement('script');
      el.id = id;
      el.textContent = inline;
      document.head.appendChild(el);
    }
  }, [granted, id, src, inline]);

  return null;
}
