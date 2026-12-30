import { Button } from '~/components/ui/button';
import type { PendingToolApproval } from '~/lib/chat-spike';

function previewValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function ToolApprovalCard({
  approval,
  disabled = false,
  error,
}: {
  approval: PendingToolApproval;
  disabled?: boolean;
  error?: string | null;
}) {
  const preview = approval.preview
    ? Object.entries(approval.preview).filter(
        ([, value]) => value !== null && value !== undefined && value !== '',
      )
    : [];

  return (
    <section
      aria-busy={disabled}
      aria-label={`Approve ${approval.toolName}`}
      className="border-border bg-card my-2 flex w-full max-w-md flex-col gap-3 rounded-2xl border p-3 text-sm"
    >
      <div className="space-y-1">
        <p className="text-foreground font-medium">Approval required</p>
        <p className="text-muted-foreground">
          Allow <span className="font-mono text-xs">{approval.toolName}</span>?
        </p>
      </div>
      {preview.length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {preview.map(([key, value]) => (
            <div className="contents" key={key}>
              <dt className="text-muted-foreground capitalize">{key.replaceAll('_', ' ')}</dt>
              <dd className="text-foreground truncate">{previewValue(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {error ? (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button
          disabled={disabled}
          onClick={() => approval.respond(false)}
          size="sm"
          type="button"
          variant="outline"
        >
          Reject
        </Button>
        <Button disabled={disabled} onClick={() => approval.respond(true)} size="sm" type="button">
          Approve
        </Button>
      </div>
    </section>
  );
}
