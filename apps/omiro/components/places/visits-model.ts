import type { Visit } from '@hominem/rpc/types';

import { formatVisitMonth } from './places-format';

export interface VisitMonth {
  label: string;
  visits: Visit[];
}

function matches(visit: Visit, words: string[]) {
  const text = [
    visit.place?.name,
    visit.title,
    visit.description,
    visit.visitNotes,
    visit.visitReview,
    ...visit.tags,
    ...visit.people,
  ]
    .join(' ')
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

/** Visits that hold every word typed, newest first and grouped by month. */
export function visitMonths(visits: readonly Visit[], query = ''): VisitMonth[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const months: VisitMonth[] = [];
  const found = visits
    .filter((visit) => matches(visit, words))
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const visit of found) {
    const label = formatVisitMonth(visit.date);
    const last = months.at(-1);
    if (last?.label === label) {
      last.visits.push(visit);
    } else {
      months.push({ label, visits: [visit] });
    }
  }
  return months;
}
