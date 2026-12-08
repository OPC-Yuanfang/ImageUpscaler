import { and, count, desc, eq, like, or, type SQL } from 'drizzle-orm';

import { db } from '@/core/db';
import { envConfigs } from '@/config';
import { material, type Material } from '@/config/db/schema';
import { getStorage, isStorageConfigured } from '@/modules/storage/service';
import { getUuid, md5 } from '@/lib/hash';

/**
 * Material library service (admin).
 *
 * Design invariants (see docs/material-library-design.md):
 * - DB rows are the metadata source of truth; bytes live in object storage.
 * - object_key is content-addressed (`material/{type}/{md5}.{ext}`) — user
 *   filenames never become part of the storage path (no traversal/spoofing).
 * - Public URLs are derived from objectKey at read time, never stored.
 * - Deletion removes the DB row first, then best-effort deletes the object:
 *   a leaked orphan object is wasted space, a dangling row is a visible bug.
 */

export type MaterialType = 'image' | 'audio' | 'video';

export const MATERIAL_TYPES: MaterialType[] = ['image', 'audio', 'video'];

// MIME → extension map, keyed by material type. This is the only source for
// file extensions (user-supplied extensions are ignored). SVG is deliberately
// excluded: inline-served SVG on a public bucket is a stored-XSS vector.
const MIME_TABLE: Record<MaterialType, Record<string, string>> = {
  image: {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/heic': 'heic',
    'image/heif': 'heif',
  },
  audio: {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/x-m4a': 'm4a',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
    'audio/ogg': 'ogg',
    'audio/flac': 'flac',
    'audio/webm': 'weba',
  },
  video: {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/x-msvideo': 'avi',
    'video/x-matroska': 'mkv',
  },
};

export function materialTypeFromMime(mime: string): MaterialType | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

export function isAllowedMaterialMime(mime: string): boolean {
  const type = materialTypeFromMime(mime);
  if (!type) return false;
  return Boolean(MIME_TABLE[type][mime.toLowerCase()]);
}

export function maxUploadBytes(): number {
  const mb = Number(envConfigs.material_max_upload_mb) || 200;
  return Math.max(1, mb) * 1024 * 1024;
}

export function buildObjectKey(
  type: MaterialType,
  checksum: string,
  contentType: string
): string {
  const ext = MIME_TABLE[type][contentType.toLowerCase()] || 'bin';
  return `material/${type}/${checksum}.${ext}`;
}

function publicUrlFor(key: string): string {
  try {
    const storage = getStorage();
    return storage.getPublicUrl({ key }) || key;
  } catch {
    return key;
  }
}

export interface MaterialDTO {
  id: string;
  name: string;
  type: MaterialType;
  objectKey: string;
  url: string;
  thumbUrl: string | null;
  contentType: string;
  size: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  checksum: string;
  tags: string[];
  createdBy: string | null;
  createdAt: Date;
}

function toDTO(row: Material): MaterialDTO {
  return {
    id: row.id,
    name: row.name,
    type: row.type as MaterialType,
    objectKey: row.objectKey,
    url: publicUrlFor(row.objectKey),
    thumbUrl: row.thumbKey ? publicUrlFor(row.thumbKey) : null,
    contentType: row.contentType,
    size: row.size,
    durationSeconds: row.durationSeconds ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    checksum: row.checksum,
    tags: parseTags(row.tags),
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt,
  };
}

// ─── Tags ─────────────────────────────────────────────────────────────────────
// Stored as a JSON array string (`'[]'` when empty). Tag values are normalized
// server-side to unicode letters/digits/_/- only: no quotes (JSON/LIKE string
// safety) and no % or _ (LIKE wildcards), so `LIKE '%"tag"%'` is an exact
// membership test. See design doc P3.2.

const TAG_MAX_LEN = 24;
const TAG_MAX_COUNT = 8;
const TAG_PATTERN = /^[\p{L}\p{N}_-]+$/u;

export function normalizeTags(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item.trim();
    if (!tag) continue;
    if (tag.length > TAG_MAX_LEN || !TAG_PATTERN.test(tag)) {
      throw new Error(
        `Invalid tag "${tag.slice(0, TAG_MAX_LEN)}": use letters, digits, _ or - (max ${TAG_MAX_LEN} chars)`
      );
    }
    seen.add(tag);
    if (seen.size > TAG_MAX_COUNT) {
      throw new Error(`Too many tags (max ${TAG_MAX_COUNT})`);
    }
  }
  return [...seen];
}

