'use client';

import { useConsent } from './consent-provider';

// Footer entry that reopens the consent banner (GDPR: users must be able
// to change their mind at any time). Styling comes from the parent footer
// site-link styles; this component only wires the click.
export function CookieSettingsLink({ label }: { label: string }) {
  const { ready, openBanner } = useConsent();

  // Hidden until the provider resolved — otherwise a click before init
  // would race the region check.
  if (!ready) return null;

  return (
    <button
      type="button"
      className="hover:text-foreground cursor-pointer underline underline-offset-4"
      onClick={openBanner}
    >
      {label}
    </button>
  );
}
