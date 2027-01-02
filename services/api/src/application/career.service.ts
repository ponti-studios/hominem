import { jobExternalKey, jobPostingUrlKey } from '@hominem/career-services';
import {
  ApplicationFilesRepository,
  ApplicationNotesRepository,
  CareerRepository,
  CertificationRepository,
  ProjectRepository,
  SkillRepository,
  SocialLinksRepository,
  TestimonialRepository,
  WorklogRepository,
  type CareerApplicationRecord,
  type CareerCertificationInput,
  type CareerEducationRecord,
  type CareerEngagementRecord,
  type CareerProjectInput,
  type CareerProjectRecord,
  type CareerProfileRecord,
  type CareerSkillInput,
  type CareerSocialLinksInput,
  type CareerTestimonialInput,
  type CareerWorklogEntry,
  type CareerWorklogListFilters,
} from '@hominem/db/career';
import { db, runInTransaction, type DbHandle } from '@hominem/db/core';
import { NotFoundError, ValidationError } from '@hominem/db/errors';
import { z } from 'zod';

import {
  careerEngagementSchema,
  careerEngagementCreateSchema,
  careerApplicationCreateSchema,
  careerApplicationsSchema,
  careerEngagementUpdateDataSchema,
  careerEducationSchema,
  careerApplicationStatusSchema,
  careerEducationCreateSchema,
  careerMcpProfileSchema,
  careerProfileSchema,
  careerProfileUpdateSchema,
  careerProfileDetailSchema,
  careerProjectSchema,
  careerProjectStatusSchema,
  careerProjectsSchema,
  careerWishlistCompanySchema,
  careerWorklogCreateSchema,
  careerWorklogEntrySchema,
  careerWorklogUpdateDataSchema,
} from '../schemas/career.schema';
import { signCareerDocumentUrl } from './career-documents.service';

export async function getCareerProfile(ownerUserId: string) {
  const profile = await CareerRepository.getProfile(db, ownerUserId);
  if (!profile) return null;

  return careerProfileSchema.parse({
    id: profile.id,
    firstName: profile.firstName,
    lastName: profile.lastName,
    headline: profile.headline,
    summary: profile.summary,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    industry: profile.industry,
    linkedinUrl: profile.linkedinUrl,
    websites: profile.websites,
    twitterHandles: profile.twitterHandles,
  });
}

export async function updateCareerProfile(
  ownerUserId: string,
  data: z.infer<typeof careerProfileUpdateSchema>,
) {
  const profile = await CareerRepository.saveProfile(db, ownerUserId, data);

  return careerMcpProfileSchema.parse({
    id: profile.id,
    firstName: profile.firstName,
    lastName: profile.lastName,
    headline: profile.headline,
    summary: profile.summary,
    location: profile.location,
    industry: profile.industry,
    linkedinUrl: profile.linkedinUrl,
    websites: profile.websites,
    twitterHandles: profile.twitterHandles,
  });
}

export async function listCareerEngagements(
  ownerUserId: string,
  opts?: { type?: 'all' | 'employment'; limit?: number; cursor?: string },
) {
  const page = await CareerRepository.listEngagementsPage(db, ownerUserId, opts);

  return {
    engagements: page.items.map(toEngagementDto),
    nextCursor: page.next,
  };
}

export async function getCareerEngagement(ownerUserId: string, id: string) {
  const engagement = await CareerRepository.getEngagementById(db, ownerUserId, id);
  return engagement ? toEngagementDto(engagement) : null;
}

export async function updateCareerEngagement(
  ownerUserId: string,
  id: string,
  data: z.infer<typeof careerEngagementUpdateDataSchema>,
) {
  const updated = await CareerRepository.updateEngagement(db, {
    ...data,
    id,
    ownerUserid: ownerUserId,
  });
  return updated ? toEngagementDto(updated) : null;
}

export async function removeCareerEngagement(ownerUserId: string, id: string) {
  return CareerRepository.deleteEngagement(db, ownerUserId, id);
}

export async function createCareerEngagement(
  ownerUserId: string,
  input: z.infer<typeof careerEngagementCreateSchema>,
) {
  return toEngagementDto(await CareerRepository.createEngagement(db, ownerUserId, input));
}

