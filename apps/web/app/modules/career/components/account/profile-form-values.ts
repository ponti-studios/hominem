import type { ProfileDetailsFormValues } from '~/modules/career/lib/account/types';
import type { CareerProfileRecord } from '~/modules/career/lib/types/records';

export function profileToFormValues(
  profile: CareerProfileRecord,
  email: string,
): Pick<
  ProfileDetailsFormValues,
  | 'email'
  | 'name'
  | 'availabilityStatus'
  | 'bio'
  | 'currentLocation'
  | 'initials'
  | 'jobTitle'
  | 'openToRemote'
  | 'phone'
  | 'tagline'
  | 'title'
> {
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || '';
  return {
    email,
    name,
    availabilityStatus: profile.availabilityStatus || false,
    bio: profile.summary || '',
    currentLocation: profile.location || '',
    initials: profile.initials || '',
    jobTitle: profile.headline || '',
    openToRemote: profile.openToRemote || false,
    phone: profile.phone || '',
    tagline: profile.tagline || '',
    title: profile.title || '',
  };
}
