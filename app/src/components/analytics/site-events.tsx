'use client';

/**
 * site_events — the site's one measurement helper.
 *
 * Mounted once from the shared root layout (app/src/app/layout.tsx), so
 * every route — the home page included — loads it exactly once. It renders
 * nothing; it only reports what actually happens:
 *
 *   page_view     on every page view (with entrance / referrer /
 *                 utm_source when the view opens a visit),
 *   task_start    when the tool root enters data-state=working,
 *   task_complete when it reaches success / done / result,
 *   task_error    when it enters error — reason is data-task-reason or
 *                 data-error, a short code, never the error text,
 *   export        on a press of a[download] or [data-shipsite-export],
 *   and anything else tool code reports via track(name, props).
 *
 * Sends are gated on consent: nothing leaves the page until the consent
 * provider has resolved and the visitor granted the analytics category — and
 * a browser-level DNT or Global Privacy Control signal suppresses tracking
 * entirely. Probe and automation sessions (navigator.webdriver) are the
 * platform's own checks: they always report, every event they emit carries
 * props.probe=1, and Shipsite never counts them.
 *
 * Every event goes out three ways: window.__shipsiteEvents (always), the
 * analytics platforms the page loaded (gtag / plausible / clarity, when
 * present), and one keepalive POST to /api/_site/events with
 * {name, path, props, sid}.
 *
 * Entrances carry only whitelisted UTM labels — utm_source, utm_medium,
 * utm_campaign and the Shipsite placement code utm_content, each a short
 * validated value. No other query parameter, raw URL or query string is ever
 * serialized into props.
 *
 * Privacy: events are anonymous counts by default — no sid is attached and
 * nothing is kept in the browser. Only after the visitor grants the
 * analytics consent category does the helper keep a visit id (sid): 16
 * random hex characters in sessionStorage, renewed in a new tab or after 30
 * minutes without an event — never a cookie, never localStorage.
 */

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import { useConsent } from '@/components/consent/consent-provider';

type EventProps = Record<string, string | number | boolean>;

type ShipsiteEventLog = Array<{ name: string; path: string; at: string }>;

type ShipsiteWindow = Window & {
  __shipsiteEvents?: ShipsiteEventLog;
  shipsiteTrack?: typeof track;
  gtag?: (...args: unknown[]) => void;
  plausible?: (name: string, options?: { props?: EventProps }) => void;
  clarity?: (...args: unknown[]) => void;
};

const SID_KEY = 'shipsite.sid';
const SID_TTL_MS = 30 * 60 * 1000;
const FIRST_VISIT_KEY = 'shipsite.first-visit';
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const REASON_RE = /^[a-z0-9_]{1,40}$/;
// The only query parameters an entrance may report, and the shape they must
// have: short plain labels; utm_content is the Shipsite placement code.
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
const UTM_VALUE_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;

// data-state on the tool root → the plan's key event.
const STATE_EVENTS: Record<string, string> = {
  working: 'task_start',
  success: 'task_complete',
  done: 'task_complete',
  result: 'task_complete',
  error: 'task_error',
};

// Set from the consent state by <SiteEvents />; read by track().
let sessionMode = false;
// Consent gate: the provider's resolution and the analytics grant.
let consentReady = false;
let consentGranted = false;
// Whether this page is a probe / automation session (null = not checked yet).
let probeSession: boolean | null = null;
// Sends held while the consent state was still resolving.
const pendingSends: Array<{
  name: string;
  path: string;
  props: EventProps;
}> = [];
// Set once the listeners are attached — the helper loads site_events once.
let installed = false;
// In-memory attempt id — one per page load, session events only.
let attemptId = '';
// Task funnel bookkeeping, so retries and renamed states count once.
let taskStarted = false;
let taskComplete = false;
// Baseline data-state values: a restored or rendered state is never counted.
const initialStates = new WeakMap<Element, string>();
// Fallback visit id for tabs where sessionStorage is unavailable.
let memorySid = '';

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A probe / automation session — the platform's own marked checks. */
function isProbeSession(): boolean {
  if (probeSession === null) {
    try {
      probeSession =
        (navigator as Navigator & { webdriver?: boolean }).webdriver === true;
    } catch {
      probeSession = false;
    }
  }
  return probeSession;
}