export async function listCareerApplications(
  ownerUserId: string,
  opts?: {
    status?: z.output<typeof careerApplicationStatusSchema>;
    limit?: number;
    before?: string;
  },
) {
  const page = await CareerRepository.listApplications(db, ownerUserId, opts);

  const counts = await CareerRepository.countApplicationRelations(
    db,
    ownerUserId,
    page.items.map((application) => application.id),
  );

  return {
    applications: page.items.map((application) =>
      toApplicationDto(application, counts.get(application.id)),
    ),
    next: page.next,
  };
}

function toApplicationDto(
  application: CareerApplicationRecord & { currentStage?: string | null },
  counts?: { stageCount: number; hasOffer: boolean },
) {
  return careerApplicationsSchema.shape.applications.element.parse({
    id: application.id,
    company: application.company,
    title: application.title,
    location: application.location,
    source: application.source,
    appliedAt: application.appliedAt,
    currentStage: application.currentStage ?? null,
    status: application.status ?? 'APPLIED',
    jobPostingUrl: application.jobPostingUrl,
    externalId: application.externalId,
    postedAt: application.postedAt,
    postingText: application.postingText,
    salaryMin: application.salaryMin,
    salaryMax: application.salaryMax,
    salaryCurrency: application.salaryCurrency,
    salaryExpectation: application.salaryExpectation,
    notes: application.notes,
    stageCount: counts?.stageCount ?? 0,
    hasOffer: counts?.hasOffer ?? false,
  });
}

/** One application with the stage and offer facts that the card list also carries. */
async function readApplicationDto(handle: DbHandle, ownerUserId: string, id: string) {
  const application = await CareerRepository.getApplicationWithRelations(handle, ownerUserId, id);
  if (!application) return null;
  return toApplicationDto(application, {
    stageCount: application.stages.length,
    hasOffer: application.offers.length > 0,
  });
}

/** The user's application for this same posting, matched by board id first, then normalized URL. */
async function findExistingPosting(
  ownerUserId: string,
  input: Pick<
    z.infer<typeof careerApplicationCreateSchema>,
    'jobPostingUrl' | 'externalId' | 'source'
  >,
) {
  const externalKey = jobExternalKey(input.source, input.externalId);
  const urlKey = input.jobPostingUrl ? jobPostingUrlKey(input.jobPostingUrl) : null;
  if (!externalKey && !urlKey) return null;
  const candidates = await CareerRepository.listApplicationsWithPosting(db, ownerUserId);
  return (
    candidates.find(
      (row) =>
        (externalKey && jobExternalKey(row.source, row.externalId) === externalKey) ||
        (urlKey && row.jobPostingUrl && jobPostingUrlKey(row.jobPostingUrl) === urlKey),
    ) ?? null
  );
}

// A status that requires a pipeline stage must have one before the row is
// written: a constraint trigger rejects APPLIED/SCREENING/OFFER without a
// matching active stage (services/api/AGENTS.md, "Career domain").
type ApplicationStatus = z.infer<typeof careerApplicationStatusSchema>;

const STATUS_STAGE: Partial<
  Record<ApplicationStatus, { stage: string; stageKind: 'APPLICATION' | 'SCREEN' | 'OFFER' }>
> = {
  APPLIED: { stage: 'Applied', stageKind: 'APPLICATION' },
  SCREENING: { stage: 'Screening', stageKind: 'SCREEN' },
  OFFER: { stage: 'Offer', stageKind: 'OFFER' },
};

async function pipelineUpdateForStatus(
  tx: DbHandle,
  applicationId: string,
  status: ApplicationStatus | null | undefined,
) {
  if (!status) return {};
  const mapping = STATUS_STAGE[status];
  if (!mapping) return { status, currentStageId: null };

  const stages = await CareerRepository.listApplicationStages(tx, applicationId);
  const existing = stages.find((stage) => stage.stageKind === mapping.stageKind);
  const stage =
    existing ?? (await CareerRepository.addApplicationStage(tx, applicationId, mapping));
  return { status, currentStageId: stage.id };
}

