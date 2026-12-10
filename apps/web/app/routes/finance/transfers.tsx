import { redirect } from 'react-router';

// Linking transfers lives on Transactions now.
export function loader() {
  return redirect('/finance/transactions');
}
