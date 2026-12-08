'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  detectMediaFromPointer,
  type DescriptorField,
  type JsonValue,
  type ModelDescriptor,
} from '@/lib/ai-model-config';

import { MediaListField, MediaSlotField } from './media-fields';
import {
  AspectRatioField,
  BooleanField,
  DurationField,
  NumberField,
  TextField,
  TypedEnumField,
  type FieldProps,
} from './typed-fields';

export interface ProfileLayoutProps {
  descriptor: ModelDescriptor;
  /** Per-field draft values keyed by provider field name (no slash). */
  values: Record<string, JsonValue | undefined>;
  onChange: (fieldName: string, value: JsonValue | undefined) => void;
  disabled?: boolean;
}

function FieldRenderer({
  field,
  values,
  onChange,
  disabled,
  isRequired = false,
}: Omit<ProfileLayoutProps, 'descriptor'> & {
  field: DescriptorField;
  isRequired?: boolean;
}) {
  const name = field.pointer.slice(1);
  // Unwrap the {source:'fixed', value} storage envelope by source, not by
  // widget type: media widgets handle user-binding objects themselves, and a
  // fixed envelope always carries the raw value (URL string or array).
  const stored = values[name];
  const plain =
    stored !== null &&
    typeof stored === 'object' &&
    !Array.isArray(stored) &&
    (stored as Record<string, JsonValue>).source === 'fixed'
      ? ((stored as Record<string, JsonValue>).value as JsonValue)
      : stored;
  // Media detection independent of descriptor quality: any pointer carrying
  // <kind>_url(s) is a media field. Covers descriptors imported before the
  // widget mapping fix (no media info) and prefixed names like
  // reference_video_urls that exact-pointer role tables miss.
  const detected = detectMediaFromPointer(field.pointer);
  const mediaInfo =
    field.media ?? (detected ? { ...detected, accept: [] } : undefined);
  const baseWidget = mediaInfo
    ? mediaInfo.multiple
      ? 'mediaList'
      : 'mediaSlot'
    : field.widget;
  // Old-descriptor fallback: string fields whose schema declares examples
  // but no enum render as text — materialize the enum so they get a select.
  const effectiveField: DescriptorField =
    field.schema.enum === undefined &&
    field.schema.type === 'string' &&
    Array.isArray(field.schema.examples) &&
    (field.schema.examples as JsonValue[]).length > 1
      ? {
          ...field,
          schema: { ...field.schema, enum: field.schema.examples },
        }
      : field;
  const withMedia: DescriptorField = mediaInfo
    ? {
        ...effectiveField,
        media: { ...mediaInfo, accept: mediaInfo.accept ?? [] },
      }
    : effectiveField;
  // A field that just gained an enum must render as a select, not text.
  const widget =
    effectiveField.schema.enum !== undefined &&
    (baseWidget === 'text' || baseWidget === 'prompt')
      ? 'typedEnum'
      : baseWidget;
  const props: FieldProps = {
    field: withMedia,
    value: plain,
    onChange: (v) => onChange(name, v),
    descriptorDefault: field.schema.default as JsonValue | undefined,
    disabled,
    isRequired,
  };
  switch (widget) {
    case 'prompt':
    case 'text':
      return <TextField {...props} />;
    case 'typedEnum':
      return <TypedEnumField {...props} />;
    case 'number':
    case 'integer':
      return <NumberField {...props} />;
    case 'boolean':
      return <BooleanField {...props} />;
    case 'duration':
      return <DurationField {...props} />;
    case 'aspectRatio':
      return <AspectRatioField {...props} />;
    case 'mediaSlot':
      return <MediaSlotField {...props} />;
    case 'mediaList':
      return <MediaListField {...props} />;
    default:
      // objectList / subjectElements / imageSize: batch-2 profiles; a field
      // with an unsupported widget must not silently render as text.
      return (
        <p className="text-destructive text-xs">
          Unsupported widget "{field.widget}" — configure via JSON advanced mode
          or mark the model unsupported.
        </p>
      );
  }
}

