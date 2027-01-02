import { getDocumentAsync } from 'expo-document-picker';

const MB = 1024 * 1024;

export interface PickedDocument {
  blob: Blob;
  name: string;
  type: string;
}

const RESUME_TYPES = ['application/pdf'];
const FILE_TYPES = [
  ...RESUME_TYPES,
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];

// The API takes bodies up to 25 MB, and the multipart wrapper needs part of that.
const LIMITS = {
  file: { maxMegabytes: 24, types: FILE_TYPES },
  resume: { maxMegabytes: 10, types: RESUME_TYPES },
};

/** Shows the system file picker. Null when the person backs out of it. */
export async function pickDocument(kind: keyof typeof LIMITS): Promise<PickedDocument | null> {
  const { maxMegabytes, types } = LIMITS[kind];
  const result = await getDocumentAsync({ type: types });
  const asset = result.assets?.[0];
  if (!asset) {
    return null;
  }
  const blob = await (await fetch(asset.uri)).blob();
  if (blob.size > maxMegabytes * MB) {
    throw new Error(`Choose a file under ${maxMegabytes} MB`);
  }
  const type = asset.mimeType ?? blob.type;
  return {
    blob: blob.type === type ? blob : blob.slice(0, blob.size, type),
    name: asset.name,
    type,
  };
}

export function documentForm(field: string, { blob, name }: PickedDocument) {
  const form = new FormData();
  form.append(field, blob, name);
  return form;
}