/** Browser-level opt-outs: Do Not Track and Global Privacy Control. */
function privacyOptedOut(): boolean {
  try {
    const nav = navigator as Navigator & {
      doNotTrack?: string | number | null;
      globalPrivacyControl?: boolean | string;
    };
    if (
      nav.globalPrivacyControl === true ||
      nav.globalPrivacyControl === 'true'
    ) {
      return true;
    }
    const dnt =
      nav.doNotTrack ?? (window as { doNotTrack?: string | null }).doNotTrack;
    if (dnt === '1' || dnt === 1) return true;
  } catch {
    // unreadable navigator — keep tracking allowed
  }
  return false;
}

/** The visit id — only when consent made this a session visit. */
function currentSid(): string {
  if (!sessionMode) return '';
  if (memorySid) return memorySid;
  try {
    const raw = sessionStorage.getItem(SID_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { sid?: unknown; at?: unknown };
      if (
        typeof parsed.sid === 'string' &&
        /^[0-9a-f]{16}$/.test(parsed.sid) &&
        typeof parsed.at === 'number' &&
        Date.now() - parsed.at < SID_TTL_MS
      ) {
        // Touch the tab's last-event time so an idle tab starts a new visit.
        sessionStorage.setItem(SID_KEY, JSON.stringify({ sid: parsed.sid, at: Date.now() }));
        return parsed.sid;
      }
    }
  } catch {
    // unreadable storage — fall through to a fresh id
  }
  const sid = randomHex(8);
  try {
    sessionStorage.setItem(SID_KEY, JSON.stringify({ sid, at: Date.now() }));
  } catch {
    // Private mode: keep the visit in memory for this page load only.
    memorySid = sid;
  }
  return sid;
}

function returningVisit(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const first = localStorage.getItem(FIRST_VISIT_KEY);
    if (first) return first < today;
    localStorage.setItem(FIRST_VISIT_KEY, today);
  } catch {
    // storage unavailable — report a first visit
  }
  return false;
}

function pageViewProps(): EventProps {
  const props: EventProps = {};
  let referrerHost = '';
  try {
    if (document.referrer) {
      const host = new URL(document.referrer).hostname;
      if (host && host !== window.location.hostname) referrerHost = host;
    }
  } catch {
    // unparseable referrer — treat as a direct entrance
  }
  let navType = '';
  try {
    const nav = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    navType = nav?.type ?? '';
  } catch {
    // no navigation entry — treat as a plain load
  }
  const opensVisit = (!document.referrer || referrerHost !== '') && navType !== 'reload';
  if (!opensVisit) return props;
  props.entrance = true;
  if (referrerHost) props.referrer = referrerHost;
  try {
    const params = new URLSearchParams(window.location.search);
    for (const key of UTM_KEYS) {
      const value = (params.get(key) ?? '').trim();
      // Short validated labels only — every other parameter is dropped,
      // and the raw address or query string is never serialized.
      if (value && UTM_VALUE_RE.test(value)) props[key] = value;
    }
  } catch {
    // no query — nothing to add
  }
  // Returning-visit dates are kept only for consented session visits.
  if (sessionMode) props.returning = returningVisit();
  return props;
}

function pushToPlatforms(w: ShipsiteWindow, name: string, props: EventProps): void {
  try {
    w.gtag?.('event', name, props);
  } catch {
    // ignore
  }
  try {
    w.plausible?.(name, { props });
  } catch {
    // ignore
  }
  try {
    if (w.clarity) {
      w.clarity('event', name);
      w.clarity('set', 'funnel_step', name);
    }
  } catch {
    // ignore
  }
}

function post(name: string, path: string, props: EventProps, sid: string): void {
  const body = JSON.stringify({ name, path, props, sid });
  try {
    if (
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon('/api/_site/events', new Blob([body], { type: 'application/json' }))
    ) {
      return;
    }
  } catch {
    // fall through to keepalive fetch
  }
  try {
    void fetch('/api/_site/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // measurement must never break or block the page
    });
  } catch {
    // ignore
  }
}

/** Channels 2 and 3: the loaded analytics platforms and the site's Worker. */
function sendEvent(
  name: string,
  path: string,
  props: EventProps,
  sid: string
): void {
  const w = window as ShipsiteWindow;
  pushToPlatforms(w, name, props);
  post(name, path, props, sid);
}

/**
 * Report one event the moment it happens. The single entry point for the
 * plan's browser events — the helper's own detections and tool code share it.
 */