export async function createCareerApplication(
  ownerUserId: string,
  input: z.infer<typeof careerApplicationCreateSchema>,
) {
  const existing = await findExistingPosting(ownerUserId, input);
  if (existing) {
    const application = await readApplicationDto(db, ownerUserId, existing.id);
    return { application: application ?? toApplicationDto(existing), alreadyExisted: true };
  }

  return runInTransaction(async (tx) => {
    const requestedStatus = input.status ?? 'WISHLIST';
    const created = await CareerRepository.createApplication(tx, ownerUserId, {
      ...input,
      status: 'WISHLIST',
    });
    const pipeline = await pipelineUpdateForStatus(tx, created.id, requestedStatus);
    if (Object.keys(pipeline).length > 0) {
      await CareerRepository.updateApplication(tx, ownerUserId, created.id, pipeline);
    }
    const application = await readApplicationDto(tx, ownerUserId, created.id);
    return { application: application ?? toApplicationDto(created), alreadyExisted: false };
  });
}

export async function updateCareerApplication(
  ownerUserId: string,
  id: string,
  data: Partial<z.infer<typeof careerApplicationCreateSchema>>,
) {
  return runInTransaction(async (tx) => {
    const existing = await CareerRepository.getApplicationWithRelations(tx, ownerUserId, id);
    if (!existing) return null;
    const pipeline = await pipelineUpdateForStatus(tx, id, data.status);
    await CareerRepository.updateApplication(tx, ownerUserId, id, { ...data, ...pipeline });
    return readApplicationDto(tx, ownerUserId, id);
  });
}

export async function removeCareerApplication(ownerUserId: string, id: string) {
  return CareerRepository.deleteApplication(db, ownerUserId, id);
}

function toWishlistCompany(application: CareerApplicationRecord) {
  return careerWishlistCompanySchema.parse({
    id: application.id,
    company: application.company,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  });
}

// The route pages 20 at a time, but the delete preview calls this with no limit and must still
// find a company anywhere in the wishlist, not just on the first page.
export async function listCareerWishlistCompanies(
  ownerUserId: string,
  opts?: { limit?: number; cursor?: string },
) {
  const { items, next } = await CareerRepository.listApplications(db, ownerUserId, {
    status: 'WISHLIST',
    limit: opts?.limit ?? 100,
    before: opts?.cursor,
    route: 'career.wishlist',
  });
  return { companies: items.map(toWishlistCompany), nextCursor: next };
}

export async function addCareerWishlistCompany(ownerUserId: string, company: string) {
  const { items } = await CareerRepository.listApplications(db, ownerUserId, {
    status: 'WISHLIST',
    limit: 100,
  });
  const normalizedCompany = company.toLowerCase();
  const duplicate = items.find(
    (application) => application.company.toLowerCase() === normalizedCompany,
  );
  if (duplicate) return toWishlistCompany(duplicate);

  return toWishlistCompany(
    await CareerRepository.createApplication(db, ownerUserId, {
      company,
      title: company,
      status: 'WISHLIST',
    }),
  );
}

export async function updateCareerWishlistCompany(
  ownerUserId: string,
  id: string,
  company: string,
) {
  const updated = await CareerRepository.updateWishlistApplication(db, ownerUserId, id, company);
  return updated ? toWishlistCompany(updated) : null;
}

export async function removeCareerWishlistCompany(ownerUserId: string, id: string) {
  return CareerRepository.deleteWishlistApplication(db, ownerUserId, id);
}

export async function getCareerApplicationDetail(ownerUserId: string, id: string) {
  const detail = await CareerRepository.getApplicationWithRelations(db, ownerUserId, id);
  if (!detail) return { application: null };

  return {
    application: {
      id: detail.id,
      company: detail.company,
      title: detail.title,
      location: detail.location,
      source: detail.source,
      referredBy: detail.referredBy,
      appliedAt: detail.appliedAt,
      currentStage: detail.currentStage,
      status: detail.status,
      resumeUrl: detail.resumeUrl,
      coverLetterUrl: detail.coverLetterUrl,
      jobPostingUrl: detail.jobPostingUrl,
      externalId: detail.externalId,
      postedAt: detail.postedAt,
      postingText: detail.postingText,
      salaryMin: detail.salaryMin,
      salaryMax: detail.salaryMax,
      salaryCurrency: detail.salaryCurrency,
      salaryExpectation: detail.salaryExpectation,
      notes: detail.notes,
      stages: detail.stages.map((s) => ({
        id: s.id,
        stage: s.stage,
        stageKind: s.stageKind,
        stageOrder: s.stageOrder,
        enteredAt: s.enteredAt,
        exitedAt: s.exitedAt,
        notes: s.notes,
      })),
      offers: detail.offers.map((offer) => ({
        id: offer.id,
        stageId: offer.stageId,
        baseSalary: offer.baseSalary,
        equity: offer.equity,
        bonus: offer.bonus,
        signingBonus: offer.signingBonus,
        totalComp: offer.totalComp,
        currency: offer.currency,
        decision: offer.decision,
        decisionAt: offer.decisionAt,
        notes: offer.notes,
      })),
    },
  };
}

