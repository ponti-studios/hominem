import { createApiClient } from '@hominem/rpc';
import { createCareerTransport } from '@hominem/rpc/career';

import { serverEnv } from '~/lib/env.server';

// Server-side career client for route loaders/actions. Forwards the caller's
// session cookie; the career sub-app never touches the database directly.
function careerServerConfig(request: Request) {
  return {
    baseUrl: serverEnv.HOMINEM_INTERNAL_API_URL,
    request,
    getHeaders: () => ({ Origin: serverEnv.PUBLIC_APP_URL }),
  };
}

export function createCareerServerClient(request: Request) {
  return createApiClient({ ...careerServerConfig(request), throwOnError: false }).api.career;
}

/** Forward a multipart image upload to the API with the caller's session cookie. */
export async function uploadCareerProfileImage(request: Request, image: File) {
  return createCareerTransport(careerServerConfig(request)).uploadProfileImage(image);
}

/** Forward a multipart document upload to the API with the caller's session cookie. */
export async function uploadCareerDocument(request: Request, file: File) {
  return createCareerTransport(careerServerConfig(request)).uploadDocument(file);
}
