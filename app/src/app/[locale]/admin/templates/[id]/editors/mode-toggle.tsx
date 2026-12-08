'use client';

import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

export type SectionMode = 'visual' | 'json';

/**
 * Small segmented control switching a config section between the structured
 * editor and the raw JSON fallback. Mode switching itself (and the
 * parse/serialize dance) is owned by the page so save always reads one source
 * of truth.
 */
export function ModeToggle({
  value,
  onChange,
}: {
  value: SectionMode;
  onChange: (mode: SectionMode) => void;
}) {
  const t = useTranslations('admin');
  return (
    <div className="border-muted inline-flex overflow-hidden rounded-md border">
      {(['visual', 'json'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className={cn(
            'px-2.5 py-1 text-xs font-medium transition-colors',
            value === mode
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
          )}
          onClick={() => onChange(mode)}
        >
          {t(`templates.mode_${mode}`)}
        </button>
      ))}
    </div>
  );
}

/** Inline error text for a lint issue, rendered under a field. */
export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-destructive text-xs">{message}</p>;
}

/**
 * Entry to the JSON escape hatch for the simplified config sections: a muted
 * "Advanced" link in visual mode, an underlined "back to editor" link in JSON
 * mode. Wire-format JSON stays hidden unless asked for (doc §5.0).
 */
export function AdvancedToggle({
  mode,
  onSwitch,
}: {
  mode: SectionMode;
  onSwitch: (mode: SectionMode) => void;
}) {
  const t = useTranslations('admin');
  if (mode === 'visual') {
    return (
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground text-xs"
        onClick={() => onSwitch('json')}
      >
        {t('templates.advanced')}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="text-xs underline"
      onClick={() => onSwitch('visual')}
    >
      {t('templates.back_to_edit')}
    </button>
  );
}

/** Build an O(1) lookup from lint issues by path. */
export function issueMap(issues: { path: string; message: string }[]) {
  const map = new Map<string, string>();
  for (const issue of issues) {
    if (!map.has(issue.path)) map.set(issue.path, issue.message);
  }
  return map;
}