export async function listCareerEducation(
  ownerUserId: string,
  opts?: { limit?: number; cursor?: string },
) {
  const page = await CareerRepository.listEducationPage(db, ownerUserId, opts);

  return {
    education: page.items.map(toEducationDto),
    nextCursor: page.next,
  };
}

export async function getCareerEducationEntry(ownerUserId: string, id: string) {
  const education = await CareerRepository.getEducationById(db, ownerUserId, id);
  return education ? toEducationDto(education) : null;
}

function toEducationDto(education: CareerEducationRecord) {
  return careerEducationSchema.shape.education.element.parse(education);
}

export async function createCareerEducation(
  ownerUserId: string,
  input: z.infer<typeof careerEducationCreateSchema>,
) {
  return toEducationDto(await CareerRepository.createEducation(db, ownerUserId, input));
}

export async function updateCareerEducation(
  ownerUserId: string,
  id: string,
  data: Partial<z.infer<typeof careerEducationCreateSchema>>,
) {
  const updated = await CareerRepository.updateEducation(db, ownerUserId, id, data);
  return updated ? toEducationDto(updated) : null;
}

export async function removeCareerEducation(ownerUserId: string, id: string) {
  return CareerRepository.deleteEducation(db, ownerUserId, id);
}

// -- Skills --

export async function listCareerSkills(
  ownerUserId: string,
  opts?: { limit?: number; cursor?: string },
) {
  const page = await SkillRepository.listPage(db, ownerUserId, opts);
  return { skills: page.items.map(toSkillDto), nextCursor: page.next };
}

export async function getCareerSkill(ownerUserId: string, id: string) {
  const skill = await SkillRepository.get(db, ownerUserId, id);
  return skill ? toSkillDto(skill) : null;
}

export async function createCareerSkill(ownerUserId: string, input: CareerSkillInput) {
  // Validation and the write share a transaction: the validation share-locks the
  // entries, so a concurrent delete can't land between the check and the insert.
  return runInTransaction(async (trx) => {
    if (input.worklogEntryIds) {
      await assertWorklogEntries(trx, ownerUserId, input.worklogEntryIds);
    }
    return toSkillDto(await SkillRepository.create(trx, ownerUserId, input));
  });
}

export async function updateCareerSkill(
  ownerUserId: string,
  id: string,
  data: Partial<CareerSkillInput>,
) {
  return runInTransaction(async (trx) => {
    if (data.worklogEntryIds) {
      await assertWorklogEntries(trx, ownerUserId, data.worklogEntryIds);
    }
    const updated = await SkillRepository.update(trx, ownerUserId, id, data);
    return updated ? toSkillDto(updated) : null;
  });
}

export async function removeCareerSkill(ownerUserId: string, id: string) {
  return SkillRepository.remove(db, ownerUserId, id);
}

// -- Projects --

export async function listCareerProjects(
  ownerUserId: string,
  opts?: { limit?: number; cursor?: string },
) {
  const page = await ProjectRepository.listPage(db, ownerUserId, opts);
  return careerProjectsSchema.parse({
    projects: page.items.map(toProjectDto),
    nextCursor: page.next,
  });
}

export async function getCareerProject(ownerUserId: string, id: string) {
  const project = await ProjectRepository.get(db, ownerUserId, id);
  return project ? toProjectDto(project) : null;
}

export async function createCareerProject(ownerUserId: string, input: CareerProjectInput) {
  return toProjectDto(await ProjectRepository.create(db, ownerUserId, input));
}

export async function updateCareerProject(
  ownerUserId: string,
  id: string,
  data: Partial<CareerProjectInput>,
) {
  const updated = await ProjectRepository.update(db, ownerUserId, id, data);
  return updated ? toProjectDto(updated) : null;
}

