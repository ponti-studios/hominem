# Design system strategy

One token source per brand, generated into every surface. No screen, stylesheet
or view holds a colour or radius of its own.

## The problem this replaces

The auth screen alone had four hand-kept copies of the same palette: CSS
variables in the hosted login, an object in Omiro, inline styles in
`ponti-rnkit`, and system colours in `HominemAuthUI`. Changing "forest green"
meant finding all four, and they had already drifted apart (a full-height pill
on the web, `#6B4FC4` in the RN kit). Every new product would add a fifth.

## The shape

```
brand tokens (DTCG JSON)  ──►  one generator  ──►  CSS custom properties   (web)
                                                   typed constants         (React Native)
                                                   Swift palette + shape   (iOS)
```

- **Roles are stable, values are per brand.** A token name (`background`,
  `primary`, `radius`) means the same thing in every product. A brand file
  supplies its values. A surface never names a brand; it asks for a role.
- **The values live in one file per brand**, in DTCG form:
  `packages/design-tokens/tokens/*.tokens.json`. Reviewing a colour change is
  reviewing one diff.
- **One generator owns every output.** `packages/design-tokens/scripts/build.mjs`
  writes the app palette, the login's CSS variables and a Swift palette. Adding
  a platform means adding an emitter, not another copy of the values.
- **Generated files are committed and gated.** `pnpm tokens:check` (in
  `pnpm run check`) fails when a generated artifact no longer matches the
  source, so the copy cannot quietly drift again.

## Where the system lives

| Layer | Home | Owner of |
| ----- | ---- | -------- |
| Foundations and role names | `@ponti-studios/ui` (`src/styles/tokens`, DTCG + Style Dictionary) | the scale: spacing, radius, type, motion, semantic roles |
| Brand values | each product repo (`tokens/*.tokens.json`) | its palette, its mark, its type pairing |
| Generator and emitters | `@ponti-studios/ui` (published as a `ponti-tokens` bin) | CSS, TS, Swift, and later Flutter output |
| Components | per platform kit: `@ponti-studios/ui` (web), `@ponti-studios/rnkit` (RN), `HominemAuthUI` (Swift) | the contract: variants, sizes, states |
| Screens | each product | composition only: which component, which copy, which data |

This repo carries the working prototype in `packages/design-tokens`. When the
`ponti-tokens` bin ships from `@ponti-studios/ui`, the source files move there
and consumers keep the same generated-file imports; nothing else changes.

## Copy and assets are part of the same contract

Tokens keep the look in one place; the words and the mark need the same
treatment or they drift next.

- **Copy.** The auth vocabulary ("Send me a code", the hint ladder, the six
  error strings) is one `copy/auth.json` next to the token files, generated
  into the app's translations, the login page's strings and a Swift
  `AuthCopy`. A wording change is a one-file diff, not a hunt through three
  translation tables.
- **Assets.** The mark ships from the design package (`@ponti-studios/ui` for
  web, `rnkit` for React Native, the Swift package for iOS). A product imports
  it; it does not carry its own copy of the file. Today this repo keeps two
  copies (`apps/omiro/assets/images/hominem-mark.webp`,
  `services/api/src/routes/login/app/hominem-mark.webp`) until the kit ships
  one.

## Rules

1. A component reads tokens. It never takes a colour, radius or font as a
   literal.
2. A screen composes components. It never styles a control it did not build.
3. A brand change edits the token file and runs `pnpm tokens:build`.
   Generated files are never hand-edited.
4. A new platform gets an emitter, not a new palette.
5. Auth, onboarding and any other "same screen in every product" flow lives in
   the kit, so one change reaches every product at once.

## Enforcement

- `pnpm tokens:check` in every repo's pre-push gate (already in this repo's
  `check:all`).
- A literal check: no hex or `rgb()` in a surface's source, no radius number
  outside a token file. Omiro already bans hex outside `components/theme/`; the
  same script generalises to every consumer.
- Review gate: a UI change that adds a value instead of a token is rejected,
  the way a failing test is.

## Migration order

1. **Auth** — done here: app palette, login CSS variables and Swift output from
   one source; radius is a token, not a number.
2. **Hosted web theme** — move the login's remaining Tailwind literals onto the
   generated variables.
3. **`ponti-rnkit`** — generate its palette, then make `SignInScreen` the same
   contract as the app's screen.
4. **`hominem-swift` / `HominemAuthUI`** — consume the generated Swift palette;
   Thames inherits it.
5. **Spill and every later product** — a brand token file and the kit, nothing
   else.

## Non-goals

- No per-product component forks. A product that needs a different flow owns
  the screen, but its controls still come from the kit.
- No generated CSS inside a published package's own bundle in two forms: web
  consumers get custom properties, not a compiled palette per brand.
