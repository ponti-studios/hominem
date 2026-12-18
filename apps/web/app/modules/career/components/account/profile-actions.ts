import type {
  AccountActionResult,
  BasicInfoFormValues,
  CertificationFormValues,
  SocialLinksFormValues,
} from '~/modules/career/lib/account/types';

async function submitProfileAction<TData = undefined>(
  formData: FormData,
): Promise<AccountActionResult<TData>> {
  const response = await fetch('/career/profile', {
    method: 'POST',
    body: formData,
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType?.includes('application/json');

  if (!response.ok) {
    const result: AccountActionResult<TData> = isJson
      ? await response.json()
      : { success: false, error: await response.text() };
    throw new Error(result.error || result.message || 'Request failed');
  }

  return isJson ? await response.json() : { success: true };
}

export async function updateProfileSlug(profileId: string, slug: string): Promise<void> {
  const formData = new FormData();
  formData.append('action', 'update-slug');
  formData.append('slug', slug);
  formData.append('profileId', profileId);

  await submitProfileAction<{ slug: string }>(formData);
}

export function updateProfileVisibility(
  checked: boolean,
): Promise<AccountActionResult<{ isPublic: boolean }>> {
  const formData = new FormData();
  formData.append('action', 'update-visibility');
  formData.append('isPublic', String(checked));

  return submitProfileAction<{ isPublic: boolean }>(formData);
}

export async function deleteProfileDocument(fileId: string): Promise<void> {
  const formData = new FormData();
  formData.append('action', 'delete-document');
  formData.append('fileId', fileId);

  const result = await submitProfileAction(formData);
  if (result.success === false) {
    throw new Error(result.error || 'Failed to delete file');
  }
}

export async function uploadProfileImage(croppedImageBlob: Blob): Promise<string | undefined> {
  const formData = new FormData();
  formData.append('image', croppedImageBlob, 'profile-image.jpg');
  formData.append('action', 'upload-profile-image');

  const result = await submitProfileAction<{ imageUrl: string }>(formData);
  return result.data?.imageUrl;
}

export function saveProfileBasics(values: BasicInfoFormValues) {
  const formData = new FormData();
  formData.append('action', 'update-basics');
  formData.append('profileData', JSON.stringify(values));

  return submitProfileAction(formData);
}

export function saveProfileSocialLinks(values: SocialLinksFormValues) {
  const formData = new FormData();
  formData.append('action', 'update-social-links');
  formData.append('socialLinksData', JSON.stringify(values));

  return submitProfileAction(formData);
}

export function addProfileCertification(values: CertificationFormValues) {
  const formData = new FormData();
  formData.append('action', 'add-certification');
  formData.append('name', values.name);
  formData.append('issuingOrganization', values.issuingOrganization);
  if (values.issueDate) formData.append('issueDate', values.issueDate);

  return submitProfileAction(formData);
}

export async function deleteProfileCertification(id: string): Promise<void> {
  const formData = new FormData();
  formData.append('action', 'delete-certification');
  formData.append('id', id);

  const result = await submitProfileAction(formData);
  if (result.success === false) {
    throw new Error(result.error || 'Failed to remove certification');
  }
}

export interface ResumePdfResult {
  success?: boolean;
  pdfUrl?: string;
  message?: string;
}

export async function requestResumePdf(
  workerUrl: string,
  profileUrl: string,
  ownerUserId: string,
): Promise<{ ok: boolean; result: ResumePdfResult }> {
  const response = await fetch(workerUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: profileUrl,
      ownerUserid: ownerUserId,
    }),
  });

  if (!response.ok) {
    const result: ResumePdfResult = await response.json();
    return { ok: false, result };
  }

  const result: ResumePdfResult = await response.json();
  return { ok: true, result };
}
