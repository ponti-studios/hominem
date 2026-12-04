# Auth surfaces

Every door into Hominem looks the same: the hosted login page, Omiro, Still and
Thames (all three render `SignInScreen` from `@ponti-studios/ui/native`), and
`HominemAuthUI` for Swift surfaces.
One palette, one radius, one mark, one set of words and errors. The hosted
login (`services/api/src/routes/login/app`) is the reference; when a surface
disagrees with it, the surface changes.

## Palette

The values live once, in `@ponti-studios/ui`'s token source
(`src/styles/tokens/source/light.tokens.json` and `dark.tokens.json`, DTCG).
Nothing in this repo holds a copy: the app renders `SignInScreen` from
`@ponti-studios/ui/native` and the hosted login imports ui's stylesheet. A
colour or copy change is a ui release, not a diff here. See
[design-system-strategy.md](design-system-strategy.md).

The roles are `background`, `card`, `panel`, `text`, `muted`, `primary`,
`primary-text`, `border`, `danger`, `danger-background`, plus `radius`. Two
carry rules:

- `panel` must stay a step lighter than `card` in dark. When they matched, an
  idle chip on a dark field vanished.
- Nothing outside the token files names a colour or a radius.

## Shape

- **Radius 12 everywhere.** Fields, inset buttons, code tiles, primary
  buttons, alerts. No lozenges and no full pills: a 64pt capsule makes the
  label above and the hint below look detached from the control.
- **Focus is one outline**, a 1px ring on the border colour. Never a 3px halo.
- **A control that cannot act yet is a sand chip**, not a faded green one:
  `panel` behind a `primary` icon or label. It fills with `primary` (and
  `primaryText`) the moment it can. Fading a green disc read as broken.
- **One left edge** for a field's label, the field, and its hint. Type inside
  a field insets 16 from its edge.
- Controls keep a press response (a 0.96 scale) but never change size when
  they become ready.

## Mark

Monotone's die-cut head, on the `background` ground, beside the Hominem
wordmark. It carries a white sticker edge; keep it — that edge is what makes
it read as a sticker rather than a boxed logo. The art is transparent and
trimmed:

- `apps/omiro/assets/images/hominem-mark.webp` (512 × 459, lossless) for the app.
- `services/api/src/routes/login/app/hominem-mark.webp` for the hosted pages.

The app renders it with `expo-image`, because React Native's own `Image` does
not decode WebP on iOS. The hosted pages import the WebP through Vite.

`services/api/public/logo.hominem.*` (the pink foil H) stays the product logo
for favicons and social cards; it is not an auth mark.

## Words

- Email step: title **Sign in**, label **Email address**, placeholder
  `you@example.com`, button **Send me a code** (arrow, `aria-label`).
- Hint ladder, exactly: `Type your email` → `No spaces, please` →
  `Add the @` → `Now the domain` → `Add the extension, like .com` →
  `Finish the extension` → `Looks good. Press enter to send` (or
  `Check the address` when the address is structurally complete but invalid).
- Code step: no heading. `We sent a six-digit code to <address>.` above six
  tiles, then **Verify**, then centred **Resend code** / **Change email**.
  The resend label holds the width of its longest countdown
  (`Resend code in 30s`) so ticking never moves the row.
- Errors: `Email is required.`, `Enter a valid email address.`,
  `Too many codes requested. Wait a few minutes and try again.`,
  `Unable to send a verification code. Try again.`,
  `Enter the six-digit verification code.`,
  `Verification failed. Check your code and try again.`

A code step's sixth digit submits; **Verify** is the same call for a tap.

## Where each surface stands

| Surface | Implementation | Status |
| ------- | -------------- | ------ |
| Hosted login | `services/api/src/routes/login/app` | palette, 12 radius, sand chip, Monotone mark |
| Omiro | `SignInScreen` from `@ponti-studios/ui/native`, wrapped in `apps/omiro/app/(auth)/index.tsx` | kit screen, app copy and fonts |
| Still | `SignInScreen` from `@ponti-studios/ui/native` | kit screen |
| Thames | `SignInScreen` from `@ponti-studios/ui/native` in the memory sheet | kit screen |
| `HominemAuthUI` | `hominem-swift/packages/hominem-auth/Sources/HominemAuthUI/SignInView.swift` | palette, 12 radius, sand chip, Monotone mark |
| Spill | — | location unknown; add it here when it exists |
