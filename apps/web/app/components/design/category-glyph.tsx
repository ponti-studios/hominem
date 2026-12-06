import { cn } from '~/lib/utils';

/**
 * Our own little icon set for finance categories.
 *
 * House style, so new ones match: 24px grid, 1.75 round stroke, one soft
 * filled "body" shape at ~22% for weight, everything else is line. Each
 * category lives in a hue family (money-in green, home blue, food orange…)
 * so a column of rows reads by color before you read a single word.
 */

const BODY = { fill: 'currentColor', fillOpacity: 0.22, stroke: 'none' } as const;

type Glyph = { hue: number; chroma?: number; art: React.ReactNode };

const GLYPHS: Record<string, Glyph> = {
  income: {
    hue: 150,
    art: (
      <>
        <circle cx="12" cy="12" r="8.5" {...BODY} />
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5v9M14.5 9.8c-.6-.8-1.500-1.100-2.500-1.100-1.400 0-2.500.7-2.500 1.700 0 2.200 5 1 5 3.200 0 1-1.100 1.700-2.500 1.700-1 0-2-.4-2.600-1.200" />
      </>
    ),
  },
  housing: {
    hue: 250,
    art: (
      <>
        <path d="M5 11l7-6 7 6v8H5z" {...BODY} />
        <path d="M4 11.500l8-6.800 8 6.800M6 10v9h12v-9M10 19v-4.500h4V19" />
      </>
    ),
  },
  utilities: {
    hue: 250,
    art: (
      <>
        <path d="M13.500 3L6 13.500h5L10 21l8-10.500h-5z" {...BODY} />
        <path d="M13.500 3L6 13.500h5L10 21l8-10.500h-5z" />
      </>
    ),
  },
  'internet & phone': {
    hue: 250,
    art: (
      <>
        <rect x="7" y="3" width="10" height="18" rx="2.500" {...BODY} />
        <rect x="7" y="3" width="10" height="18" rx="2.500" />
        <path d="M11 18h2" />
      </>
    ),
  },
  groceries: {
    hue: 55,
    art: (
      <>
        <path d="M4 10h16l-1.600 9H5.600z" {...BODY} />
        <path d="M4 10h16l-1.600 9H5.600zM8 10l3-5.500M16 10l-3-5.500" />
      </>
    ),
  },
  'dining out': {
    hue: 55,
    art: (
      <>
        <path d="M6 3v6a3 3 0 0 0 6 0V3M9 3v18M17 21V3c-2 1.500-3 4-3 7.500h3" />
      </>
    ),
  },
  transportation: {
    hue: 215,
    art: (
      <>
        <rect x="5" y="4" width="14" height="13" rx="3" {...BODY} />
        <rect x="5" y="4" width="14" height="13" rx="3" />
        <path d="M5 11h14M8 20v-3M16 20v-3M8.500 14h.01M15.500 14h.01" />
      </>
    ),
  },
  fuel: {
    hue: 215,
    art: (
      <>
        <rect x="5" y="4" width="9" height="16" rx="1.500" {...BODY} />
        <rect x="5" y="4" width="9" height="16" rx="1.500" />
        <path d="M3.500 20h12M8 8h3M14 9h2.500a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0v-5l-2-2" />
      </>
    ),
  },
  vehicle: {
    hue: 215,
    art: (
      <>
        <path d="M4 15v-3l2-5h12l2 5v3z" {...BODY} />
        <path d="M4 15v-3l2-5h12l2 5v3zM4 15v3.500M20 15v3.500M4 12h16M7.500 15h.01M16.500 15h.01" />
      </>
    ),
  },
  healthcare: {
    hue: 12,
    art: (
      <>
        <path
          d="M12 20s-7-4.400-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.600-7 10-7 10z"
          {...BODY}
        />
        <path d="M12 20s-7-4.400-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.600-7 10-7 10zM12 9.500v5M9.500 12h5" />
      </>
    ),
  },
  insurance: {
    hue: 12,
    art: (
      <>
        <path d="M12 3l7 3v5c0 5-3 8.500-7 10-4-1.500-7-5-7-10V6z" {...BODY} />
        <path d="M12 3l7 3v5c0 5-3 8.500-7 10-4-1.500-7-5-7-10V6zM9 12l2 2 4-4" />
      </>
    ),
  },
  'personal care': {
    hue: 12,
    art: (
      <>
        <path
          d="M11 3.500l1.800 5.200L18 10.500l-5.200 1.800L11 17.500l-1.800-5.200L4 10.500l5.200-1.800z"
          {...BODY}
        />
        <path d="M11 3.500l1.800 5.200L18 10.500l-5.200 1.800L11 17.500l-1.800-5.200L4 10.500l5.200-1.800zM19 16v4M17 18h4" />
      </>
    ),
  },
  household: {
    hue: 300,
    art: (
      <>
        <path
          d="M12 3a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0 0 12 3z"
          {...BODY}
        />
        <path d="M12 3a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0 0 12 3zM9.500 18.500h5M10.500 21h3" />
      </>
    ),
  },
  'furniture & appliances': {
    hue: 300,
    art: (
      <>
        <path d="M4 13a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5H4z" {...BODY} />
        <path d="M6 11V8a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3M4 13a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5H4zM7 18v2M17 18v2" />
      </>
    ),
  },
  clothing: {
    hue: 300,
    art: (
      <>
        <path d="M8 4L3 7l2 4 3-1v10h8V10l3 1 2-4-5-3a4 4 0 0 1-8 0z" {...BODY} />
        <path d="M8 4L3 7l2 4 3-1v10h8V10l3 1 2-4-5-3a4 4 0 0 1-8 0z" />
      </>
    ),
  },
  shopping: {
    hue: 300,
    art: (
      <>
        <path d="M5 8h14l-1 12H6z" {...BODY} />
        <path d="M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1M9.500 12.500a2.500 2.500 0 0 0 5 0" />
      </>
    ),
  },
  electronics: {
    hue: 300,
    art: (
      <>
        <rect x="5" y="5" width="14" height="10" rx="1.500" {...BODY} />
        <rect x="5" y="5" width="14" height="10" rx="1.500" />
        <path d="M3 19h18" />
      </>
    ),
  },
  entertainment: {
    hue: 335,
    art: (
      <>
        <circle cx="12" cy="12" r="9" {...BODY} />
        <circle cx="12" cy="12" r="9" />
        <path d="M10.500 8.500l5 3.500-5 3.500z" />
      </>
    ),
  },
  subscriptions: {
    hue: 335,
    art: (
      <>
        <path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5" />
      </>
    ),
  },
  travel: {
    hue: 185,
    art: (
      <>
        <circle cx="12" cy="12" r="9" {...BODY} />
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
      </>
    ),
  },
  education: {
    hue: 185,
    art: (
      <>
        <path d="M3 9l9-4 9 4-9 4z" {...BODY} />
        <path d="M3 9l9-4 9 4-9 4zM7 11.500V16c0 1.500 2.200 3 5 3s5-1.500 5-3v-4.500M21 9v6" />
      </>
    ),
  },
  childcare: {
    hue: 185,
    art: (
      <>
        <circle cx="12" cy="12" r="9" {...BODY} />
        <circle cx="12" cy="12" r="9" />
        <path d="M9 10h.01M15 10h.01M9 14.500c1.500 1.500 4.500 1.500 6 0" />
      </>
    ),
  },
  'pet care': {
    hue: 185,
    art: (
      <>
        <path
          d="M12 12c-3 0-5.500 3-5.500 5.200 0 1.800 1.500 2.300 3 2 1-.2 1.500-.5 2.500-.5s1.500.3 2.500.5c1.500.3 3-.2 3-2C17.500 15 15 12 12 12z"
          {...BODY}
        />
        <path d="M12 12c-3 0-5.500 3-5.500 5.200 0 1.800 1.500 2.300 3 2 1-.2 1.500-.5 2.500-.5s1.500.3 2.500.5c1.500.3 3-.2 3-2C17.500 15 15 12 12 12z" />
        <circle cx="5.500" cy="10" r="1.700" />
        <circle cx="9.500" cy="6.500" r="1.700" />
        <circle cx="14.500" cy="6.500" r="1.700" />
        <circle cx="18.500" cy="10" r="1.700" />
      </>
    ),
  },
  'gifts & donations': {
    hue: 95,
    art: (
      <>
        <rect x="4" y="10" width="16" height="10" rx="1.500" {...BODY} />
        <path d="M3 10h18v3H3zM12 10v10M4.500 13v6.500a.5.5 0 0 0 .5.5h14a.5.5 0 0 0 .5-.5V13M12 10c-2.500 0-4-1-4-2.500S9.500 4.500 11 5.500 12 10 12 10zm0 0c2.500 0 4-1 4-2.500s-1.500-3-3-2S12 10 12 10z" />
      </>
    ),
  },
  taxes: {
    hue: 95,
    art: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" {...BODY} />
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9.500 14.500l5-5M9.500 9.500h.01M14.500 14.500h.01" />
      </>
    ),
  },
  'professional services': {
    hue: 95,
    art: (
      <>
        <rect x="3" y="7" width="18" height="13" rx="2.500" {...BODY} />
        <rect x="3" y="7" width="18" height="13" rx="2.500" />
        <path d="M9 7V5.500A1.500 1.500 0 0 1 10.500 4h3A1.500 1.500 0 0 1 15 5.500V7M3 13h18" />
      </>
    ),
  },
  'bank fees': {
    hue: 270,
    chroma: 0.08,
    art: (
      <>
        <path d="M3 9l9-5 9 5z" {...BODY} />
        <path d="M3 9l9-5 9 5zM5.500 10.500v7M9.800 10.500v7M14.200 10.500v7M18.500 10.500v7M3 20h18" />
      </>
    ),
  },
  'debt payments': {
    hue: 270,
    chroma: 0.08,
    art: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="2.500" {...BODY} />
        <rect x="3" y="6" width="18" height="13" rx="2.500" />
        <path d="M3 10.500h18M7 15h3" />
      </>
    ),
  },
  investments: {
    hue: 270,
    chroma: 0.08,
    art: (
      <>
        <path d="M7 15l4-4 3 3 5-6v8H7z" {...BODY} />
        <path d="M4 4v16h16M7 15l4-4 3 3 5-6" />
      </>
    ),
  },
  savings: {
    hue: 270,
    chroma: 0.08,
    art: (
      <>
        <path d="M6 7h12v11a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" {...BODY} />
        <path d="M6.500 3.500h11V7h-11zM6 7h12v11a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM10 13.500h4" />
      </>
    ),
  },
  transfers: {
    hue: 270,
    chroma: 0.08,
    art: <path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />,
  },
  adjustments: {
    hue: 270,
    chroma: 0.08,
    art: (
      <>
        <path d="M4 8h8M18 8h2M4 16h2M12 16h8" />
        <circle cx="15" cy="8" r="2.500" {...BODY} />
        <circle cx="15" cy="8" r="2.500" />
        <circle cx="9" cy="16" r="2.500" {...BODY} />
        <circle cx="9" cy="16" r="2.500" />
      </>
    ),
  },
};

