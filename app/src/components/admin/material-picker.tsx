'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Loader2,
  Music,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

/**
 * Material library picker + shared client helpers.
 *
 * The material library is the single media entry point (WeChat-Admin style):
 * business fields never upload or transfer on their own — they open this
 * picker, which itself offers upload/transfer. The helpers below are the one
 * shared implementation consumed by both this dialog and the
 * /admin/materials page, so the two surfaces cannot drift apart.
 */

export interface MaterialItem {
  id: string;
  name: string;
  type: 'image' | 'audio' | 'video';
  objectKey: string;
  url: string;
  thumbUrl: string | null;
  contentType: string;
  size: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  tags: string[];
  createdAt: string;
}

export type MaterialKind = 'image' | 'audio' | 'video';

export async function fetchMaterialsPage(params: {
  page: number;
  pageSize: number;
  type?: string;
  search?: string;
  tag?: string;
}): Promise<{
  items: MaterialItem[];
  total: number;
  availableTags: string[];
  storageConfigured: boolean;
}> {
  const qs = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.type && params.type !== 'all') qs.set('type', params.type);
  if (params.search) qs.set('search', params.search);
  if (params.tag) qs.set('tag', params.tag);
  const res = await fetch(`/api/admin/materials?${qs}`).then((r) => r.json());
  if (res.code !== 0) throw new Error(res.message || 'Failed to load');
  return {
    items: res.data.items,
    total: res.data.total,
    availableTags: res.data.availableTags || [],
    storageConfigured: res.data.storageConfigured !== false,
  };
}

export interface UploadOutcome {
  results: Array<{
    id: string;
    name: string;
    type: string;
    url: string;
    size: number;
    deduped: boolean;
  }>;
  failed: Array<{ filename: string; error: string }>;
}

export async function uploadMaterialFiles(
  files: File[],
  tags: string[] = []
): Promise<UploadOutcome> {
  const formData = new FormData();
  const metas: Array<{
    index: number;
    durationSeconds?: number;
    width?: number;
    height?: number;
  }> = [];
  for (const [index, file] of files.entries()) {
    formData.append('files', file);
    // Metadata probe and thumbnail generation both decode the file —
    // run them concurrently per file.
    const [meta, thumb] = await Promise.all([
      probeFileMeta(file),
      generateThumb(file),
    ]);
    if (meta) metas.push({ index, ...meta });
    // Always append a thumbs entry to keep index alignment with files[]
    // (empty blob = no thumbnail for this file).
    formData.append(
      'thumbs',
      thumb ?? new Blob([], { type: 'application/octet-stream' })
    );
  }
  if (metas.length) formData.append('meta', JSON.stringify(metas));
  if (tags.length) formData.append('tags', JSON.stringify(tags));

  const res = await fetch('/api/admin/materials', {
    method: 'POST',
    body: formData,
  }).then((r) => r.json());
  if (res.code !== 0) throw new Error(res.message || 'Upload failed');
  return res.data;
}

export async function transferMaterialFromUrl(
  url: string,
  tags: string[] = []
): Promise<{
  material: MaterialItem;
  deduped: boolean;
}> {
  const res = await fetch('/api/admin/materials/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url.trim(), tags }),
  }).then((r) => r.json());
  if (res.code !== 0) throw new Error(res.message || 'Transfer failed');
  return res.data;
}

/**
 * URL transfer form — the single shared implementation. The /admin/materials
 * page embeds it in a dialog; the picker embeds it as an expandable inline
 * block, so both surfaces stay interaction- and wording-identical. Tags are
 * set as pills before submitting and union-merge on dedupe (server-side).
 */
