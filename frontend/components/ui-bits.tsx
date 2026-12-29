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
