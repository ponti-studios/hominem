import { FileText } from 'lucide-react';
import { useState } from 'react';
import { useFetcher } from 'react-router';

import { PanelState } from '~/components/design';
import type {
  CustomizeResumeApiRequest,
  CustomizeResumeApiResponse,
  JobAnalysis,
} from '~/modules/career/lib/api-contracts';
import { careerApiUrl } from '~/modules/career/lib/api-url';
import type { CareerApplicationRecord } from '~/modules/career/lib/types/records';
import { getCompanyName } from '~/modules/career/lib/utils/applicationUtils';

import {
  isResumeSaved,
  parseResumeFormat,
  parseTargetLength,
  type ResumeFormat,
  type TargetLength,
} from './application-resume-options';
import {
  GeneratedResumeSection,
  ResumeGenerateForm,
  SavedResumeSection,
} from './ApplicationResumeSections';

interface ApplicationResumeTabProps {
  application: CareerApplicationRecord;
  applicationId: string;
}

function toFilenamePart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'resume'
  );
}

function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function ApplicationResumeTab({
  application,
  applicationId: _applicationId,
}: ApplicationResumeTabProps) {
  const fetcher = useFetcher();

  const [resumeFormat, setResumeFormat] = useState<ResumeFormat>('professional');
  const [targetLength, setTargetLength] = useState<TargetLength>('standard');
  const [focusAreas, setFocusAreas] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedResume, setGeneratedResume] = useState<string | null>(null);
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [showRegenerate, setShowRegenerate] = useState(false);
  // The posting text is pushed by the user's own agent (career_application_create/update);
  // Hominem never fetches job sites itself.
  const postingText = application.postingText?.trim() ?? '';
  const hasAnyPosting = postingText.length > 0;
  const resumeFilename = `${toFilenamePart(getCompanyName(application.company))}-${toFilenamePart(
    application.title,
  )}-resume.md`;

  const isSaving = fetcher.state !== 'idle';
  const saveSuccess = isResumeSaved(fetcher.data);

  async function handleGenerate() {
    if (!hasAnyPosting) {
      setError('This application has no saved job posting text to generate a resume from.');
      return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      const request: CustomizeResumeApiRequest = {
        resumeFormat,
        targetLength,
        focusAreas: focusAreas
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        job_posting: postingText,
      };
      const response = await fetch(careerApiUrl('/api/career/resume/customize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(request),
      });
      const data: CustomizeResumeApiResponse = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || 'Generation failed');
      }
      setGeneratedResume(data.customizedResume);
      setJobAnalysis(data.jobAnalysis);
      setShowRegenerate(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'An error occurred');
    } finally {
      setIsGenerating(false);
    }
  }

  function handleSave() {
    if (!generatedResume) return;
    const formData = new FormData();
    formData.set('operation', 'save_resume');
    formData.set('resume', generatedResume);
    fetcher.submit(formData, { method: 'POST' });
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  }

  function handleDownload(text: string) {
    downloadMarkdown(resumeFilename, text);
  }

  // A saved resume stays viewable without posting text; only (re)generating needs it.
  if (!hasAnyPosting && !application.resumeUrl) {
    return (
      <PanelState
        title="No job description saved"
        description="Ask your AI agent to save the posting text to this application, then come back to generate a tailored resume."
        icon={<FileText className="size-5" aria-hidden />}
      />
    );
  }

  const showGenerateForm =
    hasAnyPosting && (!application.resumeUrl || showRegenerate || generatedResume);

  return (
    <div className="flex flex-col gap-4">
      {application.resumeUrl && !showRegenerate && !generatedResume && (
        <SavedResumeSection
          resumeUrl={application.resumeUrl}
          hasAnyPosting={hasAnyPosting}
          onCopy={handleCopy}
          onDownload={handleDownload}
          onRegenerate={() => setShowRegenerate(true)}
        />
      )}

      {showGenerateForm && (
        <ResumeGenerateForm
          title={application.resumeUrl ? 'Regenerate Resume' : 'Generate Tailored Resume'}
          resumeFormat={resumeFormat}
          targetLength={targetLength}
          focusAreas={focusAreas}
          error={error}
          isGenerating={isGenerating}
          showRegenerate={showRegenerate}
          onFormatChange={(value) => setResumeFormat(parseResumeFormat(value))}
          onLengthChange={(value) => setTargetLength(parseTargetLength(value))}
          onFocusAreasChange={setFocusAreas}
          onGenerate={handleGenerate}
          onCancel={() => setShowRegenerate(false)}
        />
      )}

      {generatedResume && (
        <GeneratedResumeSection
          generatedResume={generatedResume}
          copySuccess={copySuccess}
          isSaving={isSaving}
          saveSuccess={saveSuccess}
          jobAnalysis={jobAnalysis}
          onCopy={handleCopy}
          onDownload={handleDownload}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
