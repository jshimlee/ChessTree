export function PanelStatus({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <>
      <p className="muted" role="status">
        {message}
      </p>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </>
  );
}
