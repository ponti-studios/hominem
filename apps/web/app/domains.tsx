/**
 * The domain registry, and the sub-app contract it enforces. `apps/web` renders; the API owns data,
 * authorization, AI, queues and storage. A sub-app (Finance, Career, Tasks, Collections) is a route
 * subtree plus a self-contained module, not a second app: it may import shared UI, shared types and
 * the RPC client, and never `@hominem/db`, `@hominem/queues`, `@hominem/storage` or a `*-services`
 * package (so apps/web/package.json carries none of them).
 *
 * Layout: routes/<domain>*.tsx are the route modules (domain layout, auth guard); modules/<domain>/
 * holds components, hooks (useQuery/useMutation wiring only) and lib (formatting, local state, view
 * models). Only a route module imports its components, and only routes.ts decides where they mount.
 * No cross-domain imports; promote shared UI to app/components/ one component at a time. The
 * platform shell owns navigation, identity and notifications: domains register here, the shared
 * dock renders them, and the active domain's sections are one tab row at the top of its pages. A
 * sub-app adds no second nav surface, no <html> document, no QueryClientProvider or Toaster, and no
 * `/auth/*` (web's routes/auth and /logout are the only auth surfaces; hosted login returns through
 * `webAuthConfig.allowedPrefixes` in lib/hosted-auth.server.ts, which must list every new prefix or
 * a logged-out deep link bounces to /tasks).
 *
 * URLs: each sub-app owns /<domain>/*; root paths stay platform-owned (/tasks, /collections,
 * /settings) and no sub-app claims a root-level generic noun. `/` redirects to /tasks. Career's
 * public profile stays at /p/:slug, outside routes/_authenticated.tsx. Career's content profile is
 * /career/profile; account screens collapse into the platform /settings. `/chat` is a temporary
 * assistant-ui spike backed by Hominem's chat API; other demo or prototype routes are not supported.
 *
 * Data: two patterns per page, never mixed in one route module. Client query (default): useQuery
 * and useMutation over useApiClient(). SSR loader (only when the server must know, such as
 * first-paint data or auth redirects): resolve userContext and call the API through
 * createServerHonoClient with HOMINEM_INTERNAL_API_URL. Derive response types with
 * InferResponseType, never hand-write and cast. After any API route change run
 * `pnpm --filter @hominem/api build`, because packages/rpc resolves against the emitted
 * declarations.
 *
 * Styling: web owns the single token boot script and `data-color-system`. Sub-apps do not repaint
 * it; Finance's palette is a scoped accent on `data-domain="finance"`, never a global override or a
 * forced dark scheme. This registry only maps domains to nav, home and capability. It is not a
 * second source of authorization (API scopes are) or of capabilities (CAPABILITIES in the API is).
 * No runtime plugin loader, module federation or per-domain bundles beyond route-level splitting.
 */
import { Briefcase, Library, ListTodo, MapPin, Wallet, type LucideIcon } from 'lucide-react';

// The platform's domain registry. One list drives the sidebar, the topbar
// breadcrumbs, the command palette, and intent-prefetch. `enabled` is false
// until a domain's routes actually exist in this app.
type SubNavItem = {
  label: string;
  path: string;
  end?: boolean;
  keywords?: string[];
};

export type Domain = {
  id: 'tasks' | 'collections' | 'finance' | 'career' | 'places';
  label: string;
  tagline: string;
  path: string;
  icon: LucideIcon;
  keywords: string[];
  subNav: SubNavItem[];
  enabled: boolean;
};

export const DOMAINS: readonly Domain[] = [
  {
    id: 'tasks',
    label: 'Tasks',
    tagline: 'Things to do, scheduled or not',
    path: '/tasks',
    icon: ListTodo,
    keywords: ['todo', 'do', 'schedule', 'today', 'plan'],
    subNav: [
      { label: 'Open', path: '/tasks', end: true, keywords: ['pending', 'todo'] },
      { label: 'Completed', path: '/tasks/completed', keywords: ['done', 'finished'] },
      { label: 'All', path: '/tasks/all', keywords: ['everything'] },
    ],
    enabled: true,
  },
  {
    id: 'collections',
    label: 'Collections',
    tagline: 'Notes and sets worth keeping',
    path: '/collections',
    icon: Library,
    keywords: ['notes', 'sets', 'library', 'saved'],
    subNav: [
      { label: 'All', path: '/collections', end: true, keywords: ['everything'] },
      { label: 'Shared', path: '/collections/shared', keywords: ['collaborate', 'team'] },
    ],
    enabled: true,
  },
  {
    id: 'places',
    label: 'Places',
    tagline: 'Places you love, lists you share',
    path: '/places',
    icon: MapPin,
    keywords: ['places', 'lists', 'visits', 'invites', 'restaurants', 'coffee', 'saved', 'map'],
    subNav: [
      { label: 'Explore', path: '/places', end: true, keywords: ['places', 'saved', 'home'] },
      { label: 'Lists', path: '/places/lists', keywords: ['collections', 'shared'] },
      { label: 'Invites', path: '/places/invites', keywords: ['collaborate', 'friends'] },
      { label: 'Visits', path: '/places/visits', keywords: ['history', 'log'] },
    ],
    enabled: true,
  },
  {
    id: 'finance',
    label: 'Finance',
    tagline: 'Money in, money out, runway ahead',
    path: '/finance',
    icon: Wallet,
    keywords: ['money', 'spending', 'accounts', 'runway', 'reconcile', 'transfers', 'budget'],
    subNav: [
      { label: 'Overview', path: '/finance', end: true, keywords: ['home', 'summary'] },
      {
        label: 'Analytics',
        path: '/finance/analytics',
        keywords: ['spending', 'charts', 'runway', 'burn', 'forecast'],
      },
      {
        label: 'Accounts',
        path: '/finance/accounts',
        keywords: ['banks', 'balances', 'reconcile', 'fix balance', 'match bank', 'true up'],
      },
      {
        label: 'Planner',
        path: '/finance/planner',
        keywords: ['afford it', 'can i afford', 'buy', 'plan', 'forecast', 'cash'],
      },
      {
        label: 'Transactions',
        path: '/finance/transactions',
        keywords: ['ledger', 'categorize', 'uncategorized', 'transfers', 'link transfer'],
      },
    ],
    enabled: true,
  },
  {
    id: 'career',
    label: 'Career',
    tagline: 'Work, proof, and what comes next',
    path: '/career',
    icon: Briefcase,
    keywords: ['work', 'job', 'resume', 'applications', 'profile', 'skills'],
    subNav: [
      { label: 'Overview', path: '/career', end: true, keywords: ['home', 'summary'] },
      { label: 'Profile', path: '/career/profile', keywords: ['about', 'bio'] },
      { label: 'Work', path: '/career/work', keywords: ['experience', 'jobs'] },
      { label: 'Projects', path: '/career/projects', keywords: ['portfolio', 'work samples'] },
      { label: 'Skills', path: '/career/skills', keywords: ['stack', 'abilities'] },
      { label: 'Testimonials', path: '/career/testimonials', keywords: ['praise', 'references'] },
      { label: 'Applications', path: '/career/applications', keywords: ['jobs', 'pipeline'] },
    ],
    enabled: true,
  },
];

export const ENABLED_DOMAINS = DOMAINS.filter((domain) => domain.enabled);
