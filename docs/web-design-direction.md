---
title: Web design direction
summary: Mandatory design contract for the Hominem web app, on the studio identity.
type: guide
status: active
owner: charlesponti
tags: [design, web, interface]
related: [authentication.md, billing.md]
updated: 2026-12-04
---

# Web design direction

The studio identity in `@ponti-studios/ui` defines the visual language for
`apps/web`. This contract is mandatory for every route, feature, shared
component, and Storybook example. There is one identity; product areas do not
get their own palettes or visual identities. The values and the rules that
protect them live in [design-system-strategy.md](design-system-strategy.md).

This contract governs presentation only. Preserve each page's routes,
navigation, content, permissions, and behavior unless the product owner
explicitly changes them. Match the visual language, not the billing page's
information architecture.

Navigation is one floating dock at the bottom of every screen, on desktop and
mobile alike: the studio mark as home, the root domains as icons, search, and
the account menu. There is no sidebar and no app header. Icons carry the
destinations; each one announces its name and shows it on hover and focus.

The active domain's own sections live in a single horizontal tab row at the top
of that domain's pages (Finance: Overview, Analytics, Accounts, …), driven by
the same `domains.ts` registry. The dock carries the domains; the tab row
carries the pages under the active one. Nothing else may add a navigation
surface.

The dock's magnifier and `⌘K` open the same command palette. It searches
transactions, accounts, destinations, and actions in one place. On the
Transactions page, its filter panel edits URL-backed ledger filters. Do not add
a second Finance search dialog or an inline transaction search field.

The active dock destination sits on the `secondary` surface; the active domain
tab is marked with a primary underline. Both use roles, never literals.

## Non-negotiable visual rules

- The page ground, ink and surfaces are `@ponti-studios/ui`'s tokens. Read them
  through classes and roles; never put a colour literal in route or component
  markup, and never re-declare a palette in this app.
- Use the kit's type stacks. Mono is for compact metadata, short section labels
  and action labels; do not add display, pixel, terminal, or decorative
  typefaces.
- Controls take radius 12 (`rounded-xl`); badges are `rounded-full`. Do not
  invent a radius.
- Create hierarchy with type size, weight, spacing, alignment, and thin neutral
  rules. Keep content on a shared readable column and leave room between
  sections.
- Prefer plain sections and rows. Use a pale neutral rectangular surface only
  when it groups related data or a cohesive read-only summary. Do not wrap
  every section or row in a card.
- The primary action is `primary` with `primary-foreground`; secondary actions
  use the outline or secondary surface. Keep boundaries, keyboard focus,
  disabled states, and 44 px minimum touch targets clear.
- Use sentence case for titles and body text. Uppercase is limited to brief
  mono labels and action text. Use tabular numerals for money, counts, dates,
  and limits.
- Keep layouts responsive by reducing outer padding and stacking content in
  reading order. Never introduce horizontal page scrolling or shrink body text
  to force a fit.

## Prohibited visual treatments

Do not use color as decoration. The only color exceptions are semantic status
colors for success, warning, destructive, or other established meaning, and
data visualization where distinct series are necessary to read the data.
These exceptions must use existing semantic tokens and never become a page or
feature palette.

The following are prohibited throughout `apps/web`, including Storybook:

- Neon accents, multi-color accents, gradients, aurora, glow, bloom, or
  luminous text and borders.
- Cyberpunk, Matrix, terminal, arcade, glitch, scanline, pixel-grid, or
  sci-fi visual motifs.
- Decorative gradients, glow, texture, ambient backgrounds, or animated
  chrome.
- Decorative shadows on page content or excessive rounded panels.
- Feature-specific themes, per-domain colors, hard-coded color values, or
  local replacements for shared components and tokens.

The transaction editor is a centered floating glass modal. Give it a
translucent popover surface, backdrop blur, a fine border, rounded corners, and
a restrained shadow so it reads clearly above the ledger. Keep the page and
ledger surfaces plain.

Motion is limited to feedback that explains an interaction or state change.
Keep it brief, preserve reduced-motion behavior, and do not animate ambient
decoration.