export async function removeCareerProject(ownerUserId: string, id: string) {
  return ProjectRepository.remove(db, ownerUserId, id);
}

// -- Testimonials --

export async function listCareerTestimonials(ownerUserId: string) {
  const testimonials = await TestimonialRepository.list(db, ownerUserId);
  return { testimonials: testimonials.map(toTestimonialDto) };
}

export async function createCareerTestimonial(ownerUserId: string, input: CareerTestimonialInput) {
  return toTestimonialDto(await TestimonialRepository.create(db, ownerUserId, input));
}

export async function updateCareerTestimonial(
  ownerUserId: string,
  id: string,
  data: Partial<CareerTestimonialInput>,
) {
  const updated = await TestimonialRepository.update(db, ownerUserId, id, data);
  return updated ? toTestimonialDto(updated) : null;
}

export async function removeCareerTestimonial(ownerUserId: string, id: string) {
  return TestimonialRepository.remove(db, ownerUserId, id);
}

// -- Certifications --

export async function listCareerCertifications(
  ownerUserId: string,
  opts?: { limit?: number; cursor?: string },
) {
  const page = await CertificationRepository.listPage(db, ownerUserId, opts);
  return {
    certifications: page.items.map(toCertificationDto),
    nextCursor: page.next,
  };
}

export async function getCareerCertification(ownerUserId: string, id: string) {
  const certification = await CertificationRepository.get(db, ownerUserId, id);
  return certification ? toCertificationDto(certification) : null;
}

export async function createCareerCertification(
  ownerUserId: string,
  input: CareerCertificationInput,
) {
  return toCertificationDto(await CertificationRepository.create(db, ownerUserId, input));
}

export async function updateCareerCertification(
  ownerUserId: string,
  id: string,
  data: Partial<CareerCertificationInput>,
) {
  const updated = await CertificationRepository.update(db, ownerUserId, id, data);
  return updated ? toCertificationDto(updated) : null;
}

export async function removeCareerCertification(ownerUserId: string, id: string) {
  return CertificationRepository.remove(db, ownerUserId, id);
}

// -- Worklog --

/** The worklog's "today" — the same UTC calendar day the API writes elsewhere. */
function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

function assertWorklogWindow(occurredStart: string, occurredEnd: string | null) {
  if (occurredEnd && occurredEnd < occurredStart) {
    throw new ValidationError('occurredEnd must be on or after occurredStart.', {
      occurredStart,
      occurredEnd,
    });
  }
}

async function assertWorklogEngagement(ownerUserId: string, engagementId: string) {
  if (!(await WorklogRepository.engagementBelongsToOwner(db, ownerUserId, engagementId))) {
    throw new NotFoundError('Career engagement', { id: engagementId });
  }
}

async function assertWorklogProject(ownerUserId: string, projectId: string) {
  if (!(await WorklogRepository.projectBelongsToOwner(db, ownerUserId, projectId))) {
    throw new NotFoundError('Career project', { id: projectId });
  }
}

/** A skill may only point at worklog entries the caller owns; the rows stay locked to commit. */
async function assertWorklogEntries(handle: DbHandle, ownerUserId: string, ids: string[]) {
  if (!(await WorklogRepository.entriesBelongToOwner(handle, ownerUserId, ids))) {
    throw new NotFoundError('Career worklog entry', { ids });
  }
}

function toWorklogDto(entry: CareerWorklogEntry) {
  return careerWorklogEntrySchema.parse(entry);
}

export async function listCareerWorklogEntries(
  ownerUserId: string,
  filters: CareerWorklogListFilters = {},
) {
  const entries = await WorklogRepository.list(db, ownerUserId, filters);
  return { entries: entries.map(toWorklogDto) };
}

export async function getCareerWorklogEntry(ownerUserId: string, id: string) {
  const [entry, linkedSkillIds] = await Promise.all([
    WorklogRepository.get(db, ownerUserId, id),
    SkillRepository.listIdsByWorklogEntryId(db, ownerUserId, id),
  ]);
  return { entry: entry ? toWorklogDto(entry) : null, linkedSkillIds };
}

