import type {
  OutputFormat,
  ScaleMode,
  UpscaleEngine,
} from '@/lib/upscaler/types';

export type UpscaleSettings = {
  scale: ScaleMode;
  engine: UpscaleEngine;
  format: OutputFormat;
  quality: number;
};

type Action = 'start' | 'complete' | 'error' | 'cancel' | 'download' | 'zip';
type Input = 'sample' | 'file' | 'batch';

// Only use providers already initialized by the site's analytics component.
// Never include filenames, images, URLs, user IDs or raw exception messages.
export function trackUpscale(
  action: Action,
  input: Input,
  { engine, scale, format }: UpscaleSettings,
  count = 1
) {
  const provider = window as Window & {
    plausible?: (name: string, options: { props: object }) => void;
    gtag?: (method: 'event', name: string, props: object) => void;
  };
  const name = 'upscale_' + action;
  const props = { input, engine, scale, format, count };
  try {
    provider.plausible?.(name, { props });
    provider.gtag?.('event', name, props);
  } catch {
    // A blocked analytics script must not interrupt processing or downloads.
  }
}
