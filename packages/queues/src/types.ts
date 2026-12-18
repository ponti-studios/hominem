export type JobStatus = 'queued' | 'uploading' | 'processing' | 'done' | 'error' | 'cancelled';

export interface JobStats {
  progress?: number;
  processingTime?: number;
  total?: number;
  created?: number;
  updated?: number;
  skipped?: number;
  merged?: number;
  invalid?: number;
  errors?: string[];
}

export interface BaseJob<TStatus extends string = JobStatus> {
  jobId: string;
  userId: string;
  endTime?: number;
  status: TStatus;
  stats?: JobStats;
  type: string;
}

export interface ChatFileCleanupQueuePayload {
  fileIds: string[];
  userId: string;
}

export type ChatGenerationEffectsQueuePayload = Record<string, never>;

export interface MessagingInboundQueuePayload {
  updateId: number;
  update: unknown;
}

export interface FileProcessingJob {
  jobId: string;
  userId: string;
  fileId: string;
  storageKey: string;
  url: string;
  originalName: string;
  mimetype: string;
  size: number;
}

export interface EmbeddingGenerationJob {
  jobId: string;
  userId: string;
  entityType: 'note' | 'chat';
  entityId: string;
}

export interface SpeechUsageReconciliationJob {
  speechRunId: string;
}

export type ResumeAnalysisStage =
  | 'queued'
  | 'pdf-extraction'
  | 'ai-parse'
  | 'schema-validation'
  | 'diffing'
  | 'done'
  | 'error';

export type ResumeImportMode = 'create' | 'replace';

export interface ResumeAnalysisQueuePayload {
  jobId: string;
  userId: string;
  fileId: string;
  mode: ResumeImportMode;
  existingProfileId?: string;
  createdAt: number;
}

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

export interface ResumeAnalysisJob extends BaseJob {
  type: 'resume-analysis';
  stage: ResumeAnalysisStage;
  fileId: string;
  mode: ResumeImportMode;
  error?: string;
  diff?: ResumeImportDiff;
  startTime: number;
  endTime?: number;
}
