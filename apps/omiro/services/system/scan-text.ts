import * as ImagePicker from 'expo-image-picker';

import OmiroSystem from '~/modules/omiro-system';

export function appendScannedText(current: string, scanned: string): string {
  const text = scanned.trim();
  if (!text) {
    return current;
  }
  const existing = current.trimEnd();
  return existing ? `${existing}\n\n${text}` : text;
}

export async function scanTextFromLibrary(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? OmiroSystem.recognizeText(asset.uri) : null;
}