The Transactions ledger settles in over 240 ms and only the first five rows
stagger in at 24 ms intervals. Selection feedback and the transaction modal
animate their state changes. Keep transaction values still after entry, and
reduce motion to a short opacity fade without positional movement. The command
palette uses a brief fade and its filter panel animates open or closed; reduced
motion must keep both interactions calm.

## Theme tokens

Use the semantic roles the kit exposes (`background`, `card`, `secondary`,
`muted`, `primary`, `destructive`, `success`, `warning`, `text-primary`,
`text-secondary`, `border-default`, `control-border`, `chart-*`). If the system
is missing a role, add it in `@ponti-studios/ui`'s token source and show it in
its Storybook before using it. Do not create aliases or one-off values in a
feature.

The values live in `@ponti-studios/ui` (`src/styles/tokens/source`); read
[design-system-strategy.md](design-system-strategy.md) for the contract that
keeps them there. `apps/web/app/app.css` imports the package and adds motion
only — it declares no palette.

## Composition and content

1. Start with a short, direct page title. Add one supporting sentence only
   when it explains a choice or consequence.
2. Put the main task or information directly after the heading.
3. Separate related sections with spacing and a fine rule. Use a quiet surface
   only for cohesive read-only data.
4. Use one primary action per decision point. Apply destructive styling only
   to destructive actions.
5. Present usage before commentary. Pair meters with accessible labels and
   numeric values; omit meters for concepts with no finite limit.

Do not add generic introductions, decorative badges, redundant labels, or
dashboard widgets. Keep necessary information and controls intact.

### Page frame and route headers

- Every signed-in page sits in one column, `PageFrame`, which the app layout
  applies along with the section nav, scrolling and the space above the dock.
  Pages never set their own max-width or outer padding. Forms and reading views
  use `NarrowColumn`, left-aligned inside the frame so the title does not move.
- Every page titles itself with `PageHeader`: a compact mono section label and
  its actions share the first row, then the title and any useful supporting
  sentence. The label is the domain ("Finance") on its pages, and the parent
  page on a child route, which also puts its back control before the label.
  Domain home pages are titled with the domain name.
- Every domain has a section nav, so titles start at the same height.
- The title matches the page's name in the navigation where there is one. Do
  not hide it or hand-roll an `h1`.
- Use the shared `AddButton` for compact add actions. It displays the plus icon
  and exposes the action name as its accessible label and tooltip.
- Explain the purpose of a status or invitation panel in its heading and empty
  state. Remove the panel only when its underlying workflow is removed.

## Shared components and Storybook

- Compose page UI from the existing exports in
  `apps/web/app/components/design/index.ts` and shared controls. Extend the
  shared component or token when a real need is missing; do not invent a
  route-local version.
- Storybook is the visual contract for the shared design system. Every shared
  component and state must use the same semantic tokens as the app. Stories
  must demonstrate neutral, success, warning, destructive, focus, disabled,
  loading, and empty states where relevant.
- Do not use Storybook to legitimize a visual exception. Remove obsolete
  themes, palettes, and stories when the system changes.
- The design boundary test in `apps/web/app/lib/design-boundary.test.ts` is a
  ratchet: new route UI must use shared components and semantic tokens. If an
  exception is needed, get product-owner approval and document the scoped
  exception here before implementing it.

## Restyle workflow

1. Read this contract and inspect the target page's current route, states,
   interactions, navigation, and responsive behavior.
2. Inspect the shared design exports, tokens, and Storybook before changing
   presentation.
3. Preserve the existing route, content meaning, permissions, and behavior.
4. Use the hierarchy above and the fewest shared components needed.
5. Review loading, empty, error, success, disabled, destructive, focus,
   keyboard, and narrow-screen states that apply to the page.
6. Update or add Storybook coverage for a changed shared component. Format the
   changed files and run the web package checks.

## Reference implementation

- Components, states and values: `@ponti-studios/ui`'s Storybook.
- Identity source: `@ponti-studios/ui` → `src/styles/tokens/source`.
- Shell: `apps/web/app/routes/layout.tsx` (dock) and
  `apps/web/app/components/shell/domain-nav.tsx` (domain sections).
- Shared component exports: `apps/web/app/components/design/index.ts`.
- Storybook examples: `apps/web/app/components/design/*.stories.tsx`.
