import type { CareerEngagement, CareerProfile, CareerProject } from '@hominem/rpc/types';
import { slugifyText } from '@hominem/utils/text';

export const ENGAGEMENT_KINDS = [
  { label: 'Employment', value: 'EMPLOYMENT' },
  { label: 'Contract', value: 'CONTRACT' },
  { label: 'Freelance', value: 'FREELANCE' },
  { label: 'Volunteer', value: 'VOLUNTEER' },
  { label: 'Other', value: 'OTHER' },
] as const;

export const PROJECT_STATUSES = [
  { label: 'Backlog', value: 'BACKLOG' },
  { label: 'In progress', value: 'IN_PROGRESS' },
  { label: 'Done', value: 'DONE' },
  { label: 'Canceled', value: 'CANCELED' },
] as const;

export const labelOf = <T extends string>(
  options: readonly { label: string; value: T }[],
  value: T | null,
) => options.find((option) => option.value === value)?.label;

/** What a text field sends: a cleared field is null, never an empty string. */
export const orNull = (value: string) => value.trim() || null;

// Days carry no time zone; reading one in local time could show the month before.
const monthFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

export function formatMonth(day: string) {
  const date = new Date(day);
  return Number.isNaN(date.valueOf()) ? day : monthFormat.format(date);
}

export function formatPeriod({
  endDate,
  isCurrent = false,
  startDate,
}: {
  endDate: string | null;
  isCurrent?: boolean;
  startDate: string | null;
}) {
  const end = isCurrent ? 'Present' : endDate ? formatMonth(endDate) : null;
  return [startDate ? formatMonth(startDate) : null, end].filter(Boolean).join(' – ');
}

const monthIndex = (year: number, month: number) => year * 12 + month;

function monthOf(day: string) {
  const [year = 0, month = 1] = day.split('-').map(Number);
  return monthIndex(year, month - 1);
}

/** Time spent working, counting months held by two roles once. */
export function experienceLabel(
  engagements: Pick<CareerEngagement, 'endDate' | 'isCurrent' | 'startDate'>[],
  today: Date,
) {
  const now = monthIndex(today.getFullYear(), today.getMonth());
  const worked = new Set<number>();
  for (const { endDate, isCurrent, startDate } of engagements) {
    const end = isCurrent ? now : endDate ? monthOf(endDate) : null;
    if (startDate && end !== null) {
      for (let month = monthOf(startDate); month <= Math.min(end, now); month++) {
        worked.add(month);
      }
    }
  }
  if (worked.size === 0) {
    return null;
  }
  const years = Math.floor(worked.size / 12);
  const [count, unit] = years > 0 ? [years, 'year'] : [worked.size, 'month'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function formatSalary(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', {
      currency,
      maximumFractionDigits: 0,
      style: 'currency',
    }).format(cents / 100);
  } catch {
    // The currency is free text, so it may not be a code Intl knows.
    return `${Math.round(cents / 100).toLocaleString('en-US')} ${currency}`;
  }
}

/** Salaries are stored in cents. */
export function formatPay({
  currency,
  salaryHigh,
  salaryLow,
}: Pick<CareerEngagement, 'currency' | 'salaryHigh' | 'salaryLow'>) {
  const [low, high] = [salaryLow, salaryHigh].map((cents) =>
    cents ? formatSalary(cents, currency ?? 'USD') : null,
  );
  if (low && high) {
    return low === high ? low : `${low} – ${high}`;
  }
  return low ? `From ${low}` : high ? `Up to ${high}` : null;
}

export const centsToInput = (cents: number | null) => (cents === null ? '' : String(cents / 100));

export function inputToCents(value: string) {
  const digits = value.replace(/[^\d.]/g, '');
  const amount = Number(digits);
  return digits && Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

export const fullName = (profile: Pick<CareerProfile, 'firstName' | 'lastName'>) =>
  [profile.firstName, profile.lastName].filter(Boolean).join(' ');

export function splitName(name: string) {
  const [firstName = '', ...rest] = name.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') || null };
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .filter(Boolean)
    .filter((_, index, letters) => index === 0 || index === letters.length - 1)
    .join('')
    .toUpperCase();

/** The address typed as it will be stored, or null when it is too short or too long to use. */
export function toSlug(typed: string) {
  const slug = slugifyText(typed);
  return slug && slug.length >= 3 && slug.length <= 50 ? slug : null;
}

/** Adds the scheme people leave out. */
export function toWebAddress(typed: string) {
  const address = typed.trim();
  return address && !/^[a-z][a-z\d+.-]*:/i.test(address) ? `https://${address}` : address || null;
}

export const SOCIAL_LINKS = [
  { base: 'https://github.com/', key: 'github', label: 'GitHub', pattern: /^[a-z\d-]+$/i },
  { base: 'https://linkedin.com/in/', key: 'linkedin', label: 'LinkedIn', pattern: /^[\w%-]+$/ },
  { base: 'https://x.com/', key: 'twitter', label: 'X', pattern: /^\w+$/ },
  { base: '', key: 'website', label: 'Website', pattern: /^https?:\/\/.+\..+/i },
] as const;

type SocialLink = (typeof SOCIAL_LINKS)[number];

/** A username from what was typed or pasted, such as a whole profile link. Null when unusable. */
export function toSocialValue({ base, pattern }: SocialLink, typed: string) {
  const value = base
    ? (
        typed
          .trim()
          .replace(/[?#].*$/, '')
          .replace(/\/+$/, '')
          .split('/')
          .at(-1) ?? ''
      ).replace(/^@/, '')
    : (toWebAddress(typed) ?? '');
  return pattern.test(value) ? value : null;
}

export const parseTechnologies = (typed: string) => [
  ...new Set(
    typed
      .split(',')
      .map((technology) => technology.trim())
      .filter(Boolean),
  ),
];

export const projectSubtitle = (
  project: Pick<CareerProject, 'endDate' | 'organization' | 'shortDescription' | 'startDate'>,
) => project.organization || project.shortDescription || formatPeriod(project) || undefined;

/** Skill levels are 1 to 100, in the bands the API uses when it derives skills. */
export const SKILL_LEVELS = [
  { from: 1, key: 'familiar', label: 'Familiar', level: 30 },
  { from: 40, key: 'competent', label: 'Able', level: 50 },
  { from: 60, key: 'proficient', label: 'Strong', level: 70 },
  { from: 80, key: 'expert', label: 'Expert', level: 90 },
] as const;

export const skillLevel = (level: number | null) =>
  level === null ? undefined : SKILL_LEVELS.findLast(({ from }) => level >= from);

export const testimonialSource = ({
  company,
  title,
}: {
  company: string | null;
  title: string | null;
}) => [title, company].filter(Boolean).join(' at ');
