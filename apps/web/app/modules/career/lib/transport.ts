import { createCareerTransport } from '@hominem/rpc/career';

export const careerTransport = createCareerTransport({
  baseUrl: import.meta.env.VITE_PUBLIC_API_URL ?? '',
});
