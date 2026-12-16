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
 * Every event goes out three ways: window.__shipsiteEvents (always), the
 * analytics platforms the page loaded (gtag / plausible / clarity, when
 * present), and one keepalive POST to /api/_site/events with
 * {name, path, props, sid}.
 *
 * Suppression: nothing leaves the browser without the consent-provider's
 * analytics grant, and nothing is sent while DNT or GPC is on. Probe
 * visits — browser automation (navigator.webdriver) or an agent that sets
 * window.__shipsiteProbe — are marked props.probe=1 instead of counted.
 * After the visitor grants the analytics consent category the helper
 * additionally keeps a visit id (sid): 16 random hex characters in
 * sessionStorage, renewed in a new tab or after 30 minutes without an
 * event — never a cookie, never localStorage. The configuration is
 * exported as analyticsTags (mirrored on window.__shipsiteAnalyticsTags)
 * for run_qa_checks.
 */

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import { useConsent } from '@/components/consent/consent-provider';

type EventProps = Record<string, string | number | boolean>;

type ShipsiteEventLog = Array<{ name: string; path: string; at: string }>;

type ShipsiteWindow = Window & {
  __shipsiteEvents?: ShipsiteEventLog;
  __shipsiteAnalyticsTags?: typeof analyticsTags;
  __shipsiteProbe?: boolean;
  shipsiteTrack?: typeof track;
  shipsiteAllowMeasurement?: typeof allowMeasurement;
  gtag?: (...args: unknown[]) => void;
  plausible?: (name: string, options?: { props?: EventProps }) => void;
  clarity?: (...args: unknown[]) => void;
};

const SID_KEY = 'shipsite.sid';
const SID_TTL_MS = 30 * 60 * 1000;
const FIRST_VISIT_KEY = 'shipsite.first-visit';
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const REASON_RE = /^[a-z0-9_]{1,40}$/;

// Entrance campaign labels — the only query parameters ever read, and each
// value must already be a short plain label before it is sent. The URL
// itself, the rest of the query and anything identifying the visitor are
// never sent as props.
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
const UTM_VALUE_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;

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
// Network sends (platforms + POST) happen only with an analytics grant and
// with DNT/GPC off — false until the consent provider resolves.
let sendsAllowed = false;
// Probe visit (browser automation, or an agent-marked page): every event
// gets props.probe = 1 and the POST carries x-shipsite-probe.
let probeVisit = false;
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

/** A probe visit: browser automation, or an agent that marked the page. */
function detectProbe(): boolean {
  try {
    if ((navigator as Navigator & { webdriver?: boolean }).webdriver === true)
      return true;
  } catch {
    // ignore
  }
  try {
    if ((window as ShipsiteWindow).__shipsiteProbe === true) return true;
  } catch {
    // ignore
  }
  return false;
}

/** Do Not Track / Global Privacy Control — the browser-level opt-out. */
function dntOrGpcEnabled(): boolean {
  try {
    const nav = navigator as Navigator & {
      doNotTrack?: string | null;
      globalPrivacyControl?: boolean;
    };
    if (nav.globalPrivacyControl === true) return true;
    if (nav.doNotTrack === '1') return true;
    if ((window as unknown as { doNotTrack?: string | null }).doNotTrack === '1')
      return true;
  } catch {
    // ignore
  }
  return false;
}

/** One switch for consent: no grant, or DNT/GPC on — nothing is sent. */
function applyMeasurementConsent(granted: boolean): void {
  const blocked = dntOrGpcEnabled();
  sessionMode = granted && !blocked;
  sendsAllowed = granted && !blocked;
}

/**
 * A consent control without the provider calls this from anywhere:
 * true on agreement, false on withdrawal. Same switch the
 * consent-provider drives; it never sends anything by itself.
 */
export function allowMeasurement(granted: boolean): void {
  applyMeasurementConsent(granted === true);
}

/**
 * The site_events configuration in one place — run_qa_checks reads it
 * (here or the window.__shipsiteAnalyticsTags mirror set in install()) to
 * verify the route and the tags this helper reports.
 */
