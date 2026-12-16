// POST /api/_site/events — the site's measurement ingest route.
// The directory is spelled `%5Fsite` on disk because Next App Router decodes it
// to the live `/api/_site/events` path; a literal `_site` folder would be a
// private, unrouted folder. Rows land in shipsite_events through the Worker's
// existing D1 binding, whatever its name.
import { env } from 'cloudflare:workers';

import { respErr, respOk } from '../../src/lib/resp';

// Per the measurement contract, name matches ^[a-z][a-z0-9_]{1,39}$.
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
// The visit id is 16 lowercase hex characters; anything else stores as empty.
const SID_RE = /^[0-9a-f]{16}$/;
// UTM labels must be short, plain values before they may persist.
const UTM_VALUE_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const PROP_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

// Only the Worker's own checkout/webhook code writes these four, with "evs_"
// ids. A payment the page reported is no payment: refuse and store nothing.
const WORKER_ONLY_EVENTS = new Set([
  'purchase',
  'refund',
  'checkout_started',
  'checkout_completed',
]);

// The only UTM labels that survive; every other utm_* key is dropped.
const UTM_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
]);

const MAX_PATH_LENGTH = 256;
const MAX_PROPS = 24;
const MAX_STRING_VALUE = 200;

// Soft per-visitor rate limit so a runaway client or automated visit cannot
// flood the table; far above any real visit's event count.
const RATE_LIMIT_MAX = 240;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_RATE_KEYS = 5000;
const rateBuckets = new Map<string, number[]>();

type D1Statement = { bind(...values: unknown[]): { run(): Promise<unknown> } };
type D1Database = { prepare(query: string): D1Statement };

function looksLikeD1(value: unknown): value is D1Database {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as D1Database).prepare === 'function'
  );
}

// The site's Worker binds its D1 database as `DB`; fall back to any other
// D1-shaped binding so the route never depends on one particular name.
function getD1Binding(): D1Database | null {
  try {
    const workersEnv = env as Record<string, unknown>;
    for (const bindingName of ['DB', 'D1']) {
      const binding = workersEnv[bindingName];
      if (looksLikeD1(binding)) return binding;
    }
    for (const binding of Object.values(workersEnv)) {
      if (looksLikeD1(binding)) return binding;
    }
    return null;
  } catch {
    // The dev-only cloudflare:workers stub throws on property access.
    return null;
  }
}

// "evt_" + 16 lowercase hex characters.
function eventId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `evt_${hex}`;
}

// Keep only the page: full URLs reduce to their pathname, query strings and
// fragments are cut, so no address or parameter ever persists.
function sanitizePath(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let raw = input.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).pathname;
    } catch {
      return null;
    }
  } else if (raw.startsWith('//')) {
    try {
      raw = new URL(`https:${raw}`).pathname;
    } catch {
      return null;
    }
  }
  const cut = raw.search(/[?#]/);
  if (cut !== -1) raw = raw.slice(0, cut);
  if (!raw.startsWith('/')) return null;
  if (raw.length > MAX_PATH_LENGTH) raw = raw.slice(0, MAX_PATH_LENGTH);
  return raw;
}

// Keep only a few short, plain scalars. Raw URLs, query strings, visitor
// identifiers and unlisted utm_* labels are dropped, never stored.
function sanitizeProps(
  input: unknown
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [rawKey, value] of Object.entries(
    input as Record<string, unknown>
  )) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    const key = rawKey.toLowerCase();
    if (!PROP_KEY_RE.test(key)) continue;
    // Visitor identifiers never persist in any mode.
    if (key === 'sid' || key === 'attempt_id') continue;
    if (key.startsWith('utm_') && !UTM_KEYS.has(key)) continue;
    if (typeof value === 'number') {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === 'boolean') {
      out[key] = value;
    } else if (typeof value === 'string') {
      const text = value.trim();
      if (!text || text.length > MAX_STRING_VALUE) continue;
      if (text.includes('://') || text.includes('?') || text.includes('@')) {
        continue;
      }
      if (key.startsWith('utm_') && !UTM_VALUE_RE.test(text)) continue;
      out[key] = text;
    }
  }
  return out;
}

function visitorKey(req: Request): string {
  const qaVisit = req.headers.get('x-shipsite-qa-visit');
  if (qaVisit) return `qa:${qaVisit.slice(0, 64)}`;
  return `ip:${(req.headers.get('cf-connecting-ip') ?? 'unknown').slice(0, 64)}`;
}

function rateLimited(key: string, now: number): boolean {
  if (rateBuckets.size > MAX_RATE_KEYS) rateBuckets.clear();
  const stamps = rateBuckets.get(key) ?? [];
  while (stamps.length > 0 && now - stamps[0] > RATE_LIMIT_WINDOW_MS) {
    stamps.shift();
  }
  if (stamps.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(key, stamps);
    return true;
  }
  stamps.push(now);
  rateBuckets.set(key, stamps);
  return false;
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return respErr('invalid JSON body', { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return respErr('invalid payload', { status: 400 });
  }
  const payload = body as Record<string, unknown>;

  // Only the kit's single {name, path, props, sid} shape is read; every other
  // top-level key is ignored and never persisted.
  const name = typeof payload.name === 'string' ? payload.name : '';
  if (!EVENT_NAME_RE.test(name)) {
    return respErr('invalid event name', { status: 400 });
  }
  if (WORKER_ONLY_EVENTS.has(name)) {
    return respErr(`${name} is written by the Worker only`, { status: 400 });
  }
  const path = sanitizePath(payload.path);
  if (!path) {
    return respErr('invalid path', { status: 400 });
  }

  // DNT / Global Privacy Control: answer, but persist nothing.
  if (req.headers.get('dnt') === '1' || req.headers.get('sec-gpc') === '1') {
    return respOk();
  }

  const props = sanitizeProps(payload.props);
  // Shipsite probe and QA visits are marked so owner counts exclude them.
  if (
    req.headers.get('x-shipsite-probe') === '1' ||
    req.headers.get('x-shipsite-qa-visit')
  ) {
    props.probe = 1;
  }

  // The visit id persists only as a validated 16-hex sid, empty otherwise.
  const sid =
    typeof payload.sid === 'string' && SID_RE.test(payload.sid)
      ? payload.sid
      : '';

  if (rateLimited(visitorKey(req), Date.now())) {
    return respOk({ status: 202 });
  }

  const db = getD1Binding();
  if (!db) {
    return respErr('D1 binding not found', { status: 500 });
  }

  try {
    await db
      .prepare(
        'INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .bind(
        eventId(),
        name,
        path,
        JSON.stringify(props),
        new Date().toISOString(),
        sid
      )
      .run();
  } catch (error) {
    console.error('site event insert failed', error);
    return respErr('failed to store event', { status: 500 });
  }

  return respOk();
}
