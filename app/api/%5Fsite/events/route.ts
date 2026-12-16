// Shipsite measurement: POST /api/_site/events
//
// The measurement kit's track() posts {name, path, props, sid} here on preview
// and production. The payload is validated, the four events only Worker code
// may write are refused, and one row is inserted into shipsite_events in the
// D1 database bound as DB (see src/core/db/d1.ts). Additive only: this route
// never updates or deletes rows, and no cleanup runs here.

import { sql } from 'drizzle-orm';

import { createD1Db } from '@/core/db/d1';
import { respData, respErr } from '@/lib/resp';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// checkout_started / checkout_completed / purchase / refund are written by the
// checkout route and the payment webhook themselves, with "evs_" ids. A
// payment the page reported is no payment: refuse and store nothing.
const workerOnlyNames = new Set([
  'purchase',
  'refund',
  'checkout_started',
  'checkout_completed',
]);

const NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const HEX16_RE = /^[0-9a-f]{16}$/;

// Rate-limit per visitor (QA marks automated visits with x-shipsite-qa-visit).
// In-memory per Worker isolate: an approximation, never persisted.
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

function isRateLimited(visitorKey: string): boolean {
  const now = Date.now();
  const recent = (hits.get(visitorKey) ?? []).filter(
    (t) => now - t < RATE_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT) {
    hits.set(visitorKey, recent);
    return true;
  }
  recent.push(now);
  hits.set(visitorKey, recent);
  if (hits.size > 1024) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

// Keep only a few short scalar props (a format, a plan id, a duration, funnel
// tags like moment/offer_id/variant, probe/retry flags). Drop arrays, objects,
// long strings and anything URL-, query- or email-shaped — never anything the
// visitor typed or uploaded, never an address or identifier.
function sanitizeProps(input: unknown): string {
  const props: Record<string, string | number | boolean> = {};
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const entries = Object.entries(input as Record<string, unknown>).slice(
      0,
      16
    );
    for (const [key, value] of entries) {
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) continue;
      if (typeof value === 'string') {
        const plain =
          value.length > 0 &&
          value.length <= 200 &&
          !value.includes('://') &&
          !value.includes('@') &&
          !value.includes('?');
        if (plain) props[key] = value;
      } else if (typeof value === 'number') {
        if (Number.isFinite(value)) props[key] = value;
      } else if (typeof value === 'boolean') {
        props[key] = value;
      }
    }
  }
  return JSON.stringify(props);
}

// "evt_" + 16 lowercase hex characters.
function newEventId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    ''
  );
  return `evt_${hex}`;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respErr('invalid_json', { status: 400 });
  }

  const payload = (body && typeof body === 'object' ? body : {}) as Record<
    string,
    unknown
  >;
  const name = typeof payload.name === 'string' ? payload.name : '';
  const path = typeof payload.path === 'string' ? payload.path : '';
  const sid = typeof payload.sid === 'string' ? payload.sid : '';

  if (!NAME_RE.test(name)) {
    return respErr('invalid_name', { status: 400 });
  }
  if (workerOnlyNames.has(name)) {
    return respErr('reserved_event_name', { status: 400 });
  }
  // The kit sends the page path only: strip any client-supplied query or
  // fragment so no raw URL or query string is ever persisted.
  const cleanPath = path.split(/[?#]/)[0];
  if (
    !cleanPath.startsWith('/') ||
    cleanPath.length > 512 ||
    /\s/.test(cleanPath)
  ) {
    return respErr('invalid_path', { status: 400 });
  }

  const qaVisit = request.headers.get('x-shipsite-qa-visit') ?? '';
  const visitorKey = HEX16_RE.test(qaVisit)
    ? qaVisit
    : (request.headers.get('cf-connecting-ip') ?? '');
  if (isRateLimited(visitorKey)) {
    return respErr('rate_limited', { status: 429 });
  }

  const id = newEventId();
  const occurredAt = new Date().toISOString();
  const propsJson = sanitizeProps(payload.props);
  // sid only carries a visit id in the "session" mode after consent (16
  // lowercase hex); aggregate mode sends it empty. Anything else is stored
  // as empty, never as an identifier.
  const sidStored = HEX16_RE.test(sid) ? sid : '';

  try {
    const db = createD1Db();
    await db.run(
      sql`INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (${id}, ${name}, ${cleanPath}, ${propsJson}, ${occurredAt}, ${sidStored})`
    );
  } catch {
    return respErr('storage_unavailable', { status: 503 });
  }

  return respData({ stored: true });
}
