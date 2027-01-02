import type {
  CareerCertification,
  CareerEducation,
  CareerEngagement,
  CareerProfile,
  CareerProject,
  CareerSkill,
  CareerSocialLinks,
  CareerTestimonial,
} from '@hominem/rpc/types';
import { z } from 'zod';

const text = z.string().nullable();
const number = z.number().nullable();

export const careerProfileSchema = z.object({
  id: z.string(),
  firstName: text,
  lastName: text,
  headline: text,
  summary: text,
  email: text,
  phone: text,
  location: text,
  industry: text,
  linkedinUrl: text,
  websites: text,
  twitterHandles: text,
  initials: text,
  tagline: text,
  title: text,
  copyright: text,
  slug: text,
  profileImageUrl: text,
  isPublic: z.boolean(),
  availabilityStatus: z.boolean(),
  openToRemote: z.boolean(),
}) satisfies z.ZodType<CareerProfile>;

export const careerSocialLinksSchema = z.object({
  github: text,
  linkedin: text,
  twitter: text,
  website: text,
}) satisfies z.ZodType<CareerSocialLinks>;

const engagementKindSchema = z.enum(['EMPLOYMENT', 'CONTRACT', 'FREELANCE', 'VOLUNTEER', 'OTHER']);

export const careerEngagementSchema = z.object({
  id: z.string(),
  company: z.string(),
  title: z.string(),
  description: text,
  location: text,
  address: text,
  url: text,
  startDate: text,
  endDate: text,
  isCurrent: z.boolean(),
  salaryLow: number,
  salaryHigh: number,
  currency: text,
  contactName: text,
  contactPhone: text,
  source: text,
  kind: engagementKindSchema,
  reasonForLeaving: text,
}) satisfies z.ZodType<CareerEngagement>;

export const careerProjectSchema = z.object({
  id: z.string(),
  organization: text,
  title: z.string(),
  description: text,
  shortDescription: text,
  liveUrl: text,
  githubUrl: text,
  videoUrl: text,
  technologies: z.array(z.string()),
  status: z.enum(['BACKLOG', 'IN_PROGRESS', 'DONE', 'CANCELED']).nullable(),
  startDate: text,
  endDate: text,
  isFeatured: z.boolean(),
  isVisible: z.boolean(),
  sortOrder: z.number(),
  engagements: z.array(
    z.object({
      id: z.string(),
      company: z.string(),
      title: z.string(),
      kind: engagementKindSchema,
    }),
  ),
}) satisfies z.ZodType<CareerProject>;

export const careerSkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: text,
  level: number,
  yearsOfExperience: number,
  description: text,
  proof: text,
  worklogEntryIds: z.array(z.string()),
  aiDerived: z.boolean(),
  isVisible: z.boolean(),
  sortOrder: z.number(),
}) satisfies z.ZodType<CareerSkill>;

export const careerTestimonialSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: text,
  company: text,
  content: z.string(),
  avatarUrl: text,
  linkedinUrl: text,
  rating: number,
  isVerified: z.boolean(),
  isVisible: z.boolean(),
  sortOrder: z.number(),
}) satisfies z.ZodType<CareerTestimonial>;

export const careerEducationSchema = z.object({
  id: z.string(),
  school: z.string(),
  degree: text,
  fieldOfStudy: text,
  startDate: text,
  endDate: text,
  activities: text,
  notes: text,
}) satisfies z.ZodType<CareerEducation>;

export const careerCertificationSchema = z.object({
  id: z.string(),
  positionId: text,
  name: z.string(),
  description: text,
  issuingOrganization: z.string(),
  issueDate: text,
  expirationDate: text,
  status: text,
  category: text,
  isVisible: z.boolean(),
  sortOrder: z.number(),
}) satisfies z.ZodType<CareerCertification>;
