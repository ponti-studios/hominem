import { useEffect, useReducer, useRef, useState } from 'react';
import { useRevalidator, useSearchParams } from 'react-router';

import { DetailSection } from '~/components/design';
import type { AccountDocumentFile } from '~/modules/career/lib/account/types';
import { careerApiUrl } from '~/modules/career/lib/api-url';
import type { ResumeAnalysisStage, SseResumeEvent } from '~/modules/career/lib/resume-import/types';

import { requestResumeAnalysis, submitResumeImport } from './resume-import-api';
import { createResumeImportState, resumeImportReducer } from './resume-import.reducer';
import {
  ResumeAnalysisProgress,
  ResumeErrorPanel,
  ResumeReviewPanel,
  ResumeUploadPanel,
  UploadedResumesList,
  type DropZoneStatus,
} from './ResumeImportPanels';

export function ResumeImportSection({
  documents,
  onDelete,
}: {
  documents: AccountDocumentFile[];
  onDelete: (fileId: string) => Promise<void>;
}) {
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const resumeJobId = searchParams.get('resumeJobId');
  const [workflow, dispatch] = useReducer(
    resumeImportReducer,
    resumeJobId,
    createResumeImportState,
  );
  const { phase, jobId, stageEvent, diff, selectedScalarKeys, selectedListKeys, applyError } =
    workflow;

  const [open, setOpen] = useState(Boolean(resumeJobId));
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dropzoneStatus, setDropzoneStatus] = useState<DropZoneStatus>('empty');
  const [dropzoneError, setDropzoneError] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const [streamJobId, setStreamJobId] = useState<string | null>(resumeJobId);

  const eventSourceRef = useRef<EventSource | null>(null);

  const closeStream = () => {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
  };

  const watchJob = (id: string) => {
    closeStream();
    setStreamJobId(id);
  };

  useEffect(() => {
    if (!streamJobId) return;
    const es = new EventSource(careerApiUrl(`/api/career/resume/jobs/${streamJobId}/stream`), {
      withCredentials: true,
    });
    eventSourceRef.current = es;

    es.onmessage = (event) => {
      const parsed: SseResumeEvent = JSON.parse(event.data);
      dispatch({ type: 'stage-received', event: parsed });

      if (parsed.error) {
        closeStream();
        return;
      }

      if (parsed.stage === 'done' && parsed.diff) {
        dispatch({ type: 'review-ready', diff: parsed.diff, event: parsed });
        closeStream();
      }
    };

    es.onerror = () => {
      // no-op: the browser reconnects on its own, and the server always
      // re-sends the current snapshot as the first event after reconnect
    };

    return () => {
      es.close();
      if (eventSourceRef.current === es) eventSourceRef.current = null;
    };
  }, [streamJobId]);

  useEffect(() => {
    if (!resumeJobId) return;
    dispatch({ type: 'analysis-started', jobId: resumeJobId });
    watchJob(resumeJobId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => closeStream(), []);

  const startAnalysis = async (body: FormData) => {
    setDropzoneStatus('busy');
    setDropzoneError(null);
    dispatch({ type: 'analysis-uploading' });

    try {
      const { ok, result } = await requestResumeAnalysis(body);
      if (!ok || !result.jobId) {
        const message = result.error ?? 'Could not start resume analysis.';
        setDropzoneStatus('failed');
        setDropzoneError(message);
        dispatch({ type: 'analysis-failed', message });
        return;
      }

      setSelectedFile(null);
      setDropzoneStatus('empty');
      dispatch({ type: 'analysis-started', jobId: result.jobId });
      setSearchParams((params) => {
        params.set('resumeJobId', result.jobId!);
        return params;
      });
      watchJob(result.jobId);
    } catch {
      setDropzoneStatus('failed');
      setDropzoneError('Could not start resume analysis. Try again.');
      dispatch({ type: 'analysis-failed', message: 'Could not start resume analysis. Try again.' });
    }
  };

  const handleUploadSubmit = () => {
    if (!selectedFile) return;
    const formData = new FormData();
    formData.append('pdf', selectedFile);
    void startAnalysis(formData);
  };

  const handleConvertDocument = (fileId: string) => {
    setOpen(true);
    const formData = new FormData();
    formData.append('fileId', fileId);
    void startAnalysis(formData);
  };

  const handleDeleteDocument = async (doc: AccountDocumentFile) => {
    setDocError(null);
    setBusyDocId(doc.id);
    try {
      await onDelete(doc.id);
    } catch (error) {
      setDocError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setBusyDocId(null);
    }
  };

  const resetToIdle = () => {
    closeStream();
    dispatch({ type: 'reset' });
    setOpen(false);
    setSearchParams((params) => {
      params.delete('resumeJobId');
      return params;
    });
  };

  const handleApply = async () => {
    if (!jobId) return;
    dispatch({ type: 'apply-started' });

    try {
      const result = await submitResumeImport(jobId, selectedScalarKeys, selectedListKeys);
      if (!result.success) {
        dispatch({
          type: 'apply-failed',
          message: result.error ?? "We couldn't apply those changes. Try again.",
        });
        return;
      }

      resetToIdle();
      revalidator.revalidate();
    } catch {
      dispatch({ type: 'apply-failed', message: "We couldn't apply those changes. Try again." });
    }
  };

  const stage: ResumeAnalysisStage = stageEvent?.stage ?? 'queued';

  const toggleScalar = (key: string, checked: boolean) =>
    dispatch({ type: 'toggle-scalar', key, checked });

  const toggleListKey = (key: string, checked: boolean) =>
    dispatch({ type: 'toggle-list', key, checked });

  return (
    <DetailSection title="Resume">
      <p className="-mt-2 mb-4 text-[13px] text-muted-foreground">
        Upload a resume PDF to fill out or update your profile with AI-parsed details.
      </p>

      {phase === 'idle' ? (
        <ResumeUploadPanel
          open={open}
          onOpenChange={setOpen}
          selectedFile={selectedFile}
          dropzoneStatus={dropzoneStatus}
          dropzoneError={dropzoneError}
          onFiles={(files) => {
            const file = files[0];
            if (!file) return;
            setSelectedFile(file);
            setDropzoneStatus('armed');
            setDropzoneError(null);
          }}
          onSubmit={handleUploadSubmit}
          onCancel={() => {
            setSelectedFile(null);
            setDropzoneStatus('empty');
            setDropzoneError(null);
          }}
        />
      ) : null}

      {phase === 'uploading' || phase === 'analyzing' ? (
        <ResumeAnalysisProgress stage={stage} />
      ) : null}

      {phase === 'error' ? (
        <ResumeErrorPanel
          message={stageEvent?.errorMessage ?? 'Something went wrong. Try again.'}
          onRetry={resetToIdle}
        />
      ) : null}

      {(phase === 'reviewing' || phase === 'applying') && diff ? (
        <ResumeReviewPanel
          isApplying={phase === 'applying'}
          diff={diff}
          applyError={applyError}
          selectedScalarKeys={selectedScalarKeys}
          selectedListKeys={selectedListKeys}
          onToggleScalar={toggleScalar}
          onToggleListKey={toggleListKey}
          onApply={handleApply}
          onDiscard={resetToIdle}
        />
      ) : null}

      {documents.length > 0 ? (
        <UploadedResumesList
          documents={documents}
          docError={docError}
          busyDocId={busyDocId}
          canConvert={phase === 'idle'}
          onConvert={handleConvertDocument}
          onDelete={handleDeleteDocument}
        />
      ) : null}
    </DetailSection>
  );
}
