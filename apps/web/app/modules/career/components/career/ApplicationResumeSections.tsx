import { DetailSection } from '@ponti-studios/ui/data-display';
import { FormGrid, SelectField, TextInput } from '@ponti-studios/ui/forms';
import { Button, Chip } from '@ponti-studios/ui/primitives';
import { AlertCircle, CheckCircle, Copy, Download, Sparkles } from 'lucide-react';

import type { JobAnalysis } from '~/modules/career/lib/api-contracts';

import {
  RESUME_FORMATS,
  TARGET_LENGTHS,
  type ResumeFormat,
  type TargetLength,
} from './application-resume-options';

interface SavedResumeSectionProps {
  resumeUrl: string;
  hasAnyPosting: boolean;
  onCopy: (text: string) => void;
  onDownload: (text: string) => void;
  onRegenerate: () => void;
}

export function SavedResumeSection({
  resumeUrl,
  hasAnyPosting,
  onCopy,
  onDownload,
  onRegenerate,
}: SavedResumeSectionProps) {
  return (
    <DetailSection title="Saved Resume">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => onCopy(resumeUrl)}>
            <Copy className="size-4 mr-1" />
            Copy
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onDownload(resumeUrl)}>
            <Download className="size-4 mr-1" />
            Download
          </Button>
          {hasAnyPosting && (
            <Button variant="outline" size="sm" onClick={onRegenerate}>
              <Sparkles className="size-4 mr-1" />
              Regenerate
            </Button>
          )}
        </div>
      </div>
      <pre className="max-h-64 overflow-y-auto font-mono text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
        {resumeUrl.slice(0, 800)}
        {resumeUrl.length > 800 ? '\n\n…' : ''}
      </pre>
    </DetailSection>
  );
}

interface ResumeGenerateFormProps {
  title: string;
  resumeFormat: ResumeFormat;
  targetLength: TargetLength;
  focusAreas: string;
  error: string | null;
  isGenerating: boolean;
  showRegenerate: boolean;
  onFormatChange: (value: string | null) => void;
  onLengthChange: (value: string | null) => void;
  onFocusAreasChange: (value: string) => void;
  onGenerate: () => void;
  onCancel: () => void;
}

export function ResumeGenerateForm({
  title,
  resumeFormat,
  targetLength,
  focusAreas,
  error,
  isGenerating,
  showRegenerate,
  onFormatChange,
  onLengthChange,
  onFocusAreasChange,
  onGenerate,
  onCancel,
}: ResumeGenerateFormProps) {
  return (
    <DetailSection title={title}>
      <div className="flex flex-col gap-4">
        <FormGrid>
          <SelectField
            label="Format"
            name="resumeFormat"
            value={resumeFormat}
            onChange={onFormatChange}
            options={RESUME_FORMATS.map((format) => ({
              value: format,
              label: format[0]!.toUpperCase() + format.slice(1),
            }))}
          />
          <SelectField
            label="Length"
            name="targetLength"
            value={targetLength}
            onChange={onLengthChange}
            options={TARGET_LENGTHS.map((length) => ({
              value: length,
              label: length[0]!.toUpperCase() + length.slice(1),
            }))}
          />
        </FormGrid>

        <TextInput
          label="Focus Areas"
          hint="Optional, comma-separated"
          name="focusAreas"
          placeholder="e.g. leadership, TypeScript, distributed systems"
          value={focusAreas}
          onChange={(e) => onFocusAreasChange(e.target.value)}
        />

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive-text">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <div className="flex gap-2">
          <Button
            onClick={onGenerate}
            disabled={isGenerating}
            isLoading={isGenerating}
            loadingLabel="Generating..."
            className="flex-1"
          >
            <Sparkles className="size-4 mr-2" />
            Generate Resume
          </Button>
          {showRegenerate && (
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </div>
    </DetailSection>
  );
}

function JobAnalysisSummary({ jobAnalysis }: { jobAnalysis: JobAnalysis }) {
  return (
    <div className="mb-4 grid grid-cols-1 gap-4 rounded-xl bg-muted p-3 sm:grid-cols-2">
      {jobAnalysis.requiredSkills.length > 0 && (
        <div>
          <p className="mb-1 text-[13px] font-medium text-foreground">Matched Skills</p>
          <div className="flex flex-wrap gap-1">
            {jobAnalysis.requiredSkills.map((skill) => (
              <Chip key={skill}>{skill}</Chip>
            ))}
          </div>
        </div>
      )}
      {jobAnalysis.recommendedKeywords.length > 0 && (
        <div>
          <p className="mb-1 text-[13px] font-medium text-foreground">ATS Keywords</p>
          <div className="flex flex-wrap gap-1">
            {jobAnalysis.recommendedKeywords.slice(0, 6).map((kw) => (
              <Chip key={kw}>{kw}</Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface GeneratedResumeSectionProps {
  generatedResume: string;
  copySuccess: boolean;
  isSaving: boolean;
  saveSuccess: boolean;
  jobAnalysis: JobAnalysis | null;
  onCopy: (text: string) => void;
  onDownload: (text: string) => void;
  onSave: () => void;
}

export function GeneratedResumeSection({
  generatedResume,
  copySuccess,
  isSaving,
  saveSuccess,
  jobAnalysis,
  onCopy,
  onDownload,
  onSave,
}: GeneratedResumeSectionProps) {
  return (
    <DetailSection title="Generated Resume">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => onCopy(generatedResume)}>
            <Copy className="size-4 mr-1" />
            {copySuccess ? 'Copied!' : 'Copy'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onDownload(generatedResume)}>
            <Download className="size-4 mr-1" />
            Download
          </Button>
          <Button
            size="sm"
            onClick={onSave}
            disabled={isSaving}
            isLoading={isSaving}
            loadingLabel="Saving..."
          >
            {saveSuccess ? (
              <>
                <CheckCircle className="size-4 mr-1" />
                Saved
              </>
            ) : (
              'Save to Application'
            )}
          </Button>
        </div>
      </div>
      {jobAnalysis && <JobAnalysisSummary jobAnalysis={jobAnalysis} />}
      <pre className="max-h-[32rem] overflow-y-auto rounded-xl border border-border p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap text-foreground">
        {generatedResume}
      </pre>
    </DetailSection>
  );
}