export function track(name: string, props: EventProps = {}): void {
  if (typeof window === 'undefined') return;
  if (!EVENT_NAME_RE.test(name)) return;

  const probe = isProbeSession();
  // DNT / GPC suppress tracking entirely — probe sessions excepted: they
  // are the platform's own marked checks and always report.
  if (!probe && privacyOptedOut()) return;

  const fullProps: EventProps = { ...props };
  if (probe) {
    // Every event of a probe / automation session is marked as such.
    fullProps.probe = 1;
  }
  const path = window.location.pathname;

  // 1. In-page channel — QA and the owner read this on any environment.
  const w = window as ShipsiteWindow;
  const log = w.__shipsiteEvents ?? (w.__shipsiteEvents = []);
  log.push({ name, path, at: new Date().toISOString() });

  // 2 + 3. Sends — gated on the consent provider's state.
  if (probe) {
    sendEvent(name, path, fullProps, '');
  } else if (!consentReady) {
    // Consent not resolved yet — hold the send, flush on a grant.
    pendingSends.push({ name, path, props: fullProps });
  } else if (consentGranted) {
    const sid = currentSid();
    if (sid) {
      // Only session events carry identifiers; aggregate counts stay clean.
      if (!attemptId) attemptId = randomHex(8);
      fullProps.attempt_id = attemptId;
    }
    sendEvent(name, path, fullProps, sid);
  }
  // Resolved without a grant: an in-page count only — nothing is sent.
}

/** Consent resolved with a grant: release the sends held during resolution. */
function flushPendingSends(): void {
  if (pendingSends.length === 0) return;
  const held = pendingSends.splice(0, pendingSends.length);
  for (const item of held) {
    // Held events predate the grant: they go out as anonymous counts,
    // with no sid and no attempt id.
    sendEvent(item.name, item.path, item.props, '');
  }
}

function install(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Tool code reports the plan's remaining events through the same helper.
  (window as ShipsiteWindow).shipsiteTrack = track;

  // Baseline: whatever data-state is rendered right now (a restored result,
  // a pre-set root) is a render, not an action — never counted.
  for (const el of document.querySelectorAll('[data-state]')) {
    initialStates.set(el, el.getAttribute('data-state') ?? '');
  }

  // Tool funnel: the plan's key events fire on real data-state transitions,
  // at the moment each happens.
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      const el = mutation.target as Element;
      const state = el.getAttribute('data-state') ?? '';
      if (initialStates.get(el) === state) continue;
      initialStates.set(el, state);
      const event = STATE_EVENTS[state];
      if (!event) continue;
      const props: EventProps = {};
      if (event === 'task_start') {
        if (taskStarted) props.retry = true;
        taskStarted = true;
        taskComplete = false;
      } else if (event === 'task_complete') {
        // success → result is one completion, not two.
        if (taskComplete) continue;
        taskComplete = true;
      } else if (event === 'task_error') {
        const reason =
          el.getAttribute('data-task-reason') ?? el.getAttribute('data-error') ?? '';
        // A short code of the site's own — never the error's text.
        if (REASON_RE.test(reason)) props.reason = reason;
      }
      track(event, props);
    }
  });
  observer.observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-state'],
  });

  // Export: a press of a download link or a control marked as an export.
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest('a[download], [data-shipsite-export]')) track('export');
    },
    { passive: true }
  );
}

/**
 * One shared helper, mounted from the shared root layout — never per page.
 */
export function SiteEvents() {
  const pathname = usePathname();
  const { state } = useConsent();
  const lastPath = useRef<string | null>(null);

  // Consent gate: sends wait for the provider's resolution and fire only on
  // an analytics grant; the visit id exists solely after that grant.
  useEffect(() => {
    const granted = state.analytics === true;
    sessionMode = granted;
    consentReady = ready;
    consentGranted = granted;
    if (!ready) return;
    if (granted) {
      flushPendingSends();
    } else {
      // No consent — the held sends are dropped, never sent.
      pendingSends.length = 0;
    }
  }, [ready, state.analytics]);

  // Attach the listeners once, no matter how often the layout re-renders.
  useEffect(() => {
    install();
  }, []);

  // One page_view per page view — the layout persists across client
  // navigations, so key on the path. Home page included. It fires once the
  // consent state has resolved, so a consented visit's first page view
  // already carries its sid and returning flag.
  useEffect(() => {
    if (!ready) return;
    if (!pathname || lastPath.current === pathname) return;
    lastPath.current = pathname;
    track('page_view', pageViewProps());
  }, [pathname, ready]);

  return null;
}