export async function createCareerWorklogEntry(
  ownerUserId: string,
  input: z.infer<typeof careerWorklogCreateSchema>,
) {
  const occurredStart = input.occurredStart ?? utcToday();
  const occurredEnd = input.occurredEnd ?? null;
  assertWorklogWindow(occurredStart, occurredEnd);
  await assertWorklogEngagement(ownerUserId, input.engagementId);
  if (input.projectId) await assertWorklogProject(ownerUserId, input.projectId);

  const created = await WorklogRepository.create(db, ownerUserId, {
    ...input,
    occurredStart,
    occurredEnd,
    impactStatus: input.impactStatus ?? 'open',
    sensitivity: input.sensitivity ?? 'internal',
    tags: input.tags ?? [],
    evidence: input.evidence ?? [],
  });
  return toWorklogDto(created);
}

export async function updateCareerWorklogEntry(
  ownerUserId: string,
  id: string,
  data: z.infer<typeof careerWorklogUpdateDataSchema>,
) {
  if (data.engagementId !== undefined) {
    await assertWorklogEngagement(ownerUserId, data.engagementId);
  }
  if (data.projectId) {
    await assertWorklogProject(ownerUserId, data.projectId);
  }

  // The window only makes sense against the entry's own dates, so the current
  // values are read back — and only when the update touches the window at all.
  if (data.occurredStart !== undefined || data.occurredEnd !== undefined) {
    const existing = await WorklogRepository.get(db, ownerUserId, id);
    if (!existing) return null;
    assertWorklogWindow(
      data.occurredStart ?? existing.occurredStart,
      data.occurredEnd === undefined ? existing.occurredEnd : data.occurredEnd,
    );
  }

  const updated = await WorklogRepository.update(db, ownerUserId, id, data);
  return updated ? toWorklogDto(updated) : null;
}

export async function removeCareerWorklogEntry(ownerUserId: string, id: string) {
  // One transaction so a failed skill-link scrub rolls the deletion back instead
  // of leaving the entry gone with stale references behind.
  return runInTransaction(async (trx) => {
    const removed = await WorklogRepository.remove(trx, ownerUserId, id);
    if (!removed) return false;
    await WorklogRepository.scrubSkillLinks(trx, ownerUserId, id);
    return true;
  });
}

// -- Social links --

export async function getCareerSocialLinks(ownerUserId: string) {
  const links = await SocialLinksRepository.get(db, ownerUserId);
  return {
    socialLinks: links
      ? {
          github: links.github,
          linkedin: links.linkedin,
          twitter: links.twitter,
          website: links.website,
        }
      : null,
  };
}

export async function saveCareerSocialLinks(ownerUserId: string, input: CareerSocialLinksInput) {
  const links = await SocialLinksRepository.save(db, ownerUserId, input);
  return {
    github: links.github,
    linkedin: links.linkedin,
    twitter: links.twitter,
    website: links.website,
  };
}

// -- Application notes --

export async function listCareerApplicationNotes(ownerUserId: string, applicationId: string) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return null;
  }
  const notes = await ApplicationNotesRepository.list(db, applicationId);
  return {
    notes: notes.map((n) => ({ id: n.id, content: n.content, createdAt: String(n.createdAt) })),
  };
}

export async function addCareerApplicationNote(
  ownerUserId: string,
  applicationId: string,
  content: string,
) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return null;
  }
  const note = await ApplicationNotesRepository.create(db, applicationId, content);
  return { id: note.id, content: note.content, createdAt: String(note.createdAt) };
}

export async function updateCareerApplicationNote(
  ownerUserId: string,
  applicationId: string,
  id: string,
  content: string,
) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return null;
  }
  const note = await ApplicationNotesRepository.update(db, applicationId, id, content);
  return note && { id: note.id, content: note.content, createdAt: String(note.createdAt) };
}

export async function removeCareerApplicationNote(
  ownerUserId: string,
  applicationId: string,
  id: string,
) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return false;
  }
  await ApplicationNotesRepository.remove(db, applicationId, id);
  return true;
}

// -- Application files --

export async function listCareerApplicationFiles(ownerUserId: string, applicationId: string) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return null;
  }
  const files = await ApplicationFilesRepository.list(db, applicationId);
  return {
    files: await Promise.all(
      files.map(async (file) => ({
        ...toApplicationFileDto(file),
        fileUrl: await signCareerDocumentUrl(ownerUserId, file),
      })),
    ),
  };
}

