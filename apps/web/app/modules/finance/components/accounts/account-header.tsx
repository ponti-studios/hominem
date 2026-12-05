import { Button } from '@ponti-studios/ui/primitives';
import { Card, CardContent } from '@ponti-studios/ui/primitives';
import { Eye, EyeOff, RefreshCcw } from 'lucide-react';

import { BackLink } from '~/components/design/detail';
import { PageHeader } from '~/components/design/page-header';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import type { Account } from '~/modules/finance/lib/types/account.types';

interface AccountHeaderProps {
  account: Account;
  isBalanceVisible: boolean;
  onToggleBalance: () => void;
  onRefresh: () => void;
  isLoading: boolean;
}

export function AccountHeader({
  account,
  isBalanceVisible,
  onToggleBalance,
  onRefresh,
  isLoading,
}: AccountHeaderProps) {
  return (
    <>
      <PageHeader
        back={<BackLink to="/finance/accounts" label="Accounts" />}
        eyebrow="Accounts"
        title={account.name}
        description={account.accountType.charAt(0).toUpperCase() + account.accountType.slice(1)}
        actions={
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={isLoading}>
            <RefreshCcw className="size-4" />
            Refresh
          </Button>
        }
      />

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
