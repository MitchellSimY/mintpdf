export default function Spinner({ size = 20, label }: { size?: number; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <span
        className="animate-spin rounded-full border-2 border-(--color-border-strong) border-t-(--color-accent)"
        style={{ width: size, height: size }}
      />
      {label ? (
        <span className="text-caption text-(--color-text-secondary)">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
}

/** Full-area loading or error state. */
export function CenteredState({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      {children}
      <h2 className="text-heading">{title}</h2>
      {detail && <p className="text-caption max-w-md text-(--color-text-secondary)">{detail}</p>}
    </div>
  );
}
