# @thecharlesponti/waveform-react-native

React Native / Expo binding for the Waveform voice orb. It renders the SwiftUI orb from
`WaveformUI` (`SpectrumOrbView`) and feeds it audio analysis from `WaveformCore`, both from the
[`charlesponti/waveform`](https://github.com/charlesponti/waveform) Swift package.

## Install

Inside this monorepo, Omiro depends on the workspace package:

```json
"@thecharlesponti/waveform-react-native": "workspace:*"
```

Add the package's Expo config plugin to `app.config.js` / `app.json`:

```js
plugins: ['@thecharlesponti/waveform-react-native'];
```

The plugin attaches `WaveformCore` and `WaveformUI` from the `charlesponti/waveform` Swift package
(`0.5.4`) to the `WaveformOrb` pod during prebuild. Set `WAVEFORM_PACKAGE_PATH=/path/to/waveform` to
build against a local Swift package checkout.

Requires iOS 18+, Expo 58+, React 18+ and React Native 0.76+. The host app owns
`NSMicrophoneUsageDescription` and its audio session.

## Usage

```tsx
import { VoiceOrb } from '@thecharlesponti/waveform-react-native';

<VoiceOrb state="listening" input={{ kind: 'microphone' }} size={88} tint="#2f6f4e" />;

<VoiceOrb state="speaking" input={{ kind: 'file', uri: fileUri }} size={64} tint="#2f6f4e" />;
```

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `state` | `'idle' \| 'listening' \| 'thinking' \| 'speaking'` | `'idle'` | Motion preset |
| `input` | `{ kind: 'none' } \| { kind: 'microphone' } \| { kind: 'file'; uri: string }` | `{ kind: 'none' }` | Spectrum source |
| `size` | `number` | `64` | Side length in points |
| `tint` | `string` | system mint | Dot colour |
| `paused` | `boolean` | `false` | Freeze input and motion |
| `style` | `StyleProp<ViewStyle>` | — | Layout around the orb |
| `testID` | `string` | — | Test identifier |
| `accessibilityLabel` | `string` | — | Omit to keep the orb decorative |
| `onError` | `(event: { code: string; message: string }) => void` | — | Input failures |

`{ kind: 'file' }` analyses the given local audio file and replays its spectrum at listening speed;
it does not play audio. The app keeps ownership of playback.