export const analyticsTags = {
  kit: 'site_events',
  route: '/api/_site/events',
  method: 'POST',
  payload: ['name', 'path', 'props', 'sid'],
  storage: 'shipsite_events',
  events: ['page_view', 'task_start', 'task_complete', 'task_error', 'export'],
  utm_allowlist: ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'],
  probe: { prop: 'probe', value: 1, header: 'x-shipsite-probe' },
  consent: { category: 'analytics', required_to_send: true },
  dnt: { respect: true },
  gpc: { respect: true },
  session: { sid_storage: 'sessionStorage', ttl_minutes: 30 },
} as const;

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
    const utm = new URLSearchParams(window.location.search);
    for (const key of UTM_KEYS) {
      const value = (utm.get(key) ?? '').trim();
      // A short plain campaign label — or nothing. Never the raw URL or
      // the query string itself.
      if (UTM_VALUE_RE.test(value)) props[key] = value;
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
      headers: {
        'Content-Type': 'application/json',
        // sendBeacon cannot carry headers; the fetch retry can, and the
        // Worker marks the row probe from this header as well.
        ...(probeVisit ? { 'x-shipsite-probe': '1' } : {}),
      },
      body,
      keepalive: true,
    }).catch(() => {
      // measurement must never break or block the page
    });
  } catch {
    // ignore
  }
}

/**
 * Report one event the moment it happens. The single entry point for the
 * plan's browser events — the helper's own detections and tool code share it.
 */
export function track(name: string, props: EventProps = {}): void {
  if (typeof window === 'undefined') return;
  if (!EVENT_NAME_RE.test(name)) return;

  const sid = currentSid();
  const fullProps: EventProps = { ...props };
  // Probe traffic — browser automation or an agent-marked page — is marked
  // on every event, even on production; Shipsite never counts it.
  if (!probeVisit) probeVisit = detectProbe();
  if (probeVisit) fullProps.probe = 1;
  if (sid) {
    // Only session events carry identifiers; aggregate counts stay clean.
    if (!attemptId) attemptId = randomHex(8);
    fullProps.attempt_id = attemptId;
  }
  const path = window.location.pathname;

  // 1. In-page channel — QA and the owner read this on any environment.
  const w = window as ShipsiteWindow;
  const log = w.__shipsiteEvents ?? (w.__shipsiteEvents = []);
  log.push({ name, path, at: new Date().toISOString() });

  // Suppressed: no analytics consent yet, or DNT/GPC on — nothing leaves
  // the browser. The in-page log above is memory-only, never persisted.
  if (!sendsAllowed) return;

  // 2. Whatever analytics platforms the page loaded, when present.
  pushToPlatforms(w, name, fullProps);

  // 3. The site's own Worker → D1 (shipsite_events).
  post(name, path, fullProps, sid);
}

function install(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Tool code reports the plan's remaining events through the same helper.
  const w = window as ShipsiteWindow;
  w.shipsiteTrack = track;
  w.shipsiteAllowMeasurement = allowMeasurement;
  // The configuration, mirrored for run_qa_checks in the browser.
  w.__shipsiteAnalyticsTags = analyticsTags;

  // A consent control without the provider dispatches this event instead:
  // detail true on agreement, false on withdrawal.
  window.addEventListener('shipsite:analytics-consent', (event) => {
    applyMeasurementConsent((event as CustomEvent).detail === true);
  });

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
  const { ready, state } = useConsent();
  const lastPath = useRef<string | null>(null);

  // The consent switch: sends happen only after the analytics grant, and
  // never while DNT/GPC is on. Until the provider resolves, nothing is
  // sent; the visit id (sid) also exists solely after the grant.
  useEffect(() => {
    if (!ready) return;
    applyMeasurementConsent(state.analytics === true);
  }, [ready, state.analytics]);

  // Attach the listeners once, no matter how often the layout re-renders.
  useEffect(() => {
    install();
  }, []);

  // One page_view per page view — the layout persists across client
  // navigations, so key on the path. Home page included. It waits for the
  // consent resolution and only fires when sends are allowed; a suppressed
  // view is never marked as sent, so a later grant still reports it.
  useEffect(() => {
    if (!ready || !sendsAllowed) return;
    if (!pathname || lastPath.current === pathname) return;
    lastPath.current = pathname;
    track('page_view', pageViewProps());
  }, [pathname, ready, state.analytics]);

  return null;
}
