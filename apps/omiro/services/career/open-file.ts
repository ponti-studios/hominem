import * as FileSystem from 'expo-file-system/legacy';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';

import type { ApplicationFile } from './applications-schema';

const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'File';

/** Files kept in Omiro come back with a signed link; anything else is a link someone saved. */
const isStoredFile = (url: string) => url.includes('X-Amz-Signature=');

export async function openFile({ fileName, fileType, fileUrl }: ApplicationFile) {
  if (!/^https?:\/\//i.test(fileUrl)) {
    throw new Error('This link cannot be opened');
  }
  if (!isStoredFile(fileUrl)) {
    await Linking.openURL(fileUrl);
    return;
  }
  const { status, uri } = await FileSystem.downloadAsync(
    fileUrl,
    `${FileSystem.cacheDirectory}${encodeURIComponent(safeFileName(fileName))}`,
  );
  if (status !== 200) {
    throw new Error('This file is no longer stored');
  }
  await Sharing.shareAsync(uri, fileType ? { mimeType: fileType } : {});
}
