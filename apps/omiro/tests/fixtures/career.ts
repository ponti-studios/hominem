import type {
  CareerApplicationDetailOutput,
  CareerApplicationFilesOutput,
  CareerApplicationNotesOutput,
  CareerApplicationsOutput,
  CareerDocumentsOutput,
} from '@hominem/rpc/types';

type ListedApplication = CareerApplicationsOutput['applications'][number];

export const screeningApplication: ListedApplication = {
  appliedAt: '2026-05-14',
  company: 'Acme',
  currentStage: 'Phone screen',
  externalId: null,
  hasOffer: false,
  id: 'app-1',
  jobPostingUrl: 'https://www.jobs.acme.com/123?utm_source=x',
  location: 'London',
  notes: 'Ask about the team',
  postedAt: null,
  postingText: 'We need someone to build the thing.',
  salaryCurrency: 'GBP',
  salaryExpectation: 120000,
  salaryMax: 130000,
  salaryMin: 90000,
  source: 'Ashby',
  stageCount: 2,
  status: 'SCREENING',
  title: 'Platform Engineer',
};

export const wishlistApplication: ListedApplication = {
  ...screeningApplication,
  appliedAt: null,
  company: 'Globex',
  currentStage: null,
  id: 'app-2',
  status: 'WISHLIST',
  title: 'Globex',
};

const { hasOffer: _hasOffer, stageCount: _stageCount, ...saved } = screeningApplication;

export const applicationDetail: NonNullable<CareerApplicationDetailOutput['application']> = {
  ...saved,
  coverLetterUrl: null,
  offers: [
    {
      baseSalary: 110000,
      bonus: null,
      currency: 'GBP',
      decision: 'PENDING',
      decisionAt: null,
      equity: '0.1%',
      id: 'offer-1',
      notes: null,
      signingBonus: null,
      stageId: 'stage-2',
      totalComp: null,
    },
  ],
  referredBy: null,
  resumeUrl: null,
  stages: [
    {
      enteredAt: '2026-05-14T09:00:00.000Z',
      exitedAt: null,
      id: 'stage-1',
      notes: null,
      stage: 'Sent',
      stageKind: 'APPLICATION',
      stageOrder: 1,
    },
    {
      enteredAt: null,
      exitedAt: null,
      id: 'stage-2',
      notes: 'With Sam',
      stage: 'Phone screen',
      stageKind: 'SCREEN',
      stageOrder: 2,
    },
  ],
};

export const applicationNote: CareerApplicationNotesOutput['notes'][number] = {
  content: 'Call went well',
  createdAt: '2026-05-20T09:00:00.000Z',
  id: 'note-1',
};

const fileFacts = { createdAt: '2026-05-20T09:00:00.000Z', fileType: 'application/pdf' };

/** As the API returns a file Omiro keeps: behind a short-lived signed link. */
export const storedFile: CareerApplicationFilesOutput['files'][number] = {
  ...fileFacts,
  fileName: 'My CV.pdf',
  fileUrl: 'https://storage.test/users/user-1/documents/cv.pdf?X-Amz-Signature=abc',
  id: 'file-1',
};

export const linkedFile: CareerApplicationFilesOutput['files'][number] = {
  ...fileFacts,
  fileName: 'Cover letter',
  fileUrl: 'https://docs.example.com/letter',
  id: 'file-2',
};

export const resumeDocument: CareerDocumentsOutput['documents'][number] = {
  displayName: 'Uploaded resume.pdf',
  id: 'doc-1',
  lastModified: '2026-05-01T09:00:00.000Z',
  name: 'doc-1.pdf',
  size: 204800,
};
