import type { ConvertedResumeData } from '@hominem/career-services';
import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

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

type _CareerClient = HonoClient['api']['career'];

export type CareerProfileOutput = InferResponseType<
  _CareerClient['profile']['detail']['$get'],
  200
>;
export type CareerProfile = NonNullable<CareerProfileOutput['profile']>;
export type CareerProfileUpdateInput = InferRequestType<_CareerClient['profile']['$patch']>['json'];

export type CareerSocialLinksOutput = InferResponseType<_CareerClient['social-links']['$get'], 200>;
export type CareerSocialLinks = NonNullable<CareerSocialLinksOutput['socialLinks']>;
export type CareerSocialLinksInput = InferRequestType<
  _CareerClient['social-links']['save']['$post']
>['json'];

export type CareerEngagementsOutput = InferResponseType<_CareerClient['engagements']['$get'], 200>;
export type CareerEngagement = CareerEngagementsOutput['engagements'][number];
export type CareerEngagementCreateInput = InferRequestType<
  _CareerClient['engagements']['create']['$post']
>['json'];
export type CareerEngagementUpdateInput = InferRequestType<
  _CareerClient['engagements']['update']['$post']
>['json'];

export type CareerProjectsOutput = InferResponseType<_CareerClient['projects']['$get'], 200>;
export type CareerProject = CareerProjectsOutput['projects'][number];
export type CareerProjectCreateInput = InferRequestType<
  _CareerClient['projects']['create']['$post']
>['json'];
export type CareerProjectUpdateInput = InferRequestType<
  _CareerClient['projects']['update']['$post']
>['json'];

export type CareerSkillsOutput = InferResponseType<_CareerClient['skills']['$get'], 200>;
export type CareerSkill = CareerSkillsOutput['skills'][number];
export type CareerSkillCreateInput = InferRequestType<
  _CareerClient['skills']['create']['$post']
>['json'];
export type CareerSkillUpdateInput = InferRequestType<
  _CareerClient['skills']['update']['$post']
>['json'];

export type CareerTestimonialsOutput = InferResponseType<
  _CareerClient['testimonials']['$get'],
  200
>;
export type CareerTestimonial = CareerTestimonialsOutput['testimonials'][number];
export type CareerTestimonialCreateInput = InferRequestType<
  _CareerClient['testimonials']['create']['$post']
>['json'];

export type CareerEducationOutput = InferResponseType<_CareerClient['education']['$get'], 200>;
export type CareerEducation = CareerEducationOutput['education'][number];
export type CareerEducationCreateInput = InferRequestType<
  _CareerClient['education']['create']['$post']
>['json'];

export type CareerCertificationsOutput = InferResponseType<
  _CareerClient['certifications']['$get'],
  200
>;
export type CareerCertification = CareerCertificationsOutput['certifications'][number];
export type CareerCertificationCreateInput = InferRequestType<
  _CareerClient['certifications']['create']['$post']
>['json'];
