import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import {
  isMaterialStorageConfigured,
  listMaterials,
  removeMaterial,
  updateMaterial,
  uploadMaterial,
  type MaterialMeta,
} from '@/modules/materials/service';
import { hasPermission } from '@/modules/rbac/service';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr, respOk } from '@/lib/resp';

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

export async function GET(req: Request) {
  try {
    await checkAdmin();
    const { searchParams } = new URL(req.url);

    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20'))
    );
    const search = searchParams.get('search') || undefined;
    const type = searchParams.get('type') || undefined;

    const { items, total, availableTags } = await listMaterials({
      type,
      search,
      page,
      pageSize,
    });
    // storageConfigured lets the page disable the upload entry upfront
    // instead of failing only after a file is picked. availableTags feeds
    // tag-input suggestions across the library surfaces.
    return respData({
      items,
      total,
      availableTags,
      storageConfigured: isMaterialStorageConfigured(),
    });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function POST(req: Request) {
  const limited = enforceMinIntervalRateLimit(req, {
    intervalMs: 1000,
    keyPrefix: 'admin-materials-upload',
  });
  if (limited) return limited;

  try {
    const session = await checkAdmin();

    if (!isMaterialStorageConfigured()) {
      return respErr(
        'Storage is not configured. Set STORAGE_* environment variables first.'
      );
    }

    const formData = await req.formData();
    const files = formData.getAll('files') as File[];
    if (!files.length) return respErr('No files provided');

    // Optional per-file display metadata, aligned by index:
    // [{ index: 0, durationSeconds: 12, width: 1920, height: 1080 }]
    let metas: Record<number, MaterialMeta> = {};
    const rawMeta = formData.get('meta');
    if (typeof rawMeta === 'string' && rawMeta) {
      try {
        const parsed = JSON.parse(rawMeta);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item.index === 'number' && files[item.index]) {
              metas[item.index] = {
                durationSeconds: item.durationSeconds,
                width: item.width,
                height: item.height,
              };
            }
          }
        }
      } catch {
        // Malformed metadata is display-only — ignore it, keep the upload.
      }
    }

    // Optional tag values applied to every file in this batch:
    // formData field "tags" = JSON array of strings (raw; service normalizes).
    let tags: string[] = [];
    const rawTags = formData.get('tags');
    if (typeof rawTags === 'string' && rawTags) {
      try {
        const parsed = JSON.parse(rawTags);
        if (Array.isArray(parsed)) {
          tags = parsed.filter((t) => typeof t === 'string');
        }
      } catch {
        // Malformed tags fail closed below — the service re-validates anyway.
      }
    }

    // Optional client-generated thumbnails, index-aligned with files[] (the
    // client appends an empty blob for entries without one). The service
    // applies the real gate (MIME whitelist + size cap).
    const thumbFiles = formData
      .getAll('thumbs')
      .filter((f): f is File => f instanceof File);

    const results: Array<{
      id: string;
      name: string;
      type: string;
      url: string;
      size: number;
      deduped: boolean;
    }> = [];
    const failed: Array<{ filename: string; error: string }> = [];

    for (const [index, file] of files.entries()) {
      try {
        const body = new Uint8Array(await file.arrayBuffer());
        const thumbFile = thumbFiles[index];
        const thumb =
          thumbFile && thumbFile.size > 0
            ? {
                body: new Uint8Array(await thumbFile.arrayBuffer()),
                contentType: thumbFile.type,
              }
            : null;
        const { material, deduped } = await uploadMaterial({
          name: file.name,
          contentType: file.type,
          body,
          meta: metas[index],
          tags,
          thumb,
          createdBy: session.user.id,
        });
        results.push({
          id: material.id,
          name: material.name,
          type: material.type,
          url: material.url,
          size: material.size,
          deduped,
        });
      } catch (error: any) {
        failed.push({
          filename: file.name || `file-${index + 1}`,
          error: error?.message || 'Upload failed',
        });
      }
    }

    return respData({ results, failed });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function PUT(req: Request) {
  try {
    await checkAdmin();
    const { id, name, tags } = await req.json();
    if (!id) return respErr('id is required');
    if (name === undefined && tags === undefined) {
      return respErr('name or tags is required');
    }
    const result = await updateMaterial({ id, name, tags });
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function DELETE(req: Request) {
  try {
    await checkAdmin();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return respErr('ID is required');
    await removeMaterial(id);
    return respOk();
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