export async function addCareerApplicationFile(
  ownerUserId: string,
  applicationId: string,
  input: { fileName: string; fileUrl: string; fileType?: string | null },
) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return null;
  }
  const file = await ApplicationFilesRepository.create(db, applicationId, input);
  return toApplicationFileDto(file);
}

export async function removeCareerApplicationFile(
  ownerUserId: string,
  applicationId: string,
  id: string,
) {
  if (!(await CareerRepository.applicationBelongsToOwner(db, ownerUserId, applicationId))) {
    return false;
  }
  await ApplicationFilesRepository.remove(db, applicationId, id);
  return true;
}

function toSkillDto(skill: {
  id: string;
  name: string;
  category: string | null;
  level: number | null;
  yearsOfExperience: number | null;
  description: string | null;
  proof: string | null;
  worklogEntryIds: unknown;
  aiDerived: boolean;
  isVisible: boolean;
  sortOrder: number;
}) {
  return {
    id: skill.id,
    name: skill.name,
    category: skill.category,
    level: skill.level,
    yearsOfExperience: skill.yearsOfExperience,
    description: skill.description,
    proof: skill.proof,
    worklogEntryIds: Array.isArray(skill.worklogEntryIds)
      ? skill.worklogEntryIds.filter((id): id is string => typeof id === 'string')
      : [],
    aiDerived: skill.aiDerived,
    isVisible: skill.isVisible,
    sortOrder: skill.sortOrder,
  };
}

function toEngagementDto(
  engagement: CareerEngagementRecord,
): z.infer<typeof careerEngagementSchema> {
  return careerEngagementSchema.parse({
    id: engagement.id,
    company: engagement.company,
    title: engagement.title,
    description: engagement.description,
    location: engagement.location,
    address: engagement.address,
    url: engagement.url,
    startDate: engagement.startDate,
    endDate: engagement.endDate,
    isCurrent: engagement.isCurrent ?? false,
    salaryLow: engagement.salaryLow,
    salaryHigh: engagement.salaryHigh,
    currency: engagement.currency,
    contactName: engagement.contactName,
    contactPhone: engagement.contactPhone,
    source: engagement.source,
    kind: engagement.kind,
    reasonForLeaving: engagement.reasonForLeaving,
  });
}

function toProjectDto(project: CareerProjectRecord): z.infer<typeof careerProjectSchema> {
  return careerProjectSchema.parse({
    id: project.id,
    organization: project.organization,
    title: project.title,
    description: project.description,
    shortDescription: project.shortDescription,
    liveUrl: project.liveUrl,
    githubUrl: project.githubUrl,
    videoUrl: project.videoUrl,
    technologies: Array.isArray(project.technologies) ? project.technologies : [],
    status: project.status === null ? null : careerProjectStatusSchema.parse(project.status),
    startDate: project.startDate,
    endDate: project.endDate,
    isFeatured: project.isFeatured,
    isVisible: project.isVisible,
    sortOrder: project.sortOrder,
    engagements: project.engagements,
  });
}

function toTestimonialDto(testimonial: {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  content: string;
  avatarUrl: string | null;
  linkedinUrl: string | null;
  rating: number | null;
  isVerified: boolean;
  isVisible: boolean;
  sortOrder: number;
}) {
  return {
    id: testimonial.id,
    name: testimonial.name,
    title: testimonial.title,
    company: testimonial.company,
    content: testimonial.content,
    avatarUrl: testimonial.avatarUrl,
    linkedinUrl: testimonial.linkedinUrl,
    rating: testimonial.rating,
    isVerified: testimonial.isVerified,
    isVisible: testimonial.isVisible,
    sortOrder: testimonial.sortOrder,
  };
}

function toCertificationDto(certification: {
  id: string;
  positionId: string | null;
  name: string;
  description: string | null;
  issuingOrganization: string;
  issueDate: string | null;
  expirationDate: string | null;
  status: string | null;
  category: string | null;
  isVisible: boolean;
  sortOrder: number;
}) {
  return {
    id: certification.id,
    positionId: certification.positionId,
    name: certification.name,
    description: certification.description,
    issuingOrganization: certification.issuingOrganization,
    issueDate: certification.issueDate,
    expirationDate: certification.expirationDate,
    status: certification.status,
    category: certification.category,
    isVisible: certification.isVisible,
    sortOrder: certification.sortOrder,
  };
}

