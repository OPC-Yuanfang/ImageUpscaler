'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { AI_MODEL_PROVIDERS } from '@/modules/templates/validation';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import { SpecEditor } from './spec-editor';

interface AiModelRow {
  id: string;
  provider: string;
  capability: string;
  displayName: string;
  status: string;
  notes: string | null;
  spec: string | null;
  updatedAt: string;
}

const PAGE_SIZE = 50;
const STATUS_OPTIONS = ['active', 'disabled', 'deprecated'] as const;

const CAPABILITIES = [
  'text2image',
  'text2video',
  'image2video',
  'reference2video',
  'motion_control',
  'image_edit',
  'video_edit',
  'audio',
  'lipsync',
] as const;

const emptyForm = {
  id: '',
  provider: 'fal',
  capability: 'image2video',
  displayName: '',
  status: 'active' as (typeof STATUS_OPTIONS)[number],
  notes: '',
  spec: '',
};

export default function AiModelsPage() {
  const t = useTranslations('admin');
  const [models, setModels] = useState<AiModelRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [editingModel, setEditingModel] = useState<AiModelRow | null>(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [deletingModel, setDeletingModel] = useState<AiModelRow | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const fetchModels = useCallback(
    (p: number) => {
      const params = new URLSearchParams({
        page: String(p),
        pageSize: String(PAGE_SIZE),
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      fetch(`/api/admin/ai-models?${params}`)
        .then((r) => r.json())
        .then((res) => {
          if (res.code === 0) {
            setModels(res.data.items);
            setTotal(res.data.total);
          }
        });
    },
    [debouncedSearch]
  );

  useEffect(() => {
    fetchModels(page);
  }, [page, fetchModels]);

  async function handleCreate() {
    if (!form.id.trim() || !form.displayName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          notes: form.notes || null,
          spec: form.spec || null,
        }),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('ai_models.created'));
        setCreateOpen(false);
        setForm(emptyForm);
        fetchModels(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  function openEdit(model: AiModelRow) {
    setEditForm({
      id: model.id,
      provider: model.provider,
      capability: model.capability,
      displayName: model.displayName,
      status: (STATUS_OPTIONS as readonly string[]).includes(model.status)
        ? (model.status as (typeof STATUS_OPTIONS)[number])
        : 'active',
      notes: model.notes || '',
      spec: model.spec || '',
    });
    setEditingModel(model);
  }

  async function handleEdit() {
    if (!editingModel || !editForm.displayName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ai-models', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingModel.id,
          provider: editForm.provider,
          capability: editForm.capability,
          displayName: editForm.displayName,
          status: editForm.status,
          notes: editForm.notes || null,
          spec: editForm.spec || null,
        }),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('ai_models.updated'));
        setEditingModel(null);
        fetchModels(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deletingModel) return;
    try {
      const res = await fetch(
        `/api/admin/ai-models?id=${encodeURIComponent(deletingModel.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('ai_models.deleted'));
        setDeletingModel(null);
        fetchModels(page);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    }
  }

  const statusVariant = (status: string) =>
    status === 'active'
      ? 'default'
      : status === 'disabled'
        ? 'destructive'
        : 'outline';

  const columns: Column<AiModelRow>[] = [
    {
      header: t('ai_models.id_col'),
      cell: (model) => <span className="font-mono text-xs">{model.id}</span>,
    },
    {
      header: t('ai_models.provider_col'),
      cell: (model) => <Badge variant="secondary">{model.provider}</Badge>,
    },
    {
      header: t('ai_models.capability_col'),
      cell: (model) => (
        <span className="font-mono text-xs">{model.capability}</span>
      ),
    },
    {
      header: t('ai_models.display_name_col'),
      cell: (model) => <span className="font-medium">{model.displayName}</span>,
    },
    {
      header: t('ai_models.status_col'),
      cell: (model) => (
        <Badge variant={statusVariant(model.status)}>{model.status}</Badge>
      ),
    },
    {
      header: t('ai_models.notes_col'),
      cell: (model) => (
        <span className="text-muted-foreground block max-w-[220px] truncate text-sm">
          {model.notes || '—'}
        </span>
      ),
    },
    {
      header: t('ai_models.updated_at_col'),
      cell: (model) => (
        <span className="text-muted-foreground text-sm">
          {formatDateTime(model.updatedAt)}
        </span>
      ),
    },
    {
      header: t('ai_models.actions_col'),
      className: 'w-[80px]',
      cell: (model) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => openEdit(model)}
          >
            <Pencil className="size-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setDeletingModel(model)}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      ),
    },
  ];

  function renderForm(
    values: typeof emptyForm,
    onChange: (v: typeof emptyForm) => void,
    isEdit: boolean
  ) {
    return (
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <RequiredLabel>{t('ai_models.id_field')}</RequiredLabel>
          <Input
            value={values.id}
            disabled={isEdit}
            onChange={(e) => onChange({ ...values, id: e.target.value })}
            placeholder={
              values.provider === 'kie'
                ? 'google/nano-banana'
                : 'fal-ai/kling-2.5/...'
            }
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <RequiredLabel>{t('ai_models.provider_field')}</RequiredLabel>
            <Select
              value={values.provider}
              disabled={isEdit}
              onValueChange={(v) =>
                onChange({ ...values, provider: v ?? values.provider })
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {((AI_MODEL_PROVIDERS as readonly string[]).includes(
                  values.provider
                )
                  ? AI_MODEL_PROVIDERS
                  : [...AI_MODEL_PROVIDERS, values.provider]
                ).map((provider) => (
                  <SelectItem key={provider} value={provider}>
                    {provider}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <RequiredLabel>{t('ai_models.capability_field')}</RequiredLabel>
            <Select
              value={values.capability}
              onValueChange={(v) =>
                onChange({ ...values, capability: v ?? values.capability })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CAPABILITIES.map((capability) => (
                  <SelectItem key={capability} value={capability}>
                    {capability}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <RequiredLabel>{t('ai_models.display_name_field')}</RequiredLabel>
          <Input
            value={values.displayName}
            onChange={(e) =>
              onChange({ ...values, displayName: e.target.value })
            }
          />
        </div>
        <div className="space-y-2">
          <RequiredLabel>{t('ai_models.status_field')}</RequiredLabel>
          <Select
            value={values.status}
            onValueChange={(v) =>
              onChange({
                ...values,
                status: (v as (typeof STATUS_OPTIONS)[number]) ?? values.status,
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((status) => (
                <SelectItem key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <SpecEditor
          value={values.spec || ''}
          onChange={(v) => onChange({ ...values, spec: v })}
          endpointId={values.id}
          provider={values.provider}
          onModelIdSuggest={
            isEdit ? undefined : (id) => onChange({ ...values, id })
          }
        />

        <div className="space-y-2">
          <Label>{t('ai_models.notes_field')}</Label>
          <Textarea
            rows={3}
            value={values.notes}
            onChange={(e) => onChange({ ...values, notes: e.target.value })}
            placeholder={t('ai_models.notes_placeholder')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('ai_models.title')}</h1>
          <p className="text-muted-foreground">{t('ai_models.description')}</p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger className="bg-primary text-primary-foreground hover:bg-primary/80 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors">
            <Plus className="size-4" />
            {t('ai_models.create')}
          </DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100vw-2rem)] overflow-x-hidden overflow-y-auto sm:w-[32rem]">
            <DialogHeader>
              <DialogTitle>{t('ai_models.create_title')}</DialogTitle>
              <DialogDescription>
                {t('ai_models.create_description')}
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleCreate();
              }}
            >
              {renderForm(form, setForm, false)}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                >
                  {t('ai_models.cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                  {t('ai_models.save')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={models}
            total={total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            rowKey={(model) => model.id}
            emptyText={t('ai_models.no_data')}
            search={search}
            onSearchChange={setSearch}
            onRefresh={() => fetchModels(page)}
          />
        </CardContent>
      </Card>

      <Dialog
        open={!!editingModel}
        onOpenChange={(v) => !v && setEditingModel(null)}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100vw-2rem)] overflow-x-hidden overflow-y-auto sm:w-[32rem]">
          <DialogHeader>
            <DialogTitle>{t('ai_models.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('ai_models.edit_description')}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              handleEdit();
            }}
          >
            {renderForm(editForm, setEditForm, true)}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingModel(null)}
              >
                {t('ai_models.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {t('ai_models.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deletingModel}
        onOpenChange={(v) => !v && setDeletingModel(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('ai_models.delete_title')}</DialogTitle>
            <DialogDescription>
              {t('ai_models.delete_confirm', {
                id: deletingModel?.id || '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingModel(null)}>
              {t('ai_models.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              {t('ai_models.confirm_delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
