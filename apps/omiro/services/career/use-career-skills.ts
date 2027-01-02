import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  CareerSkillCreateInput,
  CareerTestimonial,
  CareerTestimonialCreateInput,
} from '@hominem/rpc/types';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { useCareerPages, useCareerWrite } from './career-client';
import { careerSkillSchema, careerTestimonialSchema } from './career-schema';

export function useCareerSkills() {
  return useCareerPages(queryKeys.career.skills, async (career, query) => {
    const response = await career.skills.$get({ query });
    const page = z
      .object({ nextCursor: z.string().nullable(), skills: z.array(careerSkillSchema) })
      .parse(await response.json());
    return { items: page.skills, next: page.nextCursor };
  });
}

export function useSaveCareerSkill() {
  return useCareerWrite(
    async (career, { data, id }: { data: CareerSkillCreateInput; id?: string }) => {
      if (id) {
        await career.skills.update.$post({ json: { data, id } });
      } else {
        await career.skills.create.$post({ json: data });
      }
    },
    { stale: [queryKeys.career.skills] },
  );
}

export function useDeleteCareerSkill() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.skills.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.skills] },
  );
}

export function useCareerTestimonials() {
  const client = useApiClient();
  return useQuery<CareerTestimonial[]>({
    queryKey: queryKeys.career.testimonials,
    queryFn: async () => {
      const response = await client.api.career.testimonials.$get();
      return z
        .object({ testimonials: z.array(careerTestimonialSchema) })
        .parse(await response.json()).testimonials;
    },
  });
}

export function useSaveCareerTestimonial() {
  return useCareerWrite(
    async (career, { data, id }: { data: CareerTestimonialCreateInput; id?: string }) => {
      if (id) {
        await career.testimonials.update.$post({ json: { data, id } });
      } else {
        await career.testimonials.create.$post({ json: data });
      }
    },
    { stale: [queryKeys.career.testimonials] },
  );
}

export function useDeleteCareerTestimonial() {
  return useCareerWrite(
    async (career, id: string) => {
      await career.testimonials.delete.$post({ json: { id } });
    },
    { stale: [queryKeys.career.testimonials] },
  );
}
