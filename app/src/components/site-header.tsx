'use client';

import { useState } from 'react';
import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { envConfigs } from '@/config';
import { cn } from '@/lib/utils';
import { LocaleSelector } from '@/components/locale-selector';
import { SiteUserMenu } from '@/components/site-user-menu';
import { ThemeToggle } from '@/components/theme-toggle';
import { buttonVariants } from '@/components/ui/button';

export interface NavLink {
  href: string;
  label: string;
  external?: boolean;
}

/** Labeled group of tool links (mirrors the footer's registry grouping). */
export interface NavToolGroup {
  label: string;
  links: NavLink[];
}

export interface SiteHeaderProps {
  navLinks?: NavLink[];
  /** Tool dropdown shown first in the nav (desktop) and mobile menu. */
  toolGroups?: NavToolGroup[];
  /** Main right-side CTA target. Defaults to the workbench anchor. */
  ctaHref?: string;
  /** Main right-side CTA label. Defaults to "Start Upscaling". */
  ctaLabel?: string;
  /** Show the brand logo mark next to the name. Defaults to true. */
  showLogo?: boolean;
}

function ToolsDropdown({ groups }: { groups: NavToolGroup[] }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        // Enlarged hit area without shifting the visual size (-m offsets p).
        className="text-muted-foreground hover:text-foreground -m-2 flex items-center gap-1 p-2 text-sm transition-colors"
      >
        Tools
        <ChevronDown
          className={cn('size-3.5 transition-transform', open && 'rotate-180')}
        />
      </button>

      {/* Links stay in the DOM (crawlable); visually collapsed until opened. */}
      <div
        className={cn(
          'bg-card border-border absolute top-full left-1/2 z-50 mt-2 w-auto min-w-80 -translate-x-1/2 rounded-xl border p-3 shadow-md',
          open ? 'block' : 'hidden'
        )}
      >
        <div className="grid grid-cols-[auto_auto] gap-x-6">
          {groups.map((group) => (
            <div key={group.label}>
              <div className="text-muted-foreground px-2 pb-1 text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase">
                {group.label}
              </div>
              {group.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="text-muted-foreground hover:bg-accent hover:text-foreground block rounded-md px-2 py-1.5 text-sm whitespace-nowrap transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Hash-only targets (e.g. "#workbench" on the current page) use a plain <a>. */
function HeaderCta({
  ctaHref,
  ctaText,
  onNavigate,
}: {
  ctaHref: string;
  ctaText: string;
  onNavigate?: () => void;
}) {
  const className = cn(buttonVariants(), 'gap-1.5');
  if (ctaHref.startsWith('#')) {
    return (
      <a href={ctaHref} className={className} onClick={onNavigate}>
        {ctaText}
        <ArrowRight className="size-4" />
      </a>
    );
  }
  return (
    <Link href={ctaHref} className={className} onClick={onNavigate}>
      {ctaText}
      <ArrowRight className="size-4" />
    </Link>
  );
}

export function SiteHeader({
  navLinks,
  toolGroups,
  ctaHref = '/#workbench',
  ctaLabel,
  showLogo = true,
}: SiteHeaderProps) {
  const t = useTranslations('common');
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: session } = useSession();
  const user = session?.user;
  const ctaText = ctaLabel ?? t('nav.start_upscaling');

  return (
    <header className="border-border/70 bg-background/85 sticky top-0 z-50 w-full border-b backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2">
          {showLogo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={envConfigs.app_logo} alt="" className="size-7 rounded-lg" />
          )}
          <span className="text-foreground text-lg font-semibold tracking-tight">
            {envConfigs.app_name}
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-6 md:flex">
          {toolGroups && <ToolsDropdown groups={toolGroups} />}
          {navLinks?.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target={link.external ? '_blank' : undefined}
              rel={link.external ? 'noopener noreferrer' : undefined}
              className="text-muted-foreground hover:text-foreground text-sm transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-3 md:flex">
          <LocaleSelector />
          <ThemeToggle />
          {user ? (
            <SiteUserMenu
              name={user.name || 'User'}
              email={user.email}
              image={user.image}
            />
          ) : (
            <HeaderCta ctaHref={ctaHref} ctaText={ctaText} />
          )}
        </div>

        {/* Mobile toggle */}
        <button
          className="p-2 md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="border-border border-t px-4 pt-2 pb-4 md:hidden">
          <nav className="flex flex-col gap-2">
            {toolGroups?.map((group) => (
              <div key={group.label}>
                <div className="text-muted-foreground px-3 pb-1 pt-2 text-[11px] font-semibold tracking-wide uppercase">
                  {group.label}
                </div>
                {group.links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-muted-foreground hover:bg-accent hover:text-foreground block rounded-md px-3 py-2 text-sm transition-colors"
                    onClick={() => setMobileOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            ))}
            {navLinks?.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target={link.external ? '_blank' : undefined}
                rel={link.external ? 'noopener noreferrer' : undefined}
                className="text-muted-foreground hover:bg-accent hover:text-foreground rounded-md px-3 py-2 text-sm transition-colors"
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="border-border mt-3 flex items-center gap-2 border-t pt-3">
            <LocaleSelector />
            <ThemeToggle />
            <div className="flex-1" />
            {user ? (
              <SiteUserMenu
                name={user.name || 'User'}
                email={user.email}
                image={user.image}
              />
            ) : (
              <HeaderCta
                ctaHref={ctaHref}
                ctaText={ctaText}
                onNavigate={() => setMobileOpen(false)}
              />
            )}
          </div>
        </div>
      )}
    </header>
  );
}
