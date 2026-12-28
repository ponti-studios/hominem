import type { ConvertedResumeData } from '@hominem/career-services';

export type { ConvertedResumeData };

export type ResumeConvertStage =
  | 'auth'
  | 'request'
  | 'file-validation'
  | 'rate-limit'
  | 'pdf-extraction'
  | 'ai-parse'
  | 'schema-validation'
  | 'storage'
  | 'database'
  | 'complete';

export interface UploadResumeApiResponse {
  message?: string;
  data?: ConvertedResumeData;
  saved?: boolean;
  portfolio_id?: string;
  portfolioSlug?: string;
  portfolioUrl?: string;
  fileUrl?: string;
  rateLimit?: {
    limit: number;
    remaining: number;
    reset: number;
  };
  error?: string;
  stage?: ResumeConvertStage;
  retryable?: boolean;
}

export interface JobAnalysis {
  requiredSkills: string[];
  qualifications: string[];
  cultureKeywords: string[];
  recommendedKeywords: string[];
}

export interface CustomizeResumeApiRequest {
  job_posting?: string;
  resumeFormat?: 'professional' | 'modern' | 'technical' | 'executive';
  focusAreas?: string[];
  targetLength?: 'concise' | 'standard' | 'detailed';
}

export interface CustomizeResumeApiResponse {
  customizedResume: string;
  jobAnalysis: JobAnalysis | null;
  metadata: {
    format: string;
    targetLength: string;
    focusAreas: string[];
    generatedAt: string;
    portfolio_id: string;
    job_posting_word_count: number;
  };
  error?: string;
}

export type ResumeAnalysisStage =
  | 'queued'
  | 'pdf-extraction'
  | 'ai-parse'
  | 'schema-validation'
  | 'diffing'
  | 'done'
  | 'error';

export interface ResumeScalarFieldChange {
  field: string;
  group: 'basics' | 'social';
  label: string;
  current: string | boolean | null;
  proposed: string | boolean | null;
}

export interface ResumeListItemChange {
  key: string;
  group: 'workExperience' | 'skills' | 'projects';
  summary: string;
  payload: unknown;
}

export interface ResumeImportDiff {
  scalarChanges: ResumeScalarFieldChange[];
  listChanges: ResumeListItemChange[];
  portfolioSlugProposed: string;
}

export interface SseResumeEvent {
  jobId: string;
  stage: ResumeAnalysisStage;
  label: string;
  percent: number;
  error?: boolean;
  errorMessage?: string;
  diff?: ResumeImportDiff;
}

export interface ResumeAnalysisResult {
  jobId?: string;
  fileUrl?: string;
  error?: string;
}

export interface CareerSlugAvailabilityResult {
  slug?: string;
  isAvailable?: boolean;
  message?: string;
}
