'use client';

import { MediaInput } from '@/app/[locale]/admin/templates/[id]/editors/media-input';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { DescriptorField, JsonValue } from '@/lib/ai-model-config';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

import { fieldLabel } from './typed-fields';

export interface FieldProps {
  field: DescriptorField;
  isRequired?: boolean;
  value: JsonValue | undefined;
  onChange: (value: JsonValue | undefined) => void;
  disabled?: boolean;
}

/**
 * Single-URL media slot with an explicit source (doc §5.2 MediaSlotField):
 * the model field is one provider URL; the operator decides whether the value
 * is a fixed uploaded asset or delegated to a user input binding.
 */
export function MediaSlotField({
  field,
  value,
  onChange,
  disabled,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  const media = field.media;
  const kind = media?.kind || 'image';
  const isUserBinding =
    value !== undefined &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as Record<string, JsonValue>).source === 'user';

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">
        {fieldLabel(t, field.labelKey)}
        {isRequired && (
          <span aria-hidden className="text-destructive ml-0.5">
            *
          </span>
        )}
      </Label>
      <SourceToggle
        value={isUserBinding ? 'user' : 'fixed'}
        allowUser={field.allowedSources.includes('user')}
        onChange={(src) =>
          onChange(
            src === 'user' ? { source: 'user', inputId: 'photo' } : undefined
          )
        }
      />
      {isUserBinding ? (
        <p className="text-muted-foreground text-xs">
          {t('fields.bound_to_user_photo')}
        </p>
      ) : (
        <MediaInput
          kind={kind}
          value={typeof value === 'string' ? value : ''}
          onChange={(url) => onChange(url || undefined)}
        />
      )}
      {disabled && null}
    </div>
  );
}

/**
 * Ordered URL list (doc §5.2 MediaListField): mixed user binding + fixed
 * assets keep their order; serialized as a JSON array, never a joined string.
 */
export function MediaListField({
  field,
  value,
  onChange,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  const media = field.media;
  const kind = media?.kind || 'image';
  // Accept both the wire format ({source:'array', items:[…]}) and a raw array
  // (e.g. from JSON mode); emit the wire format on every change.
  const items: Array<string | { source: 'user'; inputId: string }> =
    Array.isArray(value)
      ? (value as Array<string | { source: 'user'; inputId: string }>)
      : value !== null &&
          typeof value === 'object' &&
          (value as Record<string, unknown>).source === 'array'
        ? (
            (value as { items: Array<Record<string, unknown>> }).items as any[]
          ).map((it) =>
            it.source === 'fixed' ? (it.value as string) : (it as any)
          )
        : [];

  function update(next: Array<string | { source: 'user'; inputId: string }>) {
    onChange(
      next.length === 0
        ? undefined
        : {
            source: 'array',
            items: next.map((it) =>
              typeof it === 'string' ? { source: 'fixed', value: it } : it
            ),
          }
    );
  }

  function move(idx: number, delta: -1 | 1) {
    const next = [...items];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    update(next);
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">
        {fieldLabel(t, field.labelKey)}
        {isRequired && (
          <span aria-hidden className="text-destructive ml-0.5">
            *
          </span>
        )}
      </Label>
      {items.map((item, idx) => {
        const isUser =
          typeof item === 'object' &&
          item !== null &&
          !Array.isArray(item) &&
          (item as Record<string, JsonValue>).source === 'user';
        const fixedUrl = typeof item === 'string' ? item : '';
        return (
          <div
            key={idx}
            className="flex items-start gap-1.5 rounded-lg border p-2"
          >
            <GripVertical className="text-muted-foreground mt-6 size-4 shrink-0 opacity-50" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <SourceToggle
                value={isUser ? 'user' : 'fixed'}
                allowUser={field.allowedSources.includes('user')}
                onChange={(src) => {
                  const next = [...items];
                  next[idx] =
                    src === 'user' ? { source: 'user', inputId: 'photo' } : '';
                  update(next);
                }}
              />
              {isUser ? (
                <p className="text-muted-foreground text-xs">
                  {t('fields.bound_to_user_photo')}
                </p>
              ) : (
                <MediaInput
                  kind={kind}
                  value={fixedUrl}
                  onChange={(url) => {
                    const next = [...items];
                    next[idx] = url;
                    update(next);
                  }}
                />
              )}
            </div>
            <div className="flex flex-col gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="size-6"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
              >
                ↑
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-6"
                disabled={idx === items.length - 1}
                onClick={() => move(idx, 1)}
              >
                ↓
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive size-6"
                onClick={() => update(items.filter((_, i) => i !== idx))}
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          </div>
        );
      })}
      <Button
        variant="outline"
        size="sm"
        onClick={() => update([...items, ''])}
      >
        <Plus className="size-3.5" />
        {t('fields.add_media_item')}
      </Button>
    </div>
  );
}

/** fixed / user source selection for one media field (doc §5.3.2). */
function SourceToggle({
  value,
  allowUser,
  onChange,
}: {
  value: 'fixed' | 'user';
  allowUser: boolean;
  onChange: (src: 'fixed' | 'user') => void;
}) {
  const t = useTranslations('admin');
  const options: Array<'fixed' | 'user'> = ['fixed'];
  if (allowUser) options.push('user');
  if (options.length === 1) return null;
  return (
    <div className="border-muted inline-flex overflow-hidden rounded-md border">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          className={`px-2 py-0.5 text-xs ${
            value === opt
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent'
          }`}
          onClick={() => onChange(opt)}
        >
          {opt === 'fixed' ? t('fields.src_fixed') : t('fields.src_user')}
        </button>
      ))}
    </div>
  );
}
