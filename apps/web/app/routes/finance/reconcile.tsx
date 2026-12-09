import { redirect } from 'react-router';

// Matching a balance to the bank lives on each account now.
export function loader() {
  return redirect('/finance/accounts');
}
