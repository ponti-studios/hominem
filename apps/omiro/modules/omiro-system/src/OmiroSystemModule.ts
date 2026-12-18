import { requireNativeModule } from 'expo';

export type SpotlightItemKind = 'chat' | 'note';

export interface SpotlightItem {
  id: string;
  kind: SpotlightItemKind;
  title: string;
  body?: string | null;
  updatedAt?: string | null;
}

type OmiroSystemModuleType = {
  consumePendingLink(): string | null;
  indexSpotlightItems(items: SpotlightItem[]): Promise<void>;
  removeSpotlightItems(identifiers: string[]): Promise<void>;
  clearSpotlight(): Promise<void>;
  recognizeText(uri: string): Promise<string>;
  renderPdf(fileName: string, html: string): Promise<string>;
  addListener(
    eventName: 'onLink',
    listener: (event: { path: string }) => void,
  ): { remove: () => void };
};

export default requireNativeModule<OmiroSystemModuleType>('OmiroSystem');