function toApplicationFileDto(file: {
  id: string;
  fileName: string;
  fileUrl: string;
  fileType: string | null;
  createdAt: string;
}) {
  return {
    id: file.id,
    fileName: file.fileName,
    fileUrl: file.fileUrl,
    fileType: file.fileType,
    createdAt: String(file.createdAt),
  };
}

function toProfileDetailDto(profile: CareerProfileRecord) {
  return careerProfileDetailSchema.parse({
    id: profile.id,
    firstName: profile.firstName,
    lastName: profile.lastName,
    headline: profile.headline,
    summary: profile.summary,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    industry: profile.industry,
    linkedinUrl: profile.linkedinUrl,
    websites: profile.websites,
    twitterHandles: profile.twitterHandles,
    initials: profile.initials,
    tagline: profile.tagline,
    title: profile.title,
    copyright: profile.copyright,
    slug: profile.slug,
    profileImageUrl: profile.profileImageUrl,
    isPublic: profile.isPublic ?? false,
    availabilityStatus: profile.availabilityStatus ?? false,
    openToRemote: profile.openToRemote ?? false,
  });
}

export async function getCareerProfileDetail(ownerUserId: string) {
  const profile = await CareerRepository.getProfile(db, ownerUserId);
  return profile ? toProfileDetailDto(profile) : null;
}

export async function updateCareerProfileDetail(
  ownerUserId: string,
  data: Partial<CareerProfileRecord>,
) {
  if (data.slug) {
    const existing = await CareerRepository.getProfile(db, ownerUserId);
    const available = await CareerRepository.isSlugAvailable(db, data.slug, existing?.id);
    if (!available) {
      throw new ValidationError('That profile URL is already taken.');
    }
  }

  const profile = await CareerRepository.saveProfile(db, ownerUserId, data);
  return toProfileDetailDto(profile);
}

export async function isCareerSlugAvailable(slug: string, currentProfileId?: string) {
  return CareerRepository.isSlugAvailable(db, slug, currentProfileId);
}

export async function getPublicCareerPortfolio(slug: string) {
  const profile = await CareerRepository.getProfileBySlug(db, slug);
  if (!profile) return null;

  const [positions, projects, skills] = await Promise.all([
    CareerRepository.listEngagements(db, profile.ownerUserid, { type: 'employment' }),
    ProjectRepository.list(db, profile.ownerUserid),
    SkillRepository.list(db, profile.ownerUserid),
  ]);
  const detail = toProfileDetailDto(profile);

  return {
    profile: {
      slug: detail.slug,
      firstName: detail.firstName,
      lastName: detail.lastName,
      headline: detail.headline,
      summary: detail.summary,
      location: detail.location,
      copyright: detail.copyright,
      profileImageUrl: detail.profileImageUrl,
      tagline: detail.tagline,
    },
    positions: positions.map((position) => ({
      id: position.id,
      company: position.company,
      title: position.title,
      description: position.description,
      location: position.location,
      startDate: position.startDate,
      endDate: position.endDate,
      isCurrent: position.isCurrent ?? false,
    })),
    projects: projects
      .filter((project) => project.isVisible)
      .map((project) => ({
        id: project.id,
        organization: project.organization,
        title: project.title,
        description: project.description,
        shortDescription: project.shortDescription,
        liveUrl: project.liveUrl,
        githubUrl: project.githubUrl,
        technologies: Array.isArray(project.technologies)
          ? project.technologies.filter((item): item is string => typeof item === 'string')
          : [],
        status: project.status === null ? null : careerProjectStatusSchema.parse(project.status),
        startDate: project.startDate,
        endDate: project.endDate,
        isFeatured: project.isFeatured,
      })),
    skills: skills
      .filter((skill) => skill.isVisible)
      .map((skill) => ({
        id: skill.id,
        name: skill.name,
        category: skill.category,
        level: skill.level,
      })),
  };
}

export async function getCareerTestimonial(ownerUserId: string, id: string) {
  const testimonials = await TestimonialRepository.list(db, ownerUserId);
  return testimonials.find((testimonial) => testimonial.id === id) ?? null;
}

export async function deleteCareerProfile(ownerUserId: string) {
  return CareerRepository.deleteProfile(db, ownerUserId);
}
