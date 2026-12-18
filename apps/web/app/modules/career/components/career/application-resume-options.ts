export const RESUME_FORMATS = ['professional', 'modern', 'technical', 'executive'] as const;
export const TARGET_LENGTHS = ['concise', 'standard', 'detailed'] as const;
export type ResumeFormat = (typeof RESUME_FORMATS)[number];
export type TargetLength = (typeof TARGET_LENGTHS)[number];

// Select hands back a plain string; keep the current choice if it is ever not one we offer.
export function parseResumeFormat(value: string | null): ResumeFormat {
  return RESUME_FORMATS.find((format) => format === value) ?? 'professional';
}

export function parseTargetLength(value: string | null): TargetLength {
  return TARGET_LENGTHS.find((length) => length === value) ?? 'standard';
}

export function isResumeSaved(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    'message' in data &&
    data.message === 'Resume saved successfully'
  );
}