export function MaterialImportForm({
  onSuccess,
  onCancel,
  suggestions = [],
}: {
  onSuccess: (material: MaterialItem, deduped: boolean) => void;
  onCancel?: () => void;
  suggestions?: string[];
}) {
  const t = useTranslations('admin');
  const [url, setUrl] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  async function handleImport() {
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      toast.error(t('materials.import_url_invalid'));
      return;
    }
    setImporting(true);
    try {
      const { material, deduped } = await transferMaterialFromUrl(
        trimmed,
        tags
      );
      toast.success(
        deduped ? t('materials.import_deduped') : t('materials.imported')
      );
      setUrl('');
      setTags([]);
      onSuccess(material, deduped);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Transfer failed');
    } finally {
      setImporting(false);
    }
  }

  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!importing) handleImport();
      }}
    >
      <Label>{t('materials.import_url_label')}</Label>
      <div className="flex gap-2">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('materials.import_url_placeholder')}
          disabled={importing}
        />
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            disabled={importing}
            onClick={onCancel}
          >
            {t('materials.cancel')}
          </Button>
        )}
        <Button
          type="submit"
          className="shrink-0"
          disabled={importing || !url.trim()}
        >
          {importing ? <Loader2 className="size-4 animate-spin" /> : null}
          {importing ? t('materials.importing') : t('materials.import')}
        </Button>
      </div>
      <div className="grid gap-1.5">
        <Label>{t('materials.tags_label')}</Label>
        <TagPillsInput
          value={tags}
          onChange={setTags}
          suggestions={suggestions}
          id="import-tag-input"
        />
      </div>
    </form>
  );
}

/**
 * Upload panel — pills first, then pick files; picking files uploads
 * immediately with the current pills applied (design doc D-Tag1). Shares the
 * same shape as MaterialImportForm so the two panels feel identical.
 */
