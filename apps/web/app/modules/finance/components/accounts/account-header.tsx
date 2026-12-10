import { Alert, AlertDescription } from '@ponti-studios/ui/feedback';
import { Button } from '@ponti-studios/ui/primitives';
import { Archive, ArchiveRestore, Ellipsis, Scale } from 'lucide-react';

import { PageHeader } from '~/components/design/page-header';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { useSetAccountArchived } from '~/modules/finance/hooks/use-finance-data';
import { labelCardCredit } from '~/modules/finance/lib/match';
import { formatExactCurrency } from '~/modules/finance/lib/number.utils';
import type { Account } from '~/modules/finance/lib/types/account.types';

interface AccountHeaderProps {
  account: Account;
  /** Opens Fix balance. Omitted when the ledger has nothing to compare against. */
  onFixBalance?: () => void;
}

export function AccountHeader({ account, onFixBalance }: AccountHeaderProps) {
  const setArchived = useSetAccountArchived();

  return (
    <>
      <PageHeader
        title={account.name}
        description={[
          account.accountType.charAt(0).toUpperCase() + account.accountType.slice(1),
          ...(account.archived ? ['Archived'] : []),
        ].join(' · ')}
        figure={labelCardCredit(
          formatExactCurrency(Number(account.currentBalance ?? 0), account.currencyCode),
          Number(account.currentBalance ?? 0),
          account.accountType,
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More" title="More">
                  <Ellipsis className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onFixBalance ? (
                  <DropdownMenuItem onSelect={onFixBalance}>
                    <Scale aria-hidden className="size-4" />
                    Fix balance
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  disabled={setArchived.isPending}
                  onSelect={() =>
                    setArchived.mutate({ id: account.id, archived: !account.archived })
                  }
                >
                  {account.archived ? (
                    <ArchiveRestore aria-hidden className="size-4" />
                  ) : (
                    <Archive aria-hidden className="size-4" />
                  )}
                  {account.archived ? 'Unarchive' : 'Archive'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {setArchived.error ? (
        <Alert variant="destructive">
          <AlertDescription>{setArchived.error.message}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