/**
 * Field placement per the layout rule (doc §5.0): trust the official order,
 * collapse the misc tail — never re-group by role. Main list has three
 * fixed tiers (prompt family → media → everything else), stable within a
 * tier by descriptor order (= x-fal-order-properties).
 */

/**
 * Placement per fal's own overlay (doc §5.0): main ⇐ ui.important || required,
 * everything else collapses into Additional Settings. Ordering is the
 * official x-fal-order in both sections — no re-sorting, no tiers.
 */
function isAdditional(field: DescriptorField, required: string[]): boolean {
  const name = field.pointer.slice(1);
  if (field.important) return false;
  if (required.includes(name)) return false;
  return true;
}

function renderField(
  field: DescriptorField,
  values: ProfileLayoutProps['values'],
  onChange: ProfileLayoutProps['onChange'],
  disabled?: boolean,
  disabledRender = false,
  required: string[] = []
) {
  return (
    <FieldRenderer
      key={field.pointer}
      field={field}
      values={values}
      onChange={onChange}
      disabled={disabledRender ? true : disabled}
      isRequired={required.includes(field.pointer.slice(1))}
    />
  );
}

export function DescriptorFieldsLayout({
  descriptor,
  values,
  onChange,
  disabled,
}: ProfileLayoutProps) {
  const t = useTranslations('admin');
  const [additionalOpen, setAdditionalOpen] = useState(false);

  const required = Array.isArray(descriptor.inputSchema.required)
    ? (descriptor.inputSchema.required as string[])
    : [];
  const main: DescriptorField[] = [];
  const additional: DescriptorField[] = [];
  for (const field of descriptor.fields) {
    (isAdditional(field, required) ? additional : main).push(field);
  }

  const known = new Set(descriptor.fields.map((f) => f.pointer.slice(1)));
  const systemFields = Object.keys(values).filter((k) => !known.has(k));

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {main.map((f) =>
          renderField(f, values, onChange, disabled, false, required)
        )}
      </div>

      {additional.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground flex w-full items-center gap-1 border-t pt-3 text-xs font-semibold"
            onClick={() => setAdditionalOpen((v) => !v)}
          >
            {additionalOpen ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
            {t('fields.additional_settings')}
          </button>
          {additionalOpen &&
            additional.map((f) =>
              renderField(f, values, onChange, disabled, false, required)
            )}
        </div>
      )}

      {systemFields.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {t('fields.unconfigured_fields', { keys: systemFields.join(', ') })}
        </p>
      )}
    </div>
  );
}

// ─── Profile components (doc §5.1) ──────────────────────────────────────────
// Each profile re-orders/groups descriptor fields for its capability. They
// delegate all rendering to DescriptorFieldsLayout — no per-model branching.

export function TextToImageConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}
export function ImageEditConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}
export function TextToVideoConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}
export function ImageToVideoConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}
export function ReferenceToVideoConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}
export function MotionControlConfig(props: ProfileLayoutProps) {
  return <DescriptorFieldsLayout {...props} />;
}

const PROFILE_COMPONENTS: Record<
  string,
  React.ComponentType<ProfileLayoutProps>
> = {
  text_to_image: TextToImageConfig,
  image_edit_single: ImageEditConfig,
  image_edit_multi: ImageEditConfig,
  image_inpaint: ImageEditConfig,
  text_to_video: TextToVideoConfig,
  image_to_video: ImageToVideoConfig,
  first_last_frame: ImageToVideoConfig,
  reference_images_to_video: ReferenceToVideoConfig,
  reference_videos_to_video: ReferenceToVideoConfig,
  motion_control: MotionControlConfig,
};

export function ProfileForm({ descriptor, ...rest }: ProfileLayoutProps) {
  const Component =
    PROFILE_COMPONENTS[descriptor.uiProfile] || DescriptorFieldsLayout;
  return (
    <div className="space-y-3">
      {!PROFILE_COMPONENTS[descriptor.uiProfile] && (
        <p className="text-destructive text-xs">
          Unknown uiProfile "{descriptor.uiProfile}"
        </p>
      )}
      <Component descriptor={descriptor} {...rest} />
    </div>
  );
}
