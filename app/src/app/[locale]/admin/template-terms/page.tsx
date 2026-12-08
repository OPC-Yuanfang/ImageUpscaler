'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { formatDateTime } from '@/lib/time';
import { DataTable, type Column } from '@/components/data-table';
import { RequiredLabel } from '@/components/required-label';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Term {
  id: string;
  slug: string;
  type: string;
  label: string;
  description: string | null;
  status: string;
  sort: number;
  createdAt: string;
}

const PAGE_SIZE = 20;
const TYPE_TABS = ['all', 'template_category', 'template_tag'] as const;
type TypeTab = (typeof TYPE_TABS)[number];

const emptyForm = {
  slug: '',
  type: 'template_category',
  label: '',
  description: '',
  sort: 0,
};

export default function TemplateTermsPage() {
  const t = useTranslations('admin');
  const [terms, setTerms] = useState<Term[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<TypeTab>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [editingTerm, setEditingTerm] = useState<Term | null>(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [deletingTerm, setDeletingTerm] = useState<Term | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, tab]);

  const fetchTerms = useCallback(
    (p: number) => {
      const params = new URLSearchParams({
        page: String(p),
        pageSize: String(PAGE_SIZE),
      });
      if (tab !== 'all') params.set('type', tab);
      if (debouncedSearch) params.set('search', debouncedSearch);
      fetch(`/api/admin/template-terms?${params}`)
        .then((r) => r.json())
        .then((res) => {
          if (res.code === 0) {
            setTerms(res.data.items);
            setTotal(res.data.total);
          }
        });
    },
    [tab, debouncedSearch]
  );

  useEffect(() => {
    fetchTerms(page);
  }, [page, fetchTerms]);

  async function handleCreate() {
    if (!form.slug.trim() || !form.label.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/template-terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('template_terms.created'));
        setCreateOpen(false);
        setForm(emptyForm);
        fetchTerms(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  function openEdit(term: Term) {
    setEditForm({
      slug: term.slug,
      type: term.type,
      label: term.label,
      description: term.description || '',
      sort: term.sort,
    });
    setEditingTerm(term);
  }

  async function handleEdit() {
    if (!editingTerm || !editForm.slug.trim() || !editForm.label.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/template-terms', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editingTerm.id, ...editForm }),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('template_terms.updated'));
        setEditingTerm(null);
        fetchTerms(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deletingTerm) return;
    try {
      const res = await fetch(
        `/api/admin/template-terms?id=${deletingTerm.id}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('template_terms.deleted'));
        setDeletingTerm(null);
        fetchTerms(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    }
  }

  const typeLabel = (type: string) =>
    type === 'template_tag'
      ? t('template_terms.type_tag')
      : t('template_terms.type_category');

  const columns: Column<Term>[] = [
    {
      header: t('template_terms.slug_col'),
      cell: (term) => <span className="font-mono text-sm">{term.slug}</span>,
    },
    {
      header: t('template_terms.label_col'),
      cell: (term) => <span className="font-medium">{term.label}</span>,
    },
    {
      header: t('template_terms.type_col'),
      cell: (term) => <Badge variant="secondary">{typeLabel(term.type)}</Badge>,
    },
    {
      header: t('template_terms.status_col'),
      cell: (term) => (
        <Badge variant={term.status === 'active' ? 'default' : 'outline'}>
          {term.status}
        </Badge>
      ),
    },
    {
      header: t('template_terms.sort_col'),
      cell: (term) => <span className="font-mono text-sm">{term.sort}</span>,
    },
    {
      header: t('template_terms.created_at'),
      cell: (term) => (
        <span className="text-muted-foreground text-sm">
          {formatDateTime(term.createdAt)}
        </span>
      ),
    },
    {
      header: t('template_terms.actions_col'),
      className: 'w-[80px]',
      cell: (term) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => openEdit(term)}
          >
            <Pencil className="size-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setDeletingTerm(term)}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      ),
    },
  ];

  function renderForm(
    values: typeof emptyForm,
    onChange: (v: typeof emptyForm) => void
  ) {
    return (
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <RequiredLabel>{t('template_terms.slug_field')}</RequiredLabel>
          <Input
            value={values.slug}
            onChange={(e) => onChange({ ...values, slug: e.target.value })}
            placeholder="dance-action"
          />
        </div>
        <div className="space-y-2">
          <RequiredLabel>{t('template_terms.label_field')}</RequiredLabel>
          <Input
            value={values.label}
            onChange={(e) => onChange({ ...values, label: e.target.value })}
            placeholder="Dance & Action"
          />
        </div>
        <div className="space-y-2">
          <RequiredLabel>{t('template_terms.type_field')}</RequiredLabel>
          <div className="flex gap-2">
            {(['template_category', 'template_tag'] as const).map((type) => (
              <Button
                key={type}
                type="button"
                size="sm"
                variant={values.type === type ? 'default' : 'outline'}
                onClick={() => onChange({ ...values, type })}
              >
                {typeLabel(type)}
              </Button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Label>{t('template_terms.description_field')}</Label>
          <Input
            value={values.description}
            onChange={(e) =>
              onChange({ ...values, description: e.target.value })
            }
          />
        </div>
        <div className="space-y-2">
          <Label>{t('template_terms.sort_field')}</Label>
          <Input
            type="number"
            value={values.sort}
            onChange={(e) =>
              onChange({ ...values, sort: Number(e.target.value) })
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('template_terms.title')}</h1>
          <p className="text-muted-foreground">
            {t('template_terms.description')}
          </p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger className="bg-primary text-primary-foreground hover:bg-primary/80 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors">
            <Plus className="size-4" />
            {t('template_terms.create')}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('template_terms.create_title')}</DialogTitle>
              <DialogDescription>
                {t('template_terms.create_description')}
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleCreate();
              }}
            >
              {renderForm(form, setForm)}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                >
                  {t('template_terms.cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                  {t('template_terms.save')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex gap-2">
        {TYPE_TABS.map((item) => (
          <Button
            key={item}
            variant={tab === item ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab(item)}
          >
            {item === 'all' ? t('template_terms.tab_all') : typeLabel(item)}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={terms}
            total={total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            rowKey={(term) => term.id}
            emptyText={t('template_terms.no_data')}
            search={search}
            onSearchChange={setSearch}
            onRefresh={() => fetchTerms(page)}
          />
        </CardContent>
      </Card>

      <Dialog
        open={!!editingTerm}
        onOpenChange={(v) => !v && setEditingTerm(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('template_terms.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('template_terms.edit_description')}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              handleEdit();
            }}
          >
            {renderForm(editForm, setEditForm)}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingTerm(null)}
              >
                {t('template_terms.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {t('template_terms.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deletingTerm}
        onOpenChange={(v) => !v && setDeletingTerm(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('template_terms.delete_title')}</DialogTitle>
            <DialogDescription>
              {t('template_terms.delete_confirm')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingTerm(null)}>
              {t('template_terms.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              {t('template_terms.confirm_delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
