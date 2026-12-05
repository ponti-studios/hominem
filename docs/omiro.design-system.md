# Omiro design system

Omiro looks like Hominem on the web: same palette, same shapes, same page
headers, same floating dock. Screens compose the tokens and primitives below;
they do not define their own colors, radii or type.

Two layers:

1. **Page.** `background` (cream in light, deep green-black in dark), with
   content in `card` fills edged by a hairline `border`. Rows and cards are flat.
2. **Floating chrome.** The dock, composer, floating header buttons, toasts and
   popups are a solid `Surface`: card fill, hairline border, one soft shadow.
   No blur, translucency or gradients.

## Tokens (`apps/omiro/components/theme/tokens.ts`)

Colors come from `colorThemes` in `@ponti-studios/ui/tokens`, the same source
web uses. `tokens.ts` only maps those roles onto the names screens use, so a
palette change happens in the kit, not here.

| Group   | Tokens                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| Page    | `background`, `card`, `popover`, `muted`, `secondary`, `border`, `input` (control outlines), `ring`                 |
| Text    | `foreground`, `mutedForeground`, `tertiary`, `primaryText` (accent-colored text)                                    |
| Action  | `primary` (forest green, mint in dark) with `primaryForeground`; `accent` / `accentForeground`                      |
| Status  | `destructive`, `destructiveForeground`, `destructiveSubtle`, `destructiveText`, `success`, `warning`, `warningText` |
| Scrim   | `overlayScrim` (dims what is behind a sheet or a swipe), `scrimForeground` (text and icons on a dark image scrim)   |
| Charts  | `chart1` to `chart5`                                                                                                |
| Radii   | `sm 8`, `md` and `lg` 12 (controls), `xl` and `2xl` 24 (cards, sheets), `pill` (badges, dots)                       |
| Shadows | `float`, only under chrome that floats over content                                                                 |
| Type    | Geist, titles at 600. `overline` is the uppercase Geist Mono label above page titles and sections                   |

`tests/components/theme/tokens.test.ts` enforces WCAG AA contrast for the
text/fill pairs in light and dark. Add a pair there when you add a token that
carries text. The same file is the design boundary: it fails on color literals
outside `components/theme/`, on `expo-glass-effect`, on `backgroundImage` and
on 800 or 900 font weights.

## Layout

- **Root screens** (Chat, Notes, Tasks) start with `RootHeader`: the drawer
  button, a primary dot with a mono eyebrow, and a large title. It is web's
  page header (`components/ui/page-header.tsx`). Search sits under it in a
  `TextField`. Root tab stacks hide the native navigation bar.
- **Dock.** `components/navigation/app-dock.tsx` renders the kit's
  `NativeDock` as the tab bar: Chat, Notes, Tasks, then Settings in the account
  slot. `getDockMetrics` is the one place that knows its height.
- **Compose.** The compose button sits under the content, right-aligned above
  the dock, and opens into the composer.
- **Detail screens** use `FloatingHeader`: a back or close button on the left,
  actions on the right. In `overlay` mode it is a solid bar the content scrolls
  under.

## Motion (`apps/omiro/services/motion/native-motion.ts`)

Motion is spring-first, named after the SwiftUI presets it matches:

| Preset   | Use                                                       |
| -------- | --------------------------------------------------------- |
| `snappy` | Presses, toggles, chips, anything that answers a touch    |
| `smooth` | Sheets, docks and bars changing size or place             |
| `bouncy` | Arrivals worth noticing: a new row, a toast, a completion |

- Everything pressable scales down on touch (`PressableScale`, 0.96) and
  springs back; it does not just dim.
- Lists open their detail screen with the system zoom transition from the row.
- Symbols animate with SF Symbol effects (bounce, replace), not custom drawing.
- Haptics mark a commit (send, complete, delete), not a touch.
- Reduce Motion replaces every transform with a short fade.

## Primitives (`apps/omiro/components/ui`)

- `Surface`: the floating chrome fill described above.
- `PageHeader`: eyebrow, title, optional leading and trailing actions.
- `PressableScale`: the press feedback every control is built on.
- `Button`: `size` `sm | md | lg`; variants `primary`, `secondary`,
  `destructive`, `outline`, `ghost`, `floating`.
