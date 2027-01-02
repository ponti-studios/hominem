import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  CareerCertificationCreateInput,
  CareerEducationCreateInput,
  CareerProfile,
  CareerProfileUpdateInput,
  CareerSocialLinks,
  CareerSocialLinksInput,
} from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { z } from 'zod';

import { useCareerPages, useCareerWrite } from './career-client';
import {
  careerCertificationSchema,
  careerEducationSchema,
  careerProfileSchema,
  careerSocialLinksSchema,
} from './career-schema';

const profileResponse = z.object({ profile: careerProfileSchema.nullable() });

/** Null until the person sets a profile up. */
export function useCareerProfile() {
  const client = useApiClient();
  return useQuery<CareerProfile | null>({
    queryKey: queryKeys.career.profile,
    queryFn: async () => {
      const response = await client.api.career.profile.detail.$get();
      return profileResponse.parse(await response.json()).profile;
    },
  });
}

/** Also creates the profile the first time. */
export function useUpdateCareerProfile() {
  return useCareerWrite(
    async (career, json: CareerProfileUpdateInput) => {
      const response = await career.profile.$patch({ json });
      return profileResponse.parse(await response.json()).profile;
    },
    {
      onWritten: (queryClient, profile) =>
        queryClient.setQueryData<CareerProfile | null>(queryKeys.career.profile, profile),
    },
  );
}

const photoResponse = z.object({ imageUrl: z.string() });

export function useUploadCareerPhoto() {
  return useCareerWrite(
    async (career, uri: string) => {
      const body = new FormData();
      body.append('image', new File(uri));
      const response = await career.profile.image.$post(undefined, { init: { body } });
      return photoResponse.parse(await response.json()).imageUrl;
    },
    {
      onWritten: (queryClient, profileImageUrl) =>
        queryClient.setQueryData<CareerProfile | null>(
          queryKeys.career.profile,
          (profile) => profile && { ...profile, profileImageUrl },
        ),
    },
  );
}

export function useCareerSocialLinks() {
  const client = useApiClient();
  return useQuery<CareerSocialLinks | null>({
    queryKey: queryKeys.career.socialLinks,
    queryFn: async () => {
      const response = await client.api.career['social-links'].$get();
      return z
        .object({ socialLinks: careerSocialLinksSchema.nullable() })
        .parse(await response.json()).socialLinks;
    },
  });
}

/** Only the links sent change; the others keep what they had. */
export function useSaveCareerSocialLinks() {
  return useCareerWrite(
    async (career, json: CareerSocialLinksInput) => {
      const response = await career['social-links'].save.$post({ json });
      return careerSocialLinksSchema.parse(await response.json());
    },
    {
      onWritten: (queryClient, links) =>
        queryClient.setQueryData<CareerSocialLinks | null>(queryKeys.career.socialLinks, links),
    },
  );
}

export function useCareerEducation() {
  return useCareerPages(queryKeys.career.education, async (career, query) => {
    const response = await career.education.$get({ query });
    const page = z
      .object({ education: z.array(careerEducationSchema), nextCursor: z.string().nullable() })
      .parse(await response.json());
    return { items: page.education, next: page.nextCursor };
  });
}

export function useSaveCareerEducation() {
  return useCareerWrite(
    async (career, { data, id }: { data: CareerEducationCreateInput; id?: string }) => {
      if (id) {
        await career.education.update.$post({ json: { data, id } });
      } else {
        await career.education.create.$post({ json: data });
      }
    },
    { stale: [queryKeys.career.education] },
  );
}

export function useDeleteCareerEducation() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.education.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.education] },
  );
}

export function useCareerCertifications() {
  return useCareerPages(queryKeys.career.certifications, async (career, query) => {
    const response = await career.certifications.$get({ query });
    const page = z
      .object({
        certifications: z.array(careerCertificationSchema),
        nextCursor: z.string().nullable(),
      })
      .parse(await response.json());
    return { items: page.certifications, next: page.nextCursor };
  });
}

export function useSaveCareerCertification() {
  return useCareerWrite(
    async (career, { data, id }: { data: CareerCertificationCreateInput; id?: string }) => {
      if (id) {
        await career.certifications.update.$post({ json: { data, id } });
      } else {
        await career.certifications.create.$post({ json: data });
      }
    },
    { stale: [queryKeys.career.certifications] },
  );
}

export function useDeleteCareerCertification() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.certifications.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.certifications] },
  );
}
