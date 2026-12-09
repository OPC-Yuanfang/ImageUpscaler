import type { ShowcaseSample } from './types';

export const SHOWCASE_SAMPLES: ShowcaseSample[] = [
  {
    id: 'general',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/general-before.jpg',
    afterSrc: '/samples/general-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'CC0',
  },
  {
    id: 'portrait',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/portrait-before.jpg',
    afterSrc: '/samples/portrait-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'CC0',
  },
  {
    id: 'product',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/product-before.jpg',
    afterSrc: '/samples/product-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'CC0',
  },
  {
    id: 'scenery',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/scenery-before.jpg',
    afterSrc: '/samples/scenery-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'CC0',
  },
  {
    id: 'artwork',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/artwork-before.jpg',
    afterSrc: '/samples/artwork-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'Public Domain',
  },
  {
    id: 'text',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/text-before.jpg',
    afterSrc: '/samples/text-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'Original UI',
  },
];

/**
 * Inner-page-only samples — deliberately separate from SHOWCASE_SAMPLES so the
 * homepage carousel (and its test assertions) stays untouched. Currently the
 * `jpeg` artifact demo: the same CC0 photo as `general`, saved at JPEG quality
 * 22 so 8x8 blocking is clearly visible, then reconstructed 4x by the real
 * model.onnx (see scripts/generate-extra-samples.ts).
 */
export const EXTRA_SAMPLES: ShowcaseSample[] = [
  {
    id: 'jpeg',
    engine: 'ai',
    scale: '4x',
    beforeSrc: '/samples/jpeg-before.jpg',
    afterSrc: '/samples/jpeg-after.webp',
    beforeWidth: 320,
    beforeHeight: 240,
    afterWidth: 1280,
    afterHeight: 960,
    license: 'CC0',
  },
];

/** Merged lookup across showcase and extra samples (workbench + pages). */
export function getSampleById(id: string): ShowcaseSample | undefined {
  return (
    SHOWCASE_SAMPLES.find((s) => s.id === id) ??
    EXTRA_SAMPLES.find((s) => s.id === id)
  );
}
