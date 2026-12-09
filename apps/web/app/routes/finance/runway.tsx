import { redirect } from 'react-router';

// Runway lives on Analytics now. Old links and bookmarks land there.
export function loader() {
  return redirect('/finance/analytics');
}
