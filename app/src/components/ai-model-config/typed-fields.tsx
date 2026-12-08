'use client';

import { useTranslations } from 'next-intl';

import type { DescriptorField, JsonValue } from '@/lib/ai-model-config';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

/**
 * Field label: use the admin.fields.<labelKey> translation when present,
 * otherwise humanize the provider's raw parameter name (image_urls →
 * Image urls) instead of leaking the i18n key.
 */
export function fieldLabel(
  t: ReturnType<typeof useTranslations>,
  labelKey: string
): string {
  const key = `fields.${labelKey}`;
  if (t.has(key)) return t(key);
  return labelKey
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface FieldProps {
  field: DescriptorField;
  /** Schema-required: renders the red asterisk next to the label. */
  isRequired?: boolean;
  /** Draft value; undefined = "use model default" (field omitted). */
  value: JsonValue | undefined;
  onChange: (value: JsonValue | undefined) => void;
  /** Declared default shown as placeholder / "use default" label. */
  descriptorDefault?: JsonValue;
  disabled?: boolean;
}

function stringify(v: JsonValue): string {
  if (v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Prompt / generic text: length bounds from the schema fragment. */
export function TextField({
  field,
  value,
  onChange,
  disabled,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  const str = typeof value === 'string' ? value : '';
  const max =
    typeof field.schema.maxLength === 'number'
      ? field.schema.maxLength
      : undefined;
  const isPrompt = field.role === 'prompt';
  return (
    <div className="space-y-1">
      <Label className="text-xs">
        {fieldLabel(t, field.labelKey)}
        {isRequired && (
          <span aria-hidden className="text-destructive ml-0.5">
            *
          </span>
        )}
      </Label>
      {isPrompt ? (
        <textarea
          rows={4}
          className="border-input bg-background placeholder:text-muted-foreground flex w-full rounded-md border px-3 py-2 text-sm"
          value={str}
          maxLength={max}
          disabled={disabled}
          placeholder={t('fields.prompt_placeholder')}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          value={str}
          maxLength={max}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {max !== undefined && isPrompt && (
        <p className="text-muted-foreground text-right text-[10px]">
          {str.length}/{max}
        </p>
      )}
    </div>
  );
}

/**
 * Typed enum: display label and submitted value are separate; "4" and 4 are
 * never conflated (doc §5.2 TypedEnumField). Encodes the original JSON type
 * into the SelectItem value and decodes on change.
 */
export function TypedEnumField({
  field,
  value,
  onChange,
  descriptorDefault,
  disabled,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  const options = Array.isArray(field.schema.enum)
    ? (field.schema.enum as JsonValue[])
    : [];
  const encode = (v: JsonValue) => JSON.stringify(v);
  const decode = (s: string): JsonValue => JSON.parse(s);
  const isConst = field.schema.const !== undefined;
  const shown =
    value !== undefined
      ? value
      : ((descriptorDefault ?? options[0] ?? '') as JsonValue);

  if (isConst || options.length === 0) {
    return (
      <div className="space-y-1">
        <Label className="text-xs">
          {fieldLabel(t, field.labelKey)}
          {isRequired && (
            <span aria-hidden className="text-destructive ml-0.5">
              *
            </span>
          )}
        </Label>
        <Input value={stringify(field.schema.const ?? shown)} disabled />
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Label className="text-xs">
        {fieldLabel(t, field.labelKey)}
        {isRequired && (
          <span aria-hidden className="text-destructive ml-0.5">
            *
          </span>
        )}
      </Label>
      <Select
        value={encode(shown as JsonValue)}
        onValueChange={(v) => {
          if (v === null) return;
          onChange(decode(v));
        }}
        disabled={disabled}
      >
        <SelectTrigger size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={encode(opt)} value={encode(opt)}>
              {formatOption(field, opt)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** "5" stays "5", 5 stays 5; labels get the human unit where obvious. */
function formatOption(field: DescriptorField, v: JsonValue): string {
  const unit = field.role === 'duration' && !String(v).includes(':') ? 's' : '';
  if (field.role === 'duration') {
    const asNum = Number(v);
    if (!Number.isNaN(asNum)) return `${asNum}${unit}`;
  }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return stringify(v);
}

/** Number / integer with range; keeps raw draft text in the input. */
export function NumberField({
  field,
  value,
  onChange,
  disabled,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  void t;
  const isInt = field.widget === 'integer';
  const num = typeof value === 'number' ? value : undefined;
  const [draft, setDraft] = [
    num === undefined ? '' : String(num),
    (s: string) => {
      if (s === '') {
        onChange(undefined);
        return;
      }
      const parsed = isInt ? parseInt(s, 10) : parseFloat(s);
      if (!Number.isNaN(parsed)) onChange(parsed);
    },
  ];
  const min =
    typeof field.schema.minimum === 'number' ? field.schema.minimum : undefined;
  const max =
    typeof field.schema.maximum === 'number' ? field.schema.maximum : undefined;
  return (
    <div className="space-y-1">
      <Label className="text-xs">
        {fieldLabel(t, field.labelKey)}
        {isRequired && (
          <span aria-hidden className="text-destructive ml-0.5">
            *
          </span>
        )}
      </Label>
      <Input
        type="number"
        step={isInt ? 1 : 'any'}
        min={min}
        max={max}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
      />
      {(min !== undefined || max !== undefined) && (
        <p className="text-muted-foreground text-[10px]">
          {min ?? '−∞'} – {max ?? '∞'}
        </p>
      )}
    </div>
  );
}

/**
 * Boolean tri-state: false is a valid value and must survive; undefined means
 * "use model default" (doc §5.2 BooleanField).
 */
export function BooleanField({
  field,
  value,
  onChange,
  descriptorDefault,
  disabled,
  isRequired,
}: FieldProps) {
  const t = useTranslations('admin');
  const effective = value !== undefined ? value : descriptorDefault;
  return (
    <div className="flex items-center justify-between rounded-lg border p-2.5">
      <div>
        <div className="text-sm">
          {fieldLabel(t, field.labelKey)}
          {isRequired && (
            <span aria-hidden className="text-destructive ml-0.5">
              *
            </span>
          )}
        </div>
        {descriptorDefault !== undefined && (
          <p className="text-muted-foreground text-[10px]">
            {value === undefined
              ? t('fields.using_default', {
                  value: formatOption(field, descriptorDefault),
                })
              : t('fields.fixed_to', {
                  value: formatOption(field, value as JsonValue),
                })}
          </p>
        )}
      </div>
      <Switch
        checked={effective === true}
        disabled={disabled}
        onCheckedChange={(v) => onChange(v)}
      />
    </div>
  );
}

/**
 * Duration: enum → typed select (original values preserved); const →
 * read-only; continuous number range → number input with min/max (e.g.
 * minimax h3-max duration: number 0.92–15, default 5 — no enum).
 */
export function DurationField({ field, ...props }: FieldProps) {
  const hasEnum = Array.isArray(field.schema.enum);
  const isConst = field.schema.const !== undefined;
  if (!hasEnum && !isConst) {
    return (
      <NumberField
        field={{
          ...field,
          widget: field.schema.type === 'integer' ? 'integer' : 'number',
        }}
        {...props}
      />
    );
  }
  return <TypedEnumField field={field} {...props} />;
}

/** Aspect ratio: subset of the endpoint's real enum (§5.2). */
export function AspectRatioField(props: FieldProps) {
  return <TypedEnumField {...props} />;
}
