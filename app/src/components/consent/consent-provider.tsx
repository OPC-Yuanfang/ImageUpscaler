'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type ConsentCategory = 'analytics' | 'marketing';

export type ConsentState = Record<ConsentCategory, boolean>;

export type ConsentChoice = ConsentState & {
  ts: string;
  source: 'banner' | 'gpc';
};

const STORAGE_KEY = 'cookie-consent-v1';
const REGION_CACHE_KEY = 'consent-region-v1';

type ConsentContextValue = {
  /** Initial resolution finished (stored choice / GPC / region all checked). */
  ready: boolean;
  /** The user's stored explicit choice, if any. */
  choice: ConsentChoice | null;
  /** Effective grants — safe to read from GatedScript. */
  state: ConsentState;
  bannerOpen: boolean;
  openBanner: () => void;
  closeBanner: () => void;
  save: (next: ConsentState) => void;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

const DENIED: ConsentState = { analytics: false, marketing: false };
const GRANTED: ConsentState = { analytics: true, marketing: true };

function parseChoice(raw: string | null): ConsentChoice | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ConsentChoice;
    if (
      typeof parsed?.analytics !== 'boolean' ||
      typeof parsed?.marketing !== 'boolean' ||
      typeof parsed?.ts !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function persist(choice: ConsentChoice) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Private mode / storage disabled — keep this session-only.
  }
}

function reportChoice(choice: ConsentChoice, region: string | null) {
  // Accountability log (GDPR Art. 7.1). Fire-and-forget: losing it must
  // never block or break the consent flow.
  try {
    void fetch('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        analytics: choice.analytics,
        marketing: choice.marketing,
        source: choice.source,
        region,
      }),
    });
  } catch {
    // ignore
  }
}

async function resolveRegion(): Promise<{
  region: string | null;
  show_banner: boolean;
}> {
  try {
    const cached = sessionStorage.getItem(REGION_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (typeof parsed?.show_banner === 'boolean') return parsed;
    }
  } catch {
    // fall through to fetch
  }
  try {
    const res = await fetch('/api/consent/region', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    // respData envelope: { code, message, data: { region, show_banner } }
    const body = (await res.json()) as {
      data?: { region?: string | null; show_banner?: boolean };
    };
    const data = body?.data;
    if (typeof data?.show_banner !== 'boolean') {
      throw new Error('unexpected region response shape');
    }
    const resolved = {
      region: data.region ?? null,
      show_banner: data.show_banner,
    };
    try {
      sessionStorage.setItem(REGION_CACHE_KEY, JSON.stringify(resolved));
    } catch {
      // session storage unavailable — refetch next load
    }
    return resolved;
  } catch {
    // Unknown region → conservative default: ask for consent.
    return { region: null, show_banner: true };
  }
}

export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const [state, setState] = useState<ConsentState>(DENIED);
  const [bannerOpen, setBannerOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const stored = parseChoice(
        (() => {
          try {
            return localStorage.getItem(STORAGE_KEY);
          } catch {
            return null;
          }
        })()
      );

      // Global Privacy Control: browser-level opt-out wins — record a
      // denial without showing the banner.
      const gpc =
        typeof navigator !== 'undefined' &&
        (navigator as Navigator & { globalPrivacyControl?: boolean })
          .globalPrivacyControl === true;

      if (stored) {
        if (!cancelled) {
          setChoice(stored);
          setState({
            analytics: stored.analytics,
            marketing: stored.marketing,
          });
        }
      } else if (gpc) {
        const denied: ConsentChoice = {
          ...DENIED,
          ts: new Date().toISOString(),
          source: 'gpc',
        };
        persist(denied);
        if (!cancelled) {
          setChoice(denied);
          setState(DENIED);
        }
      } else {
        const { region, show_banner } = await resolveRegion();
        if (cancelled) return;
        if (show_banner) {
          setBannerOpen(true);
          setState(DENIED);
        } else {
          // Region without a consent regime — non-essential scripts load
          // without asking; nothing is persisted, so a later visit from a
          // consent region still prompts.
          setState(GRANTED);
        }
      }

      if (!cancelled) setReady(true);
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(
    (next: ConsentState) => {
      const nextChoice: ConsentChoice = {
        ...next,
        ts: new Date().toISOString(),
        source: 'banner',
      };
      const changed =
        !choice || choice.analytics !== next.analytics || choice.marketing !== next.marketing;

      persist(nextChoice);
      setChoice(nextChoice);
      setBannerOpen(false);

      let region: string | null = null;
      try {
        const cached = sessionStorage.getItem(REGION_CACHE_KEY);
        region = cached ? (JSON.parse(cached).region ?? null) : null;
      } catch {
        // ignore
      }
      reportChoice(nextChoice, region);

      // Reload when grants changed so gated scripts load (or never load)
      // from a clean page state — GA can't be un-loaded once injected.
      if (changed) {
        window.location.reload();
      } else {
        setState(next);
      }
    },
    [choice]
  );

  const openBanner = useCallback(() => setBannerOpen(true), []);
  const closeBanner = useCallback(() => setBannerOpen(false), []);

  const value = useMemo(
    () => ({ ready, choice, state, bannerOpen, openBanner, closeBanner, save }),
    [ready, choice, state, bannerOpen, openBanner, closeBanner, save]
  );

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    throw new Error('useConsent must be used within <ConsentProvider>');
  }
  return ctx;
}
