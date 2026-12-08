import type { z } from 'zod';

import { sampleSchema } from '@/modules/templates/validation';

export type SampleItem = z.infer<typeof sampleSchema>;

export const emptySamples: SampleItem[] = [];

export function parseSamples(raw: unknown): SampleItem[] | null {
  if (raw === null || raw === undefined) return emptySamples;
  if (!Array.isArray(raw)) return null;
  const items: SampleItem[] = [];
  for (const item of raw) {
    const parsed = sampleSchema.safeParse(item);
    if (!parsed.success) return null;
    items.push(parsed.data);
  }
  return items;
}
