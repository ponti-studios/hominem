import { vi } from 'vitest';

process.env.EXPO_PUBLIC_API_BASE_URL ??= 'http://localhost:4040';

Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: false });
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('expo-sqlite', () => ({
  openDatabaseSync: () => {
    throw new Error('expo-sqlite is not available in unit tests');
  },
}));

vi.mock('expo-crypto', () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}));

vi.mock('expo-notifications', () => ({}));

vi.mock('expo-glass-effect', async () => ({
  GlassView: (await import('./mocks/surface')).surfaceModuleMock.Surface,
}));

vi.mock(
  '~/components/ui/app-text',
  async () => (await import('./mocks/surface')).appTextModuleMock,
);
vi.mock('~/components/ui/surface', async () => (await import('./mocks/surface')).surfaceModuleMock);
vi.mock(
  '~/components/ui/pressable-scale',
  async () => (await import('./mocks/surface')).pressableScaleModuleMock,
);

vi.mock('~/modules/omiro-system', () => ({
  default: {
    addListener: () => ({ remove: () => undefined }),
    clearSpotlight: async () => undefined,
    consumePendingLink: () => null,
    indexSpotlightItems: async () => undefined,
    recognizeText: async () => '',
    removeSpotlightItems: async () => undefined,
    renderPdf: async () => '',
  },
}));

vi.mock('~/modules/watch-bridge', () => ({
  default: {
    activate: () => undefined,
    addListener: () => ({ remove: () => undefined }),
    completeRecording: () => undefined,
    discardRecording: () => undefined,
    endProcessing: () => undefined,
    getLinkState: () => 'CONNECTED',
    sendCommandToWatch: async () => undefined,
    setStatus: () => undefined,
  },
}));
