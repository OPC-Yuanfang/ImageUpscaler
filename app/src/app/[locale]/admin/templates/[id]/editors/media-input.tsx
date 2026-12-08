'use client';

import { useState } from 'react';
import { FolderOpen, Maximize2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import {
  MaterialPickerDialog,
  type MaterialItem,
} from '@/components/admin/material-picker';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Media field for template showcase assets. The material library is the single
 * media entry point: local upload and URL transfer live inside the picker, so
 * this input only selects from (and stores) material-library URLs. The stored
 * value stays a plain URL string — legacy `templates/…` values keep rendering.
 * `kind` gates the picker's type filter.
 */
export function MediaInput({
  value,
  onChange,
  kind,
}: {
  value: string;
  onChange: (url: string) => void;
  kind: 'image' | 'video' | 'audio';
}) {
  const t = useTranslations('admin');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  function handleSelected(m: MaterialItem) {
    onChange(m.url);
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <div
          className={cn(
            // w-0 is load-bearing: with a definite width of 0 the box stops
            // contributing its nowrap-text min-content to ancestor grid-track
            // intrinsic sizing (min-w-0 alone does not do that), so long URLs
            // can never blow the field out of its card column. flex-1 still
            // stretches it to fill the row; the inner span truncates.
            'border-muted bg-muted/40 flex h-9 w-0 min-w-0 flex-1 items-center rounded-md border px-2 font-mono text-xs'
          )}
          title={value}
        >
          <span className={cn('truncate', !value && 'text-muted-foreground')}>
            {value || t('templates.media_empty_hint')}
          </span>
        </div>
        {value &&
          (kind === 'audio' ? (
            <div className="bg-muted text-muted-foreground flex size-12 shrink-0 items-center justify-center rounded border text-lg">
              ♪
            </div>
          ) : (
            <button
              type="button"
              title={t('templates.media_zoom')}
              className="group bg-muted relative size-12 shrink-0 overflow-hidden rounded border"
              onClick={() => setPreviewOpen(true)}
            >
              {kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={value} alt="" className="size-full object-cover" />
              ) : (
                <video
                  src={value}
                  muted
                  preload="metadata"
                  className="size-full object-cover"
                />
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                <Maximize2 className="size-4 text-white" />
              </span>
            </button>
          ))}
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => setPickerOpen(true)}
        >
          <FolderOpen className="size-3.5" />
          {t('templates.media_pick_library')}
        </Button>
        {value && (
          <Button
            variant="ghost"
            size="icon"
            className="text-destructive size-7 shrink-0"
            onClick={() => onChange('')}
          >
            <X className="size-3.5" />
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {t('templates.media_library_hint')}
      </p>

      <MaterialPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind={kind}
        onSelected={handleSelected}
      />

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-fit border-none bg-transparent p-2 shadow-none sm:max-w-fit [&>button]:rounded-full [&>button]:bg-black/60 [&>button]:p-1">
          <DialogTitle className="sr-only">
            {t('templates.media_zoom')}
          </DialogTitle>
          <DialogDescription className="sr-only">{value}</DialogDescription>
          {kind === 'image' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt=""
              className="max-h-[80vh] max-w-[85vw] rounded object-contain"
            />
          ) : (
            <video
              src={value}
              controls
              autoPlay
              className="max-h-[80vh] max-w-[85vw] rounded"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
