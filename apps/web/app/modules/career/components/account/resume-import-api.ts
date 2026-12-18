import { careerApiUrl } from '~/modules/career/lib/api-url';

export interface ResumeAnalysisResult {
  jobId?: string;
  fileUrl?: string;
  error?: string;
}

export async function requestResumeAnalysis(
  body: FormData,
): Promise<{ ok: boolean; result: ResumeAnalysisResult }> {
  const response = await fetch(careerApiUrl('/api/career/resume/analyze'), {
    method: 'POST',
    body,
    credentials: 'include',
  });

  if (!response.ok) {
    const result: { error?: string } = await response.json();
    return { ok: false, result };
  }

  const result: ResumeAnalysisResult = await response.json();
  return { ok: true, result };
}

export async function submitResumeImport(
  jobId: string,
  selectedScalarKeys: Set<string>,
  selectedListKeys: Set<string>,
): Promise<{ success: boolean; error?: string }> {
  const formData = new FormData();
  formData.append('action', 'apply-resume-import');
  formData.append('jobId', jobId);
  for (const key of selectedScalarKeys) formData.append('scalarField', key);
  for (const key of selectedListKeys) formData.append('listKey', key);

  const response = await fetch('/career/profile', { method: 'POST', body: formData });
  if (!response.ok) {
    return { success: false, error: "We couldn't apply those changes. Try again." };
  }

  const contentType = response.headers.get('content-type');
  const result: { success: boolean; error?: string } = contentType?.includes('application/json')
    ? await response.json()
    : { success: true };

  return result;
}
