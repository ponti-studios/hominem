import { logger } from '@hominem/telemetry';

type MarkdownComponent = typeof import('react-native-markdown-display').default;

async function loadMarkdown() {
  const mod = await import('react-native-markdown-display');
  return mod.default;
}

let markdownPromise: Promise<MarkdownComponent | null> | null = null;

export function getMarkdownComponent(): Promise<MarkdownComponent | null> {
  if (!markdownPromise) {
    markdownPromise = loadMarkdown().catch((error) => {
      markdownPromise = null;
      logger.warn('[MessageContent] Failed to load react-native-markdown-display', { error });
      return null;
    });
  }
  return markdownPromise;
}

export function preloadMarkdown(): void {
  void getMarkdownComponent();
}
