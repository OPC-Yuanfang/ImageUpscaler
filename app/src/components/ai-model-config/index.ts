export {
  TextField,
  TypedEnumField,
  NumberField,
  BooleanField,
  DurationField,
  AspectRatioField,
} from './typed-fields';
export { MediaSlotField, MediaListField } from './media-fields';
export {
  ProfileForm,
  TextToImageConfig,
  ImageEditConfig,
  TextToVideoConfig,
  ImageToVideoConfig,
  ReferenceToVideoConfig,
  MotionControlConfig,
  DescriptorFieldsLayout,
} from './profile-forms';
export type { ProfileLayoutProps } from './profile-forms';
export type { FieldProps as ConfigFieldProps } from './typed-fields';
// Moved to lib (shared with the descriptor import mappers); re-exported here
// for existing callers.
export { detectMediaFromPointer } from '@/lib/ai-model-config';
