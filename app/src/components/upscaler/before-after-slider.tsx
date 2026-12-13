'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

import { cn } from '@/lib/utils';

export type CompareViewMode = 'split' | 'zoom2' | 'zoom4';

export interface BeforeAfterSliderProps {
  beforeSrc: string;
  afterSrc: string;
  /** Width/height ratio of the compare canvas, e.g. 4/3. */
  ratio?: number;
  lazy?: boolean;
  /** Alt text for both images. */
  alt?: string;
  beforeLabel?: string;
  afterLabel?: string;
  viewMode?: CompareViewMode;
  className?: string;
}

const CHECKER_STYLE = {
  backgroundImage:
    'linear-gradient(45deg, oklch(0.92 0.006 250) 25%, transparent 25%), linear-gradient(-45deg, oklch(0.92 0.006 250) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, oklch(0.92 0.006 250) 75%), linear-gradient(-45deg, transparent 75%, oklch(0.92 0.006 250) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
} as const;

/**
 * Interactive before/after comparison canvas.
 *
 * - `split`: classic drag handle — the before layer is clipped from the left,
 *   both images object-contain aligned in the same box (never distorted).
 * - `zoom2` / `zoom4`: synchronized pan loupe — before and after are shown in
 *   two stacked viewports (before on top, after below), magnified around the
 *   same center so fine detail can be compared 1:1.
 *
 * Fully keyboard accessible: a visually-hidden range input drives the handle.
 */
export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  ratio = 4 / 3,
  lazy = false,
  alt = '',
  beforeLabel = 'Before',
  afterLabel = 'After',
  viewMode = 'split',
  className,
}: BeforeAfterSliderProps) {
  const [pos, setPos] = useState(50);
  const [pan, setPan] = useState({ x: 50, y: 50 }); // % center of the loupe
  const containerRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const zoom = viewMode === 'zoom4' ? 4 : 2;
  const isZoom = viewMode !== 'split';

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.max(0, Math.min(100, pct)));
  }, []);

  // Split drag handling (pointer events cover mouse + touch)
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (isZoom) return;
      dragging.current = true;
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      updateFromClientX(e.clientX);
    },
    [isZoom, updateFromClientX]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragging.current || isZoom) return;
      updateFromClientX(e.clientX);
    },
    [isZoom, updateFromClientX]
  );

  const onPointerUp = useCallback(() => {
    dragging.current = false;
  }, []);

  // Zoom pan handling
  const panRef = useRef<{ x: number; y: number }>({ x: 50, y: 50 });
  panRef.current = pan;

  const onZoomPointerDown = useCallback((e: React.PointerEvent) => {
    dragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }, []);

  const onZoomPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dx = ((e.movementX ?? 0) / rect.width) * 100;
    const dy = ((e.movementY ?? 0) / rect.height) * 100;
    setPan((prev) => ({
      x: Math.max(0, Math.min(100, prev.x - dx)),
      y: Math.max(0, Math.min(100, prev.y - dy)),
    }));
  }, []);

  const resetPanOnModeChange = useCallback(() => {
    setPan({ x: 50, y: 50 });
  }, []);

  useEffect(() => {
    resetPanOnModeChange();
  }, [viewMode, resetPanOnModeChange]);

  const zoomLayer = (src: string) => (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Scale about the center, then translate the pan point to the middle
          (CSS applies transforms right-to-left: translate first, then scale).
          object-cover avoids the checkerboard leaking in at letterboxed
          edges of the zoomed panes. */}
      <div
        className="absolute inset-0"
        style={{
          transform: `scale(${zoom}) translate(${50 - pan.x}%, ${50 - pan.y}%)`,
          transformOrigin: 'center',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      </div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      className={cn(
        'border-border/60 focus-within:ring-primary relative w-full overflow-hidden rounded-xl border select-none focus-within:ring-2',
        isZoom ? 'cursor-grab active:cursor-grabbing' : 'cursor-ew-resize',
        className
      )}
      style={{
        aspectRatio: String(ratio),
        touchAction: isZoom ? 'none' : 'pan-y',
      }}
      onPointerDown={isZoom ? onZoomPointerDown : onPointerDown}
      onPointerMove={isZoom ? onZoomPointerMove : onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="absolute inset-0"
        style={CHECKER_STYLE}
        aria-hidden="true"
      />

      {isZoom ? (
        <div className="absolute inset-0 grid grid-rows-2">
          <div className="relative">
            {zoomLayer(beforeSrc)}
            <span className="absolute top-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
              {beforeLabel}
            </span>
          </div>
          <div className="border-border/60 relative border-t">
            {zoomLayer(afterSrc)}
            <span className="absolute top-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
              {afterLabel}
            </span>
          </div>
        </div>
      ) : (
        <>
          {/* After = base layer */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            loading={lazy ? 'lazy' : 'eager'}
            style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
            src={afterSrc}
            alt={alt}
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full object-contain"
          />
          {/* Before = clipped overlay */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            loading={lazy ? 'lazy' : 'eager'}
            src={beforeSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full object-contain"
            style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          />

          {/* Floating labels */}
          <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
            {beforeLabel}
          </span>
          <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
            {afterLabel}
          </span>

          {/* Divider + handle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/95 shadow-md"
            style={{ left: `${pos}%` }}
            aria-hidden="true"
          />
          <div
            className="bg-card text-card-foreground ring-primary/20 pointer-events-none absolute top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-lg ring-2"
            style={{ left: `${pos}%` }}
            aria-hidden="true"
          >
            <ChevronsLeftRight className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2" />
          </div>

          {/* Hidden range input: keyboard left/right + screen readers */}
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(pos)}
            onChange={(e) => setPos(Number(e.target.value))}
            aria-label={`Compare before and after, ${Math.round(pos)}%`}
            className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          />
        </>
      )}
    </div>
  );
}
