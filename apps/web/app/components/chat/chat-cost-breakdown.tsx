import type { ChatsUsageOutput } from '@hominem/rpc/types';
import { CircleDollarSign, RotateCcw } from 'lucide-react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { useChatCost } from '~/hooks/use-chat-cost';

const usdFormatters = new Map<number, Intl.NumberFormat>();

function usdFormatter(digits: number) {
  let formatter = usdFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    usdFormatters.set(digits, formatter);
  }
  return formatter;
}

function formatUsdCost(amount: number): string {
  if (!Number.isFinite(amount)) return '$0.00';
  const digits = amount === 0 ? 2 : amount < 0.001 ? 6 : amount < 0.1 ? 4 : 2;
  return usdFormatter(digits).format(amount);
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return value.toLocaleString('en-US');
}

function requestLabel(count: number) {
  return `${count} request${count === 1 ? '' : 's'}`;
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/30 p-3">
      <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold tracking-tight tabular-nums">{value}</p>
      {detail ? <p className="mt-0.5 text-[11px] text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function BreakdownBody({ data }: { data: ChatsUsageOutput }) {
  const missingPricing = Math.max(0, data.requestCount - data.usageAvailableCount);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Total cost" value={formatUsdCost(data.totalCostUsd)} />
        <Stat
          label="Tokens"
          value={formatTokens(data.totalTokens)}
          detail={`${formatTokens(data.promptTokens)} in · ${formatTokens(data.outputTokens)} out`}
        />
        <Stat
          label="Requests"
          value={String(data.requestCount)}
          detail={
            data.requestCount === 0
              ? 'None yet'
              : data.failedCount > 0
                ? `${data.failedCount} failed`
                : `${data.succeededCount} succeeded`
          }
        />
      </div>

      <div className="space-y-2">
        <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
          By model
        </p>
        {data.byModel.length > 0 ? (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
            {data.byModel.map((row) => (
              <div
                className="flex items-start justify-between gap-3 px-3 py-2.5"
                key={row.model ?? 'unknown'}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {row.model ?? 'Unknown model'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {requestLabel(row.requestCount)} · {formatTokens(row.totalTokens)} tokens
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                  {formatUsdCost(row.totalCostUsd)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
            No AI usage recorded for this conversation yet.
          </p>
        )}
        {missingPricing > 0 ? (
          <p className="text-xs text-muted-foreground">
            Pricing was unavailable for {requestLabel(missingPricing)}.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ChatCostDialog({
  chatId,
  revision = 0,
  open,
  onOpenChange,
}: {
  chatId: string;
  revision?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useChatCost(chatId, revision);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-md">
        <DialogHeader className="border-b border-border px-5 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-base">
            <CircleDollarSign aria-hidden="true" className="size-4" />
            Conversation cost
          </DialogTitle>
          <DialogDescription>Provider-reported AI usage for this conversation.</DialogDescription>
        </DialogHeader>
        <div className="p-5">
          {query.isPending ? (
            <p className="py-6 text-center text-sm text-muted-foreground" role="status">
              Loading conversation cost…
            </p>
          ) : query.isError ? (
            <div className="space-y-3 py-2 text-center" role="alert">
              <p className="text-sm text-muted-foreground">
                {query.error instanceof Error
                  ? query.error.message
                  : 'Could not load conversation cost.'}
              </p>
              <Button
                onClick={() => {
                  query.refetch().catch(() => undefined);
                }}
                size="sm"
                variant="outline"
              >
                <RotateCcw aria-hidden="true" />
                Try again
              </Button>
            </div>
          ) : (
            <BreakdownBody data={query.data} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
