'use client';

import React, { useRef } from 'react';

/* Small pieces adapted from shadcn/ui + Uiverse (MIT), flattened. */
export function DotsLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="ui-dots" role="status" aria-label={label}>
      <span /><span /><span />
    </span>
  );
}
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4 py-4" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="ui-skeleton h-3.5 w-14 shrink-0" />
          <div className="ui-skeleton h-3.5" style={{ width: `${72 - i * 11}%` }} />
          <div className="ui-skeleton ml-auto h-5 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/* React Bits SpotlightCard idea, flattened to DevFlow's language:
   one cursor-tracked wash of white at 4% on the landing demo board.
   No colour, no glow, no tilt. Inert on touch (no hover) and under
   prefers-reduced-motion (see globals.css). */
export function Spotlight({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
  };
  return (
    <div ref={ref} onPointerMove={onMove} className={`ui-spotlight ${className}`}>
      {children}
    </div>
  );
}