export function MaterialUploadForm({
  onSuccess,
  onCancel,
  accept = 'image/*,audio/*,video/*',
  suggestions = [],
  multiple = true,
}: {
  onSuccess: (outcome: UploadOutcome) => void;
  onCancel?: () => void;
  accept?: string;
  suggestions?: string[];
  multiple?: boolean;
}) {
  const t = useTranslations('admin');
  const [tags, setTags] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const outcome = await uploadMaterialFiles(Array.from(files), tags);
      if (outcome.results.length) {
        toast.success(
          t('materials.uploaded_count', { count: outcome.results.length })
        );
      }
      for (const f of outcome.failed) toast.error(`${f.filename}: ${f.error}`);
      setTags([]);
      onSuccess(outcome);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="grid gap-2">
      <div className="grid gap-1.5">
        <Label>{t('materials.tags_label')}</Label>
        <TagPillsInput
          value={tags}
          onChange={setTags}
          suggestions={suggestions}
          id="upload-tag-input"
        />
        <p className="text-muted-foreground text-xs">
          {t('materials.upload_tags_hint')}
        </p>
      </div>
      <div className="flex gap-2">
        <input
          ref={fileRef}
          type="file"
          multiple={multiple}
          accept={accept}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            disabled={uploading}
            onClick={onCancel}
          >
            {t('materials.cancel')}
          </Button>
        )}
        <Button
          type="button"
          className="shrink-0"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Upload className="size-4" />
          )}
          {uploading ? t('materials.uploading') : t('materials.pick_files')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Upload dialog — pills first, then pick files. The canonical entry from both
 * the /admin/materials page and the picker (where it nests on top).
 */
export function MaterialUploadDialog({
  open,
  onOpenChange,
  onSuccess,
  accept = 'image/*,audio/*,video/*',
  suggestions = [],
  multiple = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (outcome: UploadOutcome) => void;
  accept?: string;
  suggestions?: string[];
  multiple?: boolean;
}) {
  const t = useTranslations('admin');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('materials.upload_title')}</DialogTitle>
          <DialogDescription>
            {t('materials.upload_description')}
          </DialogDescription>
        </DialogHeader>
        <MaterialUploadForm
          accept={accept}
          suggestions={suggestions}
          multiple={multiple}
          onSuccess={(outcome) => {
            onOpenChange(false);
            onSuccess(outcome);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Transfer (URL import) dialog — the canonical entry from both the
 * /admin/materials page and the picker.
 */
export function MaterialImportDialog({
  open,
  onOpenChange,
  onSuccess,
  suggestions = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (material: MaterialItem, deduped: boolean) => void;
  suggestions?: string[];
}) {
  const t = useTranslations('admin');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('materials.import_title')}</DialogTitle>
          <DialogDescription>
            {t('materials.import_description')}
          </DialogDescription>
        </DialogHeader>
        <MaterialImportForm
          suggestions={suggestions}
          onSuccess={(material, deduped) => {
            onOpenChange(false);
            onSuccess(material, deduped);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Pill-style tag input: Enter or comma commits a pill, Backspace on an empty
 * input removes the last pill, each pill has its own X. Values are validated
 * against the SAME rule as the server (unicode letters/digits/_/-, ≤24 chars,
 * ≤8 pills) so illegal input never becomes a pill — the server stays the
 * final gate (design doc P3.2 D-Tag2 / R29).
 */
const TAG_PATTERN = /^[\p{L}\p{N}_-]+$/u;
const TAG_MAX_LEN = 24;
const TAG_MAX_COUNT = 8;

export function TagPillsInput({
  value,
  onChange,
  suggestions = [],
  id,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  id?: string;
}) {
  const t = useTranslations('admin');
  const [draft, setDraft] = useState('');
  const listId = id || 'material-tag-suggestions';

  function commit(raw: string) {
    const tag = raw.trim();
    if (!tag) return;
    if (
      tag.length > TAG_MAX_LEN ||
      !TAG_PATTERN.test(tag) ||
      value.includes(tag) ||
      value.length >= TAG_MAX_COUNT
    ) {
      toast.error(
        t('materials.tag_invalid', { tag: tag.slice(0, TAG_MAX_LEN) })
      );
      setDraft('');
      return;
    }
    onChange([...value, tag]);
    setDraft('');
  }

  return (
    <div className="border-input focus-within:ring-ring/50 flex min-h-8 flex-wrap items-center gap-1 rounded-md border px-1.5 py-1 text-sm focus-within:ring-[3px]">
      {value.map((tag) => (
        <span
          key={tag}
          className="bg-secondary text-secondary-foreground inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs"
        >
          {tag}
          <button
            type="button"
            className="hover:text-destructive shrink-0"
            onClick={() => onChange(value.filter((v) => v !== tag))}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        list={suggestions.length ? listId : undefined}
        onChange={(e) => {
          // Typing a comma commits the pill, mirroring Enter.
          const v = e.target.value;
          if (v.includes(',')) {
            for (const part of v.split(',')) commit(part);
            setDraft('');
          } else {
            setDraft(v);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        placeholder={value.length ? '' : t('materials.tag_input_placeholder')}
        className="placeholder:text-muted-foreground min-w-20 flex-1 bg-transparent outline-none"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions
            .filter((s) => !value.includes(s))
            .map((s) => (
              <option key={s} value={s} />
            ))}
        </datalist>
      )}
    </div>
  );
}

// Read display-only metadata (dimensions/duration) before upload. Failures
// resolve null — metadata never blocks the upload itself.
async function probeFileMeta(file: File): Promise<{
  durationSeconds?: number;
  width?: number;
  height?: number;
} | null> {
  const url = URL.createObjectURL(file);
  const cleanup = () => URL.revokeObjectURL(url);
  try {
    if (file.type.startsWith('image/')) {
      const img = new Image();
      img.src = url;
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
        setTimeout(resolve, 3000);
      });
      if (img.naturalWidth) {
        const meta = { width: img.naturalWidth, height: img.naturalHeight };
        cleanup();
        return meta;
      }
      cleanup();
      return null;
    }
    if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
      const el = document.createElement(
        file.type.startsWith('audio/') ? 'audio' : 'video'
      );
      el.preload = 'metadata';
      el.src = url;
      await new Promise<void>((resolve) => {
        el.onloadedmetadata = () => resolve();
        el.onerror = () => resolve();
        setTimeout(resolve, 5000);
      });
      const meta: {
        durationSeconds?: number;
        width?: number;
        height?: number;
      } = {};
      if (Number.isFinite(el.duration) && el.duration > 0) {
        meta.durationSeconds = el.duration;
      }
      const video = el as HTMLVideoElement;
      if (video.videoWidth) {
        meta.width = video.videoWidth;
        meta.height = video.videoHeight;
      }
      cleanup();
      return Object.keys(meta).length ? meta : null;
    }
  } catch {
    cleanup();
  }
  return null;
}

// Generate a WebP thumbnail client-side (Workers cannot run native image
// decoders — design doc Phase 5). Images decode directly; videos seek past
// the commonly-black first frame and capture. WebP keeps alpha; browsers
// that cannot encode it fall back to JPEG on white. Every failure path
// resolves null — a missing thumbnail degrades to current display, never
// blocks the upload (R37).
const THUMB_WIDTH = 480;
const THUMB_SEEK_SECONDS = 0.5;

async function generateThumb(file: File): Promise<Blob | null> {
  try {
    let source: ImageBitmap | HTMLVideoElement | null = null;
    let w = 0;
    let h = 0;

    if (file.type.startsWith('image/')) {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      w = bitmap.width;
      h = bitmap.height;
    } else if (file.type.startsWith('video/')) {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      video.src = url;
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(reject, 8000);
          video.onloadeddata = () => {
            // Seek past opening black frames; fall back to any valid mark.
            try {
              video.currentTime = Math.min(
                THUMB_SEEK_SECONDS,
                Math.max(0, (video.duration || 1) / 10)
              );
            } catch {
              resolve();
            }
            video.onseeked = () => {
              clearTimeout(timer);
              resolve();
            };
          };
          video.onerror = () => {
            clearTimeout(timer);
            reject(new Error('decode failed'));
          };
        });
        if (!video.videoWidth) return null;
        source = video;
        w = video.videoWidth;
        h = video.videoHeight;
      } finally {
        // Keep the object URL alive until the canvas draw below finishes,
        // then drop it.
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } else {
      return null; // audio — icon display, no thumbnail
    }

    if (!source || !w || !h) return null;
    const scale = Math.min(1, THUMB_WIDTH / w);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(
      source as CanvasImageSource,
      0,
      0,
      canvas.width,
      canvas.height
    );

    // WebP first (smaller + keeps alpha); browsers that cannot encode WebP
    // (Safari < 16.4) fall back to JPEG, which needs an opaque background.
    const toBlob = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, type, quality)
      );
    let blob = await toBlob('image/webp', 0.8);
    if (!blob || blob.size === 0 || blob.type !== 'image/webp') {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff'; // JPEG has no alpha channel
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blob = await toBlob('image/jpeg', 0.82);
    }
    if (source instanceof ImageBitmap) source.close();
    return blob && blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  const ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function MaterialThumb({
  item,
  className,
}: {
  item: Pick<MaterialItem, 'type' | 'url' | 'thumbUrl'>;
  className?: string;
}) {
  if (item.type === 'image') {
    // Thumbnail first; original only as fallback (transferred/legacy assets).
    return (
      <img
        src={item.thumbUrl || item.url}
        alt=""
        loading="lazy"
        className={className}
      />
    );
  }
  if (item.type === 'video') {
    // With a thumbnail, cards render a plain <img> — no per-card video
    // Range requests on list views.
    if (item.thumbUrl) {
      return (
        <img src={item.thumbUrl} alt="" loading="lazy" className={className} />
      );
    }
    return (
      <video
        src={`${item.url}#t=0.1`}
        preload="metadata"
        muted
        className={className}
      />
    );
  }
  return (
    <div className="bg-primary/10 text-primary flex size-16 items-center justify-center rounded-full">
      <Music className="size-7" />
    </div>
  );
}

const PICKER_PAGE_SIZE = 12;

export function MaterialPickerDialog({
  open,
  onOpenChange,
  kind,
  onSelected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Lock the dialog to one material type. */
  kind?: MaterialKind;
  onSelected: (material: MaterialItem) => void;
}) {
  const t = useTranslations('admin');
  const [items, setItems] = useState<MaterialItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<string>(kind || 'all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Nested dialogs on top of the picker — same canonical dialogs the
  // /admin/materials page opens for upload/transfer.
  const [uploadOpen, setUploadOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, typeFilter]);

  const refresh = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const data = await fetchMaterialsPage({
          page: p,
          pageSize: PICKER_PAGE_SIZE,
          type: kind || typeFilter,
          search: debouncedSearch,
        });
        setItems(data.items);
        setTotal(data.total);
        setAvailableTags(data.availableTags);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Failed');
      } finally {
        setLoading(false);
      }
    },
    [kind, typeFilter, debouncedSearch]
  );

  useEffect(() => {
    if (!open) return;
    setSelectedId(null);
    setPage(1);
    setUploadOpen(false);
    setImportOpen(false);
    refresh(1);
  }, [open, refresh]);

  function confirm() {
    const picked = items.find((m) => m.id === selectedId);
    if (!picked) return;
    onSelected(picked);
    onOpenChange(false);
  }

  const totalPages = Math.max(1, Math.ceil(total / PICKER_PAGE_SIZE));
  const accept = kind ? `${kind}/*` : 'image/*,audio/*,video/*';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('materials.picker_title')}</DialogTitle>
          <DialogDescription>
            {t('materials.picker_description')}
          </DialogDescription>
        </DialogHeader>

        {/* Row 1: type filter (or locked-type hint) + actions */}
        <div className="flex flex-wrap items-center gap-2">
          {kind ? (
            <Badge variant="secondary" className="gap-1">
              {kind === 'image' ? (
                <ImageIcon className="size-3" />
              ) : kind === 'audio' ? (
                <Music className="size-3" />
              ) : (
                <Video className="size-3" />
              )}
              {t(`materials.tab_${kind}`)}
            </Badge>
          ) : (
            <Tabs value={typeFilter} onValueChange={(v) => setTypeFilter(v)}>
              <TabsList>
                <TabsTrigger value="all">{t('materials.tab_all')}</TabsTrigger>
                <TabsTrigger value="image">
                  {t('materials.tab_image')}
                </TabsTrigger>
                <TabsTrigger value="audio">
                  {t('materials.tab_audio')}
                </TabsTrigger>
                <TabsTrigger value="video">
                  {t('materials.tab_video')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => setImportOpen(true)}
            >
              <Download className="size-3.5" />
              {t('materials.import')}
            </Button>
            <Button
              size="sm"
              className="shrink-0"
              onClick={() => setUploadOpen(true)}
            >
              <Upload className="size-3.5" />
              {t('materials.upload')}
            </Button>
          </div>
        </div>

        {/* Row 2: free-text search (also matches tag text) */}
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('materials.search_placeholder')}
        />

        <div className="min-h-40 flex-1 overflow-y-auto">
          {loading && items.length === 0 ? (
            <div className="text-muted-foreground flex h-40 items-center justify-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" />
              {t('materials.picker_loading')}
            </div>
          ) : items.length === 0 ? (
            <div className="text-muted-foreground flex h-40 items-center justify-center text-sm">
              {t('materials.picker_empty')}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {items.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`border-muted hover:border-muted-foreground/40 relative overflow-hidden rounded-lg border text-left transition-colors ${
                    selectedId === m.id
                      ? 'ring-primary border-primary ring-2'
                      : ''
                  }`}
                  onClick={() => setSelectedId(m.id)}
                  onDoubleClick={confirm}
                >
                  <div className="bg-muted relative flex h-24 items-center justify-center overflow-hidden">
                    <MaterialThumb
                      item={m}
                      className="size-full object-cover"
                    />
                    {m.type !== 'image' && (
                      <span className="text-muted-foreground absolute top-1 left-1">
                        {m.type === 'audio' ? (
                          <Music className="size-3.5" />
                        ) : (
                          <Video className="size-3.5" />
                        )}
                      </span>
                    )}
                    {m.durationSeconds ? (
                      <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 py-0.5 font-mono text-[10px] text-white">
                        {formatDuration(m.durationSeconds)}
                      </span>
                    ) : null}
                  </div>
                  <div className="bg-background flex items-center gap-1 px-1.5 py-1">
                    {m.type === 'image' && (
                      <ImageIcon className="text-muted-foreground size-3 shrink-0" />
                    )}
                    <span className="truncate text-xs" title={m.name}>
                      {m.name}
                    </span>
                  </div>
                  {m.tags.length > 0 && (
                    <div className="bg-background flex flex-wrap items-center gap-0.5 px-1.5 pb-1">
                      {m.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="border-muted-foreground/30 text-muted-foreground rounded border px-1 text-[9px] leading-4"
                        >
                          {tag}
                        </span>
                      ))}
                      {m.tags.length > 2 && (
                        <span className="text-muted-foreground text-[9px] leading-4">
                          +{m.tags.length - 2}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2">
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            {total > PICKER_PAGE_SIZE && (
              <>
                <span>
                  {t('materials.page_info', { page, total: totalPages })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => p - 1)}
                >
                  {t('materials.prev_page')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('materials.next_page')}
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('materials.cancel')}
            </Button>
            <Button disabled={!selectedId} onClick={confirm}>
              {t('materials.picker_confirm')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      {/* Nested on top of the picker — the same canonical dialogs the
          /admin/materials page opens. Closing them reveals the refreshed
          grid with the new material preselected. */}
      <MaterialUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        accept={accept}
        suggestions={availableTags}
        onSuccess={async (outcome) => {
          if (outcome.results.length) {
            setSelectedId(outcome.results[0].id);
          }
          setPage(1);
          await refresh(1);
        }}
      />
      <MaterialImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        suggestions={availableTags}
        onSuccess={async (material) => {
          setSelectedId(material.id);
          setPage(1);
          await refresh(1);
        }}
      />
    </Dialog>
  );
}
