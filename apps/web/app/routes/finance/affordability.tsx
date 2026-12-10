import { redirect } from 'react-router';

// Afford it? became the Planner. Old links and bookmarks land there.
export function loader() {
  return redirect('/finance/planner');
}
