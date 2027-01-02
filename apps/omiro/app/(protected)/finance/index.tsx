import { Redirect } from 'expo-router';

import { FINANCE_ACCOUNTS_ROUTE } from '~/services/navigation/routes';

export default function FinanceRoute() {
  return <Redirect href={FINANCE_ACCOUNTS_ROUTE} />;
}