// Names people actually type for the same idea.
const ALIASES: Record<string, string> = {
  dining: 'dining out',
  pets: 'pet care',
  health: 'healthcare',
  transport: 'transportation',
  adjustment: 'adjustments',
  home: 'housing',
};

// Custom categories the user makes themselves get a plain tag.
const FALLBACK: Glyph = {
  hue: 270,
  chroma: 0.04,
  art: (
    <>
      <path d="M3.500 12.500V4.500h8l9 9-8 8z" {...BODY} />
      <path d="M3.500 12.500V4.500h8l9 9-8 8zM7.500 8.500h.01" />
    </>
  ),
};

const UNCATEGORIZED = (
  <>
    <circle cx="12" cy="12" r="8.500" strokeDasharray="2.600 3.200" />
    <path d="M9.800 9.800a2.300 2.300 0 1 1 3.300 2.100c-.7.400-1.100.9-1.100 1.600M12 17h.01" />
  </>
);

export function CategoryGlyph({
  name,
  suggested = false,
  className,
}: {
  /** Category name; empty means uncategorized. */
  name?: string | null;
  /** A guess, not a saved category: drawn with a dashed outline. */
  suggested?: boolean;
  className?: string;
}) {
  const key = name?.trim().toLowerCase();
  const empty = !key || key === 'uncategorized';
  const glyph = empty ? null : (GLYPHS[ALIASES[key] ?? key] ?? FALLBACK);

  const tint = glyph
    ? ({ '--glyph': `oklch(0.66 ${glyph.chroma ?? 0.13} ${glyph.hue})` } as React.CSSProperties)
    : undefined;

  return (
    <span
      aria-hidden="true"
      data-slot="category-glyph"
      style={tint}
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-xl',
        glyph
          ? 'bg-[color-mix(in_oklab,var(--glyph)_16%,transparent)] text-[var(--glyph)]'
          : 'border border-dashed border-border text-muted-foreground',
        suggested && 'outline-1 outline-offset-2 outline-dashed outline-[var(--glyph)]',
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph ? glyph.art : UNCATEGORIZED}
      </svg>
    </span>
  );
}
