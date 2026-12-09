import { Alert, AlertDescription } from '@ponti-studios/ui/feedback';
import { Button } from '@ponti-studios/ui/primitives';
import { Card, CardContent } from '@ponti-studios/ui/primitives';
import { Archive, ArchiveRestore, Eye, EyeOff, RefreshCcw, Scale } from 'lucide-react';

import { PageHeader } from '~/components/design/page-header';
import { useSetAccountArchived } from '~/modules/finance/hooks/use-finance-data';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import type { Account } from '~/modules/finance/lib/types/account.types';

interface AccountHeaderProps {
  account: Account;
  isBalanceVisible: boolean;
  onToggleBalance: () => void;
  onRefresh: () => void;
  /** Opens Fix balance. Omitted when the ledger has nothing to compare against. */
  onFixBalance?: () => void;
  isLoading: boolean;
}

export function AccountHeader({
  account,
  isBalanceVisible,
  onToggleBalance,
  onRefresh,
  onFixBalance,
  isLoading,
}: AccountHeaderProps) {
  const setArchived = useSetAccountArchived();

  return (
    <>
      <PageHeader
        title={account.name}
        description={[
          account.accountType.charAt(0).toUpperCase() + account.accountType.slice(1),
          ...(account.archived ? ['Archived'] : []),
        ].join(' · ')}
        actions={
          <div className="flex flex-wrap gap-2">
            {onFixBalance ? (
              <Button
                variant="outline"
                size="icon"
                aria-label="Fix balance"
                title="Fix balance"
                onClick={onFixBalance}
              >
                <Scale className="size-4" aria-hidden />
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="icon"
              aria-label={account.archived ? 'Unarchive' : 'Archive'}
              title={account.archived ? 'Unarchive' : 'Archive'}
              onClick={() => setArchived.mutate({ id: account.id, archived: !account.archived })}
              disabled={setArchived.isPending}
            >
              {account.archived ? (
                <ArchiveRestore className="size-4" aria-hidden />
              ) : (
                <Archive className="size-4" aria-hidden />
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh"
              title="Refresh"
              onClick={onRefresh}
              disabled={isLoading}
            >
              <RefreshCcw className="size-4" aria-hidden />
            </Button>
          </div>
        }
      />

      {setArchived.error ? (
        <Alert variant="destructive">
          <AlertDescription>{setArchived.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center justify-between p-4 bg-muted/50">
            <div className="flex items-center space-x-2">
              <span className="text-sm text-muted-foreground">Current Balance:</span>
              <span className="text-2xl font-bold">
                {isBalanceVisible
                  ? formatCurrency(Number(account.currentBalance ?? 0), account.currencyCode)
                  : '••••••'}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onToggleBalance}
              aria-label={isBalanceVisible ? 'Hide balance' : 'Show balance'}
            >
              {isBalanceVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
