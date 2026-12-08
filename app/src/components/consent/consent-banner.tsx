'use client';

import { useEffect, useState } from 'react';

import { Link } from '@/core/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

import { useConsent, type ConsentState } from './consent-provider';

// All copy arrives via props (i18n is read by the cookie-consent block).
// Client-only: renders null until the provider resolves, so the SSR HTML
// never contains the banner (no hydration mismatch, no layout flash).
export function ConsentBanner({
  title,
  description,
  policyLabel,
  policyHref,
  showAnalytics,
  showMarketing,
  acceptAllLabel,
  rejectLabel,
  customizeLabel,
  savePreferencesLabel,
  necessaryLabel,
  necessaryHint,
  analyticsLabel,
  analyticsHint,
  marketingLabel,
  marketingHint,
}: {
  title: string;
  description: string;
  policyLabel: string;
  policyHref: string;
  // Category rows render only when a provider is actually configured
  // (decided by the cookie-consent block from admin settings).
  showAnalytics: boolean;
  showMarketing: boolean;
  acceptAllLabel: string;
  rejectLabel: string;
  customizeLabel: string;
  savePreferencesLabel: string;
  necessaryLabel: string;
  necessaryHint: string;
  analyticsLabel: string;
  analyticsHint: string;
  marketingLabel: string;
  marketingHint: string;
}) {
  const { ready, bannerOpen, state, save, closeBanner } = useConsent();
  const [expanded, setExpanded] = useState(false);
  const [analytics, setAnalytics] = useState(state.analytics);
  const [marketing, setMarketing] = useState(state.marketing);

  // Keep the panel switches in sync whenever the banner is (re)opened.
  useEffect(() => {
    if (bannerOpen) {
      setAnalytics(state.analytics);
      setMarketing(state.marketing);
      setExpanded(false);
    }
  }, [bannerOpen, state.analytics, state.marketing]);

  if (!ready || !bannerOpen) return null;

  const next: ConsentState = { analytics, marketing };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={title}
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-4"
    >
      <Card className="bg-card/95 border-border w-full max-w-2xl rounded-xl p-5 shadow-lg backdrop-blur">
        <h2 className="text-foreground text-base font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-1.5 text-sm leading-6">
          {description}{' '}
          <Link href={policyHref} className="text-primary underline underline-offset-4">
            {policyLabel}
          </Link>
        </p>

        {expanded && (
          <div className="border-border mt-4 space-y-3 border-t pt-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">{necessaryLabel}</Label>
                <p className="text-muted-foreground text-xs">{necessaryHint}</p>
              </div>
              <Switch checked disabled aria-label={necessaryLabel} />
            </div>
            {showAnalytics && (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label className="text-sm">{analyticsLabel}</Label>
                  <p className="text-muted-foreground text-xs">{analyticsHint}</p>
                </div>
                <Switch
                  checked={analytics}
                  onCheckedChange={setAnalytics}
                  aria-label={analyticsLabel}
                />
              </div>
            )}
            {showMarketing && (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label className="text-sm">{marketingLabel}</Label>
                  <p className="text-muted-foreground text-xs">{marketingHint}</p>
                </div>
                <Switch
                  checked={marketing}
                  onCheckedChange={setMarketing}
                  aria-label={marketingLabel}
                />
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => save({ analytics: true, marketing: true })}>
            {acceptAllLabel}
          </Button>
          <Button size="sm" variant="outline" onClick={() => save({ analytics: false, marketing: false })}>
            {rejectLabel}
          </Button>
          {expanded ? (
            <Button size="sm" variant="outline" onClick={() => save(next)}>
              {savePreferencesLabel}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setExpanded(true)}>
              {customizeLabel}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
