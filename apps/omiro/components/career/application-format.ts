import type { Application, ApplicationStatus } from '~/services/career/applications-schema';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  WISHLIST: 'Wishlist',
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  OFFER: 'Offer',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

interface NextStep {
  label: string;
  status: ApplicationStatus;
}

const NEXT_STEPS: Partial<Record<ApplicationStatus, NextStep>> = {
  WISHLIST: { label: 'Mark applied', status: 'APPLIED' },
  APPLIED: { label: 'Start screening', status: 'SCREENING' },
  SCREENING: { label: 'Got an offer', status: 'OFFER' },
  OFFER: { label: 'Accept offer', status: 'ACCEPTED' },
};

/** The stage an application usually moves to next, or nothing once it is settled. */
export const nextStep = (status: ApplicationStatus) => NEXT_STEPS[status] ?? null;

/** The same calendar day in local time. `new Date('2026-05-14')` is the day before in the Americas. */
export function dayToLocal(day: string) {
  const [year = 0, month = 1, date = 1] = day.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, date);
}

export function toDay(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const formatDate = (date: Date) => (Number.isNaN(date.valueOf()) ? '' : dateFormat.format(date));

export const formatDay = (day: string) => formatDate(dayToLocal(day));
export const formatMoment = (timestamp: string) => formatDate(new Date(timestamp));

/** Pay is stored in whole units of its currency. */
export function formatPay(amount: number, currency: string | null) {
  const options = { maximumFractionDigits: 0, style: 'currency' } as const;
  try {
    return amount.toLocaleString(undefined, { ...options, currency: currency || 'USD' });
  } catch {
    // Currency is free text in the API, and Intl rejects anything that is not an ISO code.
    return `${amount.toLocaleString()} ${currency}`;
  }
}

export function formatPayRange({
  salaryCurrency,
  salaryMax,
  salaryMin,
}: Pick<Application, 'salaryCurrency' | 'salaryMax' | 'salaryMin'>) {
  const [low, high] = [salaryMin, salaryMax].map((amount) =>
    amount === null ? null : formatPay(amount, salaryCurrency),
  );
  return low && high && low !== high ? `${low} – ${high}` : (low ?? high ?? null);
}

/** Reads `120000`, `$120,000` or `120k`. Undefined when it is not one amount. */
export function parsePay(text: string): number | null | undefined {
  const compact = text.trim().replace(/[\s,$£€]/g, '');
  if (!compact) {
    return null;
  }
  const match = /^(\d+(?:\.\d+)?)(k?)$/i.exec(compact);
  return match ? Math.round(Number(match[1]) * (match[2] ? 1000 : 1)) : undefined;
}

/** A web address with its scheme. Undefined when it is not one. */
export function parseLink(text: string): string | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const link = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(link) ? link : undefined;
}

export const linkHost = (link: string) =>
  /^https?:\/\/(?:www\.)?([^/?#:]+)/i.exec(link)?.[1] ?? null;

/** Later stages first. Stages added by a status change have no date, so order decides. */
export const timelineOf = (stages: Application['stages']) =>
  [...stages].sort((a, b) => b.stageOrder - a.stageOrder);

export function resumeFileName({ company, title }: Pick<Application, 'company' | 'title'>) {
  return `${company} ${title} résumé`;
}