function parseTags(stored: string | null | undefined): string[] {
  try {
    const arr = JSON.parse(stored || '[]');
    return Array.isArray(arr) ? arr.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export async function listMaterials(params: {
  type?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ items: MaterialDTO[]; total: number; availableTags: string[] }> {
  const { type, search, page = 1, pageSize = 20 } = params;

  const conditions: SQL[] = [];
  if (type && (MATERIAL_TYPES as string[]).includes(type)) {
    conditions.push(eq(material.type, type));
  }
  if (search) {
    // Free-text search also matches tag text, so the standalone tag filter
    // was removed (design doc D-Tag4).
    const pattern = `%${search}%`;
    const searchCondition = or(
      like(material.name, pattern),
      like(material.objectKey, pattern),
      like(material.tags, pattern)
    );
    if (searchCondition) conditions.push(searchCondition);
  }

  const where = conditions.length ? and(...conditions) : undefined;

  const [totalResult] = await db()
    .select({ count: count() })
    .from(material)
    .where(where);

  const items = await db()
    .select()
    .from(material)
    .where(where)
    .orderBy(desc(material.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  // Aggregate the global tag vocabulary (ignores current filters) to feed
  // tag-input suggestions. Fine at admin-library scale; revisit past ~10k rows.
  const tagRows = await db().select({ tags: material.tags }).from(material);
  const tagSet = new Set<string>();
  for (const row of tagRows) {
    for (const t of parseTags(row.tags)) tagSet.add(t);
  }

  return {
    items: items.map(toDTO),
    total: totalResult?.count ?? 0,
    availableTags: [...tagSet].sort((a, b) => a.localeCompare(b)),
  };
}

export interface MaterialMeta {
  durationSeconds?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface UploadMaterialInput {
  name: string;
  contentType: string;
  body: Uint8Array;
  meta?: MaterialMeta;
  /** Raw tag values; normalized here (server is the final gate). */
  tags?: unknown;
  /** Client-generated JPEG thumbnail; validated here, stored under material/thumb/. */
  thumb?: { body: Uint8Array; contentType: string } | null;
  createdBy: string;
}

export interface UploadMaterialResult {
  material: MaterialDTO;
  deduped: boolean;
}

// ─── Thumbnails ───────────────────────────────────────────────────────────────
// Generated client-side at upload time (Workers cannot run native image
// decoders; see design doc Phase 5). The server treats them as opaque display
// bytes: MIME whitelist + size cap + server-built key. Key naming embeds the
// PARENT asset's checksum so re-uploads overwrite idempotently.

const THUMB_MAX_BYTES = 512 * 1024;
// WebP is the primary client format (smaller, keeps alpha); JPEG is the
// fallback for browsers that cannot encode WebP (Safari < 16.4). The stored
// key's extension follows the actual MIME.
const THUMB_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

export function buildThumbKey(checksum: string, mime: string): string {
  return `material/thumb/${checksum}.${THUMB_MIME_EXT[mime] || 'bin'}`;
}

// Store a validated thumbnail object; resolves the key, or null when the
// candidate is absent/invalid (silent degrade — a bad thumb never blocks an
// upload, R37).
async function storeThumb(
  checksum: string,
  thumb: UploadMaterialInput['thumb']
): Promise<string | null> {
  if (!thumb?.body || thumb.body.length === 0) return null;
  const mime = (thumb.contentType || '').toLowerCase();
  if (!THUMB_MIME_EXT[mime]) return null;
  if (thumb.body.length > THUMB_MAX_BYTES) return null;
  const key = buildThumbKey(checksum, mime);
  const result = await getStorage().uploadFile({
    body: thumb.body,
    key,
    contentType: mime,
    disposition: 'inline',
  });
  return result.success ? key : null;
}

// Attach a thumbnail to an existing record that lacks one (dedupe hit on a
// legacy asset — re-upload is the backfill path, Phase 5).
async function attachThumb(
  row: Material,
  thumbKey: string | null
): Promise<Material> {
  if (!thumbKey || row.thumbKey) return row;
  const [updated] = await db()
    .update(material)
    .set({ thumbKey })
    .where(eq(material.id, row.id))
    .returning();
  return updated || row;
}

// Dedupe hit + incoming tags → union-merge into the existing record so the
// user's tags are never silently dropped. Cap stays enforced: old tags first,
// new ones fill remaining slots (design doc D-Tag3 / R31).
async function mergeTagsInto(
  row: Material,
  incoming: string[]
): Promise<Material> {
  if (!incoming.length) return row;
  const existing = parseTags(row.tags);
  const merged = [...existing];
  for (const tag of incoming) {
    if (merged.length >= TAG_MAX_COUNT) break;
    if (!merged.includes(tag)) merged.push(tag);
  }
  if (merged.length === existing.length) return row;
  const [updated] = await db()
    .update(material)
    .set({ tags: JSON.stringify(merged) })
    .where(eq(material.id, row.id))
    .returning();
  return updated || row;
}

/**
 * Upload one file: validate → checksum → dedupe → store → index.
 * Throws on validation/storage failure; the caller decides per-file error
 * reporting (partial success is intentional — no whole-batch rollback).
 */
export async function uploadMaterial(
  input: UploadMaterialInput
): Promise<UploadMaterialResult> {
  if (!isStorageConfigured()) {
    throw new Error('Storage is not configured (STORAGE_* env vars required)');
  }

  const contentType = (input.contentType || '').toLowerCase();
  if (!isAllowedMaterialMime(contentType)) {
    throw new Error(`Unsupported file type: ${input.contentType || 'unknown'}`);
  }

  if (!input.body || input.body.length === 0) {
    throw new Error('Empty file');
  }

  const limit = maxUploadBytes();
  if (input.body.length > limit) {
    throw new Error(
      `File too large (${(input.body.length / 1024 / 1024).toFixed(1)}MB > ${Math.round(limit / 1024 / 1024)}MB)`
    );
  }

  const type = materialTypeFromMime(contentType)!;
  const checksum = md5(input.body);
  const tags = input.tags === undefined ? [] : normalizeTags(input.tags);

  // Fast path: same bytes already indexed → reuse the existing record,
  // union-merge tags, and backfill a thumbnail if the record lacks one.
  const [existing] = await db()
    .select()
    .from(material)
    .where(eq(material.checksum, checksum))
    .limit(1);
  if (existing) {
    const merged = await mergeTagsInto(existing, tags);
    const thumbKey = existing.thumbKey
      ? null
      : await storeThumb(checksum, input.thumb);
    const withThumb = await attachThumb(merged, thumbKey);
    return { material: toDTO(withThumb), deduped: true };
  }

  const objectKey = buildObjectKey(type, checksum, contentType);
  const storage = getStorage();
  const result = await storage.uploadFile({
    body: input.body,
    key: objectKey,
    contentType,
    disposition: 'inline',
  });
  if (!result.success) {
    throw new Error(result.error || 'Upload failed');
  }
  const thumbKey = await storeThumb(checksum, input.thumb);

  const clamp = (v: number | null | undefined, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max
      ? Math.round(v)
      : null;

  try {
    const [row] = await db()
      .insert(material)
      .values({
        id: getUuid(),
        name: input.name || objectKey.split('/').pop() || 'material',
        type,
        objectKey,
        thumbKey,
        contentType,
        size: input.body.length,
        durationSeconds: clamp(input.meta?.durationSeconds, 24 * 60 * 60),
        width: clamp(input.meta?.width, 100000),
        height: clamp(input.meta?.height, 100000),
        checksum,
        tags: JSON.stringify(tags),
        createdBy: input.createdBy,
      })
      .returning();
    return { material: toDTO(row), deduped: false };
  } catch (error) {
    // Concurrent upload of identical bytes lost the unique(checksum) race —
    // the winning row is the same asset; surface it as a dedupe.
    const [winner] = await db()
      .select()
      .from(material)
      .where(eq(material.checksum, checksum))
      .limit(1);
    if (winner) {
      const merged = await mergeTagsInto(winner, tags);
      const backfillKey = winner.thumbKey ? null : thumbKey;
      const withThumb = await attachThumb(merged, backfillKey);
      return { material: toDTO(merged), deduped: true };
    }
    throw error;
  }
}

export async function updateMaterial(params: {
  id: string;
  name?: string;
  tags?: unknown;
}): Promise<MaterialDTO> {
  const { id, name, tags } = params;

  const updates: Partial<{ name: string; tags: string }> = {};
  if (name !== undefined) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Name is required');
    if (trimmed.length > 512) throw new Error('Name too long (max 512)');
    updates.name = trimmed;
  }
  if (tags !== undefined) {
    updates.tags = JSON.stringify(normalizeTags(tags));
  }
  if (!Object.keys(updates).length) {
    throw new Error('Nothing to update');
  }

  const [row] = await db()
    .update(material)
    .set(updates)
    .where(eq(material.id, id))
    .returning();
  if (!row) throw new Error('Material not found');
  return toDTO(row);
}

export async function removeMaterial(id: string): Promise<void> {
  const [row] = await db()
    .delete(material)
    .where(eq(material.id, id))
    .returning();
  if (!row) throw new Error('Material not found');

  // Best-effort object cleanup: a leaked object is an invisible cost, while
  // rolling back the DB delete would leave a visible dangling reference.
  // The thumbnail (if any) is deleted independently — one failing must not
  // skip the other (R38).
  if (isStorageConfigured()) {
    for (const key of [row.objectKey, row.thumbKey]) {
      if (!key) continue;
      try {
        await getStorage().deleteFile({ key });
      } catch (error) {
        console.error(`[materials] failed to delete object ${key}:`, error);
      }
    }
  }
}

export function isMaterialStorageConfigured(): boolean {
  return isStorageConfigured();
}

// ─── URL import (transfer) ────────────────────────────────────────────────────
// Server-side fetch + re-store so stored values never hotlink third-party
// hosts. Security model (design doc P2.2c): http(s) only, manual redirect
// following with per-hop private-network checks, size caps both before and
// after download. DNS rebinding is a documented accepted residual risk.

const IMPORT_MAX_REDIRECTS = 3;

// Reverse map for origins that serve media as application/octet-stream or with
// no content-type: fall back to the URL extension. Only whitelisted formats
// appear here — an svg URL cannot be transferred into the library.
const MIME_BY_EXT: Record<string, string> = {};
for (const table of Object.values(MIME_TABLE)) {
  for (const [mime, ext] of Object.entries(table)) {
    if (!MIME_BY_EXT[ext]) MIME_BY_EXT[ext] = mime;
  }
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (host === 'localhost' || host.endsWith('.localhost')) return true;

  // IPv4 literal
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 127 || a === 10) return true;
    if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }

  // IPv6 literal: loopback / unspecified / unique-local / link-local
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    const first = host.split(':')[0];
    if (
      /^f[cd][0-9a-f]{0,2}$/i.test(first) ||
      /^fe[89ab][0-9a-f]{0,2}$/i.test(first)
    ) {
      return true;
    }
  }

  return false;
}

function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http(s) URLs are supported');
  }
  if (isPrivateHostname(url.hostname)) {
    throw new Error('Refusing to fetch from a private network address');
  }
  return url;
}

// Follow redirects manually so EVERY hop passes the private-network check —
// fetch's automatic following would only validate the first URL.
async function fetchFollowingSafeRedirects(rawUrl: string): Promise<Response> {
  let current = assertSafeUrl(rawUrl).toString();
  for (let hop = 0; hop <= IMPORT_MAX_REDIRECTS; hop++) {
    const res = await fetch(current, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      current = assertSafeUrl(new URL(location, current).toString()).toString();
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects');
}

function extFromUrlPath(raw: string): string {
  try {
    const seg = new URL(raw).pathname.split('/').pop() || '';
    const ext = seg.includes('.') ? seg.split('.').pop()! : '';
    return /^[a-z0-9]{2,5}$/i.test(ext) ? ext.toLowerCase() : '';
  } catch {
    return '';
  }
}

export async function importMaterialFromUrl(params: {
  url: string;
  tags?: unknown;
  createdBy: string;
}): Promise<UploadMaterialResult> {
  if (!isStorageConfigured()) {
    throw new Error('Storage is not configured (STORAGE_* env vars required)');
  }

  const limit = maxUploadBytes();
  const upstream = await fetchFollowingSafeRedirects(params.url.trim());
  if (!upstream.ok) {
    throw new Error(`Source returned ${upstream.status}`);
  }

  const declared = (upstream.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const urlExt = extFromUrlPath(params.url);
  const contentType = isAllowedMaterialMime(declared)
    ? declared
    : MIME_BY_EXT[urlExt] || '';
  if (!contentType) {
    throw new Error(
      `Unsupported content type "${declared || urlExt || 'unknown'}"`
    );
  }

  // Pre-check when the source declares a size; re-check after download for
  // responses without Content-Length.
  const declaredSize = Number(upstream.headers.get('content-length') || 0);
  if (declaredSize > limit) {
    throw new Error(
      `Asset too large (${(declaredSize / 1024 / 1024).toFixed(0)}MB > ${Math.round(limit / 1024 / 1024)}MB)`
    );
  }

  const body = new Uint8Array(await upstream.arrayBuffer());
  if (body.length > limit) {
    throw new Error(
      `Asset too large (${(body.length / 1024 / 1024).toFixed(0)}MB > ${Math.round(limit / 1024 / 1024)}MB)`
    );
  }

  // Display name: trailing path segment when present, else the content key.
  let name = '';
  try {
    name = decodeURIComponent(
      new URL(params.url).pathname.split('/').pop() || ''
    );
  } catch {
    name = '';
  }
  const type = materialTypeFromMime(contentType)!;
  const fallbackName = `${md5(body)}.${MIME_TABLE[type][contentType]}`;

  return uploadMaterial({
    name: name && name !== '/' ? name : fallbackName,
    contentType,
    body,
    tags: params.tags,
    createdBy: params.createdBy,
  });
}
