'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, UploadCloud } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useRouter } from '@/core/i18n/navigation';
import { formatDateTime } from '@/lib/time';
import { DataTable, type Column } from '@/components/data-table';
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

interface TemplateRow {
  id: string;
  slug: string;
  name: string;
  coverUrl: string | null;
  status: string;
  creditCost: number;
  usageCount: number;
  updatedAt: string;
}

const PAGE_SIZE = 20;
const TABS = ['all', 'draft', 'published', 'archived'] as const;
type Tab = (typeof TABS)[number];

export default function TemplatesPage() {
  const t = useTranslations('admin');
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [deleting, setDeleting] = useState<TemplateRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, tab]);

  const fetchTemplates = useCallback(
    (p: number) => {
      const params = new URLSearchParams({
        page: String(p),
        pageSize: String(PAGE_SIZE),
        status: tab,
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      fetch(`/api/admin/templates?${params}`)
        .then((r) => r.json())
        .then((res) => {
          if (res.code === 0) {
            setTemplates(res.data.items);
            setTotal(res.data.total);
          }
        });
    },
    [tab, debouncedSearch]
  );

  useEffect(() => {
    fetchTemplates(page);
  }, [page, fetchTemplates]);

  async function togglePublish(row: TemplateRow) {
    setBusy(true);
    try {
      const published = row.status === 'published';
      const res = await fetch(`/api/admin/templates/${row.id}/publish`, {
        method: published ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: published ? undefined : JSON.stringify({}),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(
          published ? t('templates.unpublished') : t('templates.published')
        );
        fetchTemplates(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    try {
      const res = await fetch(`/api/admin/templates/${deleting.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('templates.deleted'));
        setDeleting(null);
        fetchTemplates(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    }
  }

  const statusVariant = (status: string) =>
    status === 'published'
      ? 'default'
      : status === 'draft'
        ? 'secondary'
        : 'outline';

  const columns: Column<TemplateRow>[] = [
    {
      header: t('templates.cover_col'),
      cell: (row) =>
        row.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.coverUrl}
            alt={row.name}
            className="h-10 w-8 rounded object-cover"
          />
        ) : (
          <div className="bg-muted h-10 w-8 rounded" />
        ),
    },
    {
      header: t('templates.name_col'),
      cell: (row) => (
        <div className="min-w-0">
          <div className="font-medium">{row.name}</div>
          <div className="text-muted-foreground font-mono text-xs">
            {row.slug}
          </div>
        </div>
      ),
    },
    {
      header: t('templates.status_col'),
      cell: (row) => (
        <Badge variant={statusVariant(row.status)}>{row.status}</Badge>
      ),
    },
    {
      header: t('templates.credit_cost_col'),
      cell: (row) => (
        <span className="font-mono text-sm">{row.creditCost}</span>
      ),
    },
    {
      header: t('templates.usage_col'),
      cell: (row) => (
        <span className="font-mono text-sm">{row.usageCount}</span>
      ),
    },
    {
      header: t('templates.updated_at_col'),
      cell: (row) => (
        <span className="text-muted-foreground text-sm">
          {formatDateTime(row.updatedAt)}
        </span>
      ),
    },
    {
      header: t('templates.actions_col'),
      className: 'w-[120px]',
      cell: (row) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title={t('templates.edit')}
            onClick={() => router.push(`/admin/templates/${row.id}`)}
          >
            <Pencil className="size-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title={
              row.status === 'published'
                ? t('templates.unpublish')
                : t('templates.publish')
            }
            disabled={busy || row.status === 'archived'}
            onClick={() => togglePublish(row)}
          >
            <UploadCloud className="size-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setDeleting(row)}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('templates.title')}</h1>
          <p className="text-muted-foreground">{t('templates.description')}</p>
        </div>
        <Button onClick={() => router.push('/admin/templates/new')}>
          <Plus className="size-4" />
          {t('templates.create')}
        </Button>
      </div>

      <div className="flex gap-2">
        {TABS.map((item) => (
          <Button
            key={item}
            variant={tab === item ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab(item)}
          >
            {t(`templates.tab_${item}`)}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={templates}
            total={total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            rowKey={(row) => row.id}
            emptyText={t('templates.no_data')}
            search={search}
            onSearchChange={setSearch}
            onRefresh={() => fetchTemplates(page)}
          />
        </CardContent>
      </Card>

      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('templates.delete_title')}</DialogTitle>
            <DialogDescription>
              {t('templates.delete_confirm', {
                name: deleting?.name || '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t('templates.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              {t('templates.confirm_delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
