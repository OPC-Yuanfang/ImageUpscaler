'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { MediaInput } from './media-input';
import type { SampleItem } from './sample-types';

const SAMPLE_TYPES = ['image', 'video'] as const;
const SAMPLE_KINDS = ['concept', 'sample'] as const;

export function SamplesEditor({
  value,
  onChange,
}: {
  value: SampleItem[];
  onChange: (next: SampleItem[]) => void;
}) {
  const t = useTranslations('admin');

  function update(idx: number, patch: Partial<SampleItem>) {
    onChange(
      value.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  }

  function move(idx: number, delta: -1 | 1) {
    const next = [...value];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  }

  return (
    <div className="space-y-3">
      {value.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {t('templates.samples_empty')}
        </p>
      )}
      {value.map((sample, idx) => (
        <div key={idx} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Badge variant="secondary">
              {t(`templates.sample_type_${sample.type}`)}
            </Badge>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
              >
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={idx === value.length - 1}
                onClick={() => move(idx, 1)}
              >
                <ArrowDown className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive size-7"
                onClick={() => onChange(value.filter((_, i) => i !== idx))}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>
          <MediaInput
            kind={sample.type}
            value={sample.url}
            onChange={(url) => update(idx, { url })}
          />
          <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
            <Select
              value={sample.type}
              onValueChange={(v) =>
                update(idx, { type: (v ?? sample.type) as SampleItem['type'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SAMPLE_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {t(`templates.sample_type_${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={sample.kind}
              onValueChange={(v) =>
                update(idx, { kind: (v ?? sample.kind) as SampleItem['kind'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SAMPLE_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {t(`templates.kind_${kind}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Input
            value={sample.caption || ''}
            placeholder={t('templates.sample_caption')}
            onChange={(e) => update(idx, { caption: e.target.value })}
          />
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          onChange([
            ...value,
            { type: 'image', url: '', kind: 'concept', caption: '' },
          ])
        }
      >
        <Plus className="size-4" />
        {t('templates.add_sample')}
      </Button>
    </div>
  );
}
