'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Download,
  Image as ImageIcon,
  Music,
  Pencil,
  Search,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { formatDateTime } from '@/lib/time';
import {
  fetchMaterialsPage,
  formatBytes,
  formatDuration,
  MaterialImportDialog,
  MaterialThumb,
  MaterialUploadDialog,
  TagPillsInput,
  type MaterialItem,
} from '@/components/admin/material-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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

type TypeFilter = 'all' | 'image' | 'audio' | 'video';

const PAGE_SIZE = 24;

export default function MaterialsPage() {
  const t = useTranslations('admin');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [storageConfigured, setStorageConfigured] = useState(true);

  // Canonical upload/transfer dialogs — the same components the picker nests.
  const [uploadOpen, setUploadOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [previewing, setPreviewing] = useState<MaterialItem | null>(null);

  const [editing, setEditing] = useState<MaterialItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<MaterialItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, typeFilter]);

  const fetchMaterials = useCallback(
    (p: number) => {
      fetchMaterialsPage({
        page: p,
        pageSize: PAGE_SIZE,
        type: typeFilter,
        search: debouncedSearch,
      })
        .then((data) => {
          setMaterials(data.items);
          setTotal(data.total);
          setAvailableTags(data.availableTags);
          setStorageConfigured(data.storageConfigured);
        })
        .catch((e) => {
          toast.error(e instanceof Error ? e.message : 'Failed');
        });
    },
    [typeFilter, debouncedSearch]
  );

  useEffect(() => {
    fetchMaterials(page);
  }, [page, fetchMaterials]);

  async function handleCopyUrl(item: MaterialItem) {
    try {
      await navigator.clipboard.writeText(item.url);
      toast.success(t('materials.url_copied'));
    } catch {
      toast.error(t('materials.copy_failed'));
    }
  }

  async function handleEdit() {
    if (!editing || !editName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/materials', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editing.id,
          name: editName,
          tags: editTags,
        }),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('materials.updated'));
        setEditing(null);
        fetchMaterials(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    try {
      const res = await fetch(`/api/admin/materials?id=${deleting.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('materials.deleted'));
        setDeleting(null);
        fetchMaterials(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const typeIcon = (type: MaterialItem['type']) =>
    type === 'image' ? (
      <ImageIcon className="size-5" />
    ) : type === 'audio' ? (
      <Music className="size-5" />
    ) : (
      <Video className="size-5" />
    );

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('materials.title')}</h1>
          <p className="text-muted-foreground">{t('materials.description')}</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setImportOpen(true)}
            disabled={!storageConfigured}
          >
            <Download className="size-4" />
            {t('materials.import')}
          </Button>
          <Button
            onClick={() => setUploadOpen(true)}
            disabled={!storageConfigured}
          >
            <Upload className="size-4" />
            {t('materials.upload')}
          </Button>
        </div>
      </div>

      {!storageConfigured && (
        <Card>
          <CardContent className="text-destructive text-sm">
            {t('materials.storage_not_configured')}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={typeFilter}
          onValueChange={(v) => setTypeFilter(v as TypeFilter)}
        >
          <TabsList>
            <TabsTrigger value="all">{t('materials.tab_all')}</TabsTrigger>
            <TabsTrigger value="image">{t('materials.tab_image')}</TabsTrigger>
            <TabsTrigger value="audio">{t('materials.tab_audio')}</TabsTrigger>
            <TabsTrigger value="video">{t('materials.tab_video')}</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-xs">
          <Search className="text-muted-foreground absolute top-1/2 left-2 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('materials.search_placeholder')}
            className="pl-8"
          />
        </div>
      </div>

      {materials.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground flex h-40 items-center justify-center text-sm">
            {t('materials.no_data')}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {materials.map((m) => (
            <Card key={m.id} className="overflow-hidden">
              <button
                type="button"
                title={t('materials.preview')}
                className="bg-muted group relative flex h-32 w-full items-center justify-center overflow-hidden"
                onClick={() => setPreviewing(m)}
              >
                <MaterialThumb item={m} className="size-full object-cover" />
                {m.durationSeconds ? (
                  <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-xs text-white">
                    {formatDuration(m.durationSeconds)}
                  </span>
                ) : null}
              </button>
              <CardContent className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={m.name}>
                      {m.name}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatBytes(m.size)}
                      {m.width ? ` · ${m.width}×${m.height}` : ''}
                    </p>
                  </div>
                  <Badge variant="secondary" className="gap-1">
                    {typeIcon(m.type)}
                    {m.type}
                  </Badge>
                </div>
                <p className="text-muted-foreground text-xs">
                  {formatDateTime(m.createdAt)}
                </p>
                {m.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {m.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="outline"
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={t('materials.copy_url')}
                    onClick={() => handleCopyUrl(m)}
                  >
                    <Copy className="size-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={t('materials.edit')}
                    onClick={() => {
                      setEditName(m.name);
                      setEditTags(m.tags);
                      setEditing(m);
                    }}
                  >
                    <Pencil className="size-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={t('materials.delete')}
                    onClick={() => setDeleting(m)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-muted-foreground text-sm">
            {t('materials.page_info', { page, total: totalPages })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t('materials.prev_page')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('materials.next_page')}
          </Button>
        </div>
      )}

      {/* ── Preview: large image / audio player / video player ── */}
      <Dialog
        open={!!previewing}
        onOpenChange={(v) => !v && setPreviewing(null)}
      >
        <DialogContent className="max-w-fit border-none bg-transparent p-2 shadow-none sm:max-w-fit [&>button]:rounded-full [&>button]:bg-black/60 [&>button]:p-1">
          <DialogTitle className="sr-only">
            {previewing?.name || t('materials.preview')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {previewing?.name}
          </DialogDescription>
          {previewing?.type === 'image' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewing.url}
              alt={previewing.name}
              className="max-h-[80vh] max-w-[85vw] rounded object-contain"
            />
          ) : previewing?.type === 'video' ? (
            <video
              src={previewing.url}
              controls
              autoPlay
              className="max-h-[80vh] max-w-[85vw] rounded"
            />
          ) : previewing?.type === 'audio' ? (
            <div className="bg-background w-[420px] max-w-[85vw] space-y-4 rounded-lg p-6 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-full">
                  <Music className="size-6" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {previewing.name}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {formatDuration(previewing.durationSeconds) || '—'}
                  </p>
                </div>
              </div>
              <audio
                src={previewing.url}
                controls
                autoPlay
                className="w-full"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ── Upload / transfer dialogs — the same canonical components the
          picker nests on top of itself ── */}
      <MaterialUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        suggestions={availableTags}
        onSuccess={() => fetchMaterials(page)}
      />
      <MaterialImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        suggestions={availableTags}
        onSuccess={() => fetchMaterials(page)}
      />

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('materials.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('materials.edit_description')}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              handleEdit();
            }}
          >
            <div className="space-y-2">
              <Label>{t('materials.name_label')}</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder={t('materials.name_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('materials.tags_label')}</Label>
              {/* Same pill input as upload/transfer — one tag-entry UX. */}
              <TagPillsInput
                value={editTags}
                onChange={setEditTags}
                suggestions={availableTags}
                id="edit-tag-input"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                {t('materials.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {t('materials.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('materials.delete_title')}</DialogTitle>
            <DialogDescription>
              {t('materials.delete_confirm', { name: deleting?.name || '' })}
              <br />
              <span className="text-destructive">
                {t('materials.delete_warning')}
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t('materials.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              {t('materials.confirm_delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