- `IconButton`: `size` `sm | md | lg`; variants `bordered`, `plain`, `solid`,
  `tonal`, `floating`.
- `Chip`: pill with optional icon; tones `selected`, `tonal`, `outline`, `card`.
- `Checkbox`: round, filled `primary` when done, with a UI-thread pop.
- `BottomSheet`: the modal surface (scrim, spring slide, drag to dismiss).
- `TextField`, `ListRow`, `EmptyState`: tokenized radii.

## Rules

- No color literals outside `components/theme/`. Add a token instead.
- Use a radius token for any surface. Tiny elements (dots, skeleton lines, 2 to
  6 px bars) may use a number.
- Distinguish things by shape and fill, not hue alone.
- Text on a `primary` fill is `primaryForeground`.
- No blur shadows on repeated rows. Animate `transform` and `opacity` only, on
  the UI thread.

## Auth and launch surfaces

Sign-in is the hosted login wearing the app's native clothes: it borrows the
web page's palette, type and words.
The launch moment still belongs to the mascot.

**Sign-in screen.** `app/(auth)/index.tsx` renders `SignInScreen` from
`@ponti-studios/ui/native`: the kit owns the layout, the palette, the copy
defaults and the mark, while the app passes its own translations, Fraunces and
Geist through `copy` and `fonts`, and keeps its analytics, haptics and redirect.
Auth screens never read the restyle theme, so a theme change in the app never
touches sign-in. Never paste a hex into a screen.

**Sign-in mark.** `AuthMark` pairs the Monotone head — a die-cut sticker, kept
as a transparent 512px WebP at `assets/images/hominem-mark.webp` — with the
Hominem wordmark. It renders through `expo-image`, because React Native's own
`Image` does not decode WebP on iOS. The white sticker edge is part of the art:
on the cream ground it reads as something stuck on the paper, and on the dark
ground it glows like a sticker on a black lid.

**Launch.** The native splash (`expo-splash-screen`) is the mascot on its own,
centred on the sign-in ground at `LAUNCH_MASCOT_WIDTH`
(`components/auth/brand-layout.ts`, mirrored by `imageWidth` in
`app.config.js`; a test keeps the two equal). The in-app `LaunchOverlay` draws
the identical frame, so the native splash can be hidden the moment the mascot
is on screen without a visible swap. It says hello, waits for sign-in state and
the query cache to settle, then lifts the mascot away (450ms) — over the
sign-in screen when signed out, over the inbox when signed in. E2E runs
(`APP_ENV=e2e`) have no overlay.

**Sign-in.** One screen, `app/(auth)/index.tsx`, with two steps:

- Email: the hosted login's fused field — a serif address with a forest-green
  send button docked inside. The field takes the form's 12 radius rather than
  the web's full pill: a lozenge that tall leaves the label and hint floating
  away from it. The button is a quiet sand disc until the address looks valid,
  then fills green, and a hint under the field (aligned with the label, not the
  text inset) says what is missing ("Add the @", "Now the domain", and so on).
- Code: no heading, just "We sent a six-digit code to <address>." above the
  hosted login's six tiles (`OtpTiles`) laid over one real, transparent text
  input, so iOS can still autofill the code and backspace behaves normally.
  The sixth digit submits; **Verify** is the same call for a tap. Beneath it,
  centred, **Resend code** and **Change email**: the resend label is sized to
  its longest countdown so the tick down never moves the row.
- Errors sit in the hosted login's danger alert above the form, in its words.
  Sending is rate-limited by the server; its message shows as it arrives.
- Resend is disabled for `RESEND_COOLDOWN_SECONDS` (30) after a send.
- A successful sign-in holds the route guards for `SUCCESS_HOLD_MS` so the
  tiles can land green before the inbox.
- An emailed link `verify?email=...&token=...` rewrites to this screen and
  opens on the code step with the code submitted (`+native-intent.ts`).

**Mascot.** It opens the app and leaves with the launch overlay; it no longer
stands over the form. `AuthMascot` keeps the float and the hello bounce for
that moment.

Motion follows the rules above (transform and opacity only, on the UI thread).
Reduced motion drops the launch lift and the mascot's float.

Not handled: right-to-left layout. The app does not support RTL yet; the tile
row reads left-to-right so a code stays in order either way.
