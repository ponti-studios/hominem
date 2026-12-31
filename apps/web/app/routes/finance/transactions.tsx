import { PageHeader } from '@ponti-studios/ui/layout';
import { m, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';
import { TransactionsCard } from '~/modules/finance/components/transactions/transactions-card';
import { TransferQuestions } from '~/modules/finance/components/transactions/transfer-questions';

export default function FinanceTransactionsPage() {
  const reduceMotion = useReducedMotion();

  return (
    <m.div
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      data-slot="finance-transactions-page"
      initial={{
        opacity: 0,
        transform: reduceMotion ? 'none' : 'translateY(12px)',
      }}
      transition={{
        duration: reduceMotion ? 0.08 : 0.24,
        ease: [0.23, 1, 0.32, 1],
      }}
    >
      <PageHeader
        title="Transactions"
        actions={
          <>
            <TransferQuestions />
            <Button asChild variant="outline" size="sm">
              <Link to="/finance/categories">Categories</Link>
            </Button>
          </>
        }
      />
      <div className="mt-3">
        <TransactionsCard pageSize={50} />
      </div>
    </m.div>
  );
}
