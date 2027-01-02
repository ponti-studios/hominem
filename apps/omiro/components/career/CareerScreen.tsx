import { useRouter } from 'expo-router';

import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import type { IconName } from '~/components/ui/icon';
import {
  AppScreen,
  GroupRow,
  Hero,
  InputRow,
  Notice,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import { useAuth } from '~/services/auth/auth-provider';
import { useCareerProfile, useUpdateCareerProfile } from '~/services/career/use-career-profile';
import { useCareerSkills, useCareerTestimonials } from '~/services/career/use-career-skills';
import { useCareerEngagements, useCareerProjects } from '~/services/career/use-career-work';
import {
  CAREER_APPLICATIONS_ROUTE,
  CAREER_PROFILE_ROUTE,
  CAREER_PROJECTS_ROUTE,
  CAREER_RESUME_ROUTE,
  CAREER_SKILLS_ROUTE,
  CAREER_TESTIMONIALS_ROUTE,
  CAREER_WORK_ROUTE,
} from '~/services/navigation/routes';

import { orNull, splitName } from './career-format';
import { useDraft } from './career-kit';

/** Shown in place of the headline until there is a profile. The rest of Career works without one. */
function StartProfile() {
  const { currentUser } = useAuth();
  const create = useUpdateCareerProfile();
  const { draft, set } = useDraft({ headline: '', name: currentUser?.name ?? '' });
  return (
    <>
      <Hero overline="Career" value="Your profile" />
      {create.isError ? <Notice>{`Not created. ${create.error.message}`}</Notice> : null}
      <RowGroup>
        <InputRow
          autoComplete="name"
          label="Name"
          onChangeText={(name) => set('name', name)}
          placeholder="Your name"
          testID="career-start-name"
          value={draft.name}
        />
        <InputRow
          label="Role"
          onChangeText={(headline) => set('headline', headline)}
          placeholder="Optional"
          testID="career-start-headline"
          value={draft.headline}
        />
      </RowGroup>
      <Button
        disabled={!draft.name.trim()}
        label="Create"
        loading={create.isPending}
        onPress={() =>
          create.mutate({
            ...splitName(draft.name),
            email: currentUser?.email ?? null,
            headline: orNull(draft.headline),
            // Nobody should be published by filling in their name.
            isPublic: false,
          })
        }
        size="lg"
        testID="career-start-create"
      />
    </>
  );
}

function NowHero({
  engagements,
  openToWork,
}: {
  engagements: ReturnType<typeof useCareerEngagements>;
  openToWork: boolean;
}) {
  const current = engagements.data?.find((engagement) => engagement.isCurrent);
  const without = openToWork ? 'Open to work' : 'No current role';
  return (
    <Hero
      muted={!current && !openToWork}
      overline="Now"
      sub={current?.company}
      testID="career-now"
      value={current?.title ?? (engagements.isPending ? '…' : without)}
    />
  );
}

/** One list, with how many it holds once that is known. More than a page is shown as `50+`. */
function ListLink({
  icon,
  query,
  route,
  testID,
  title,
}: {
  icon: IconName;
  query: { data: unknown[] | undefined; hasNextPage?: boolean };
  route: string;
  testID: string;
  title: string;
}) {
  const router = useRouter();
  const count = query.data?.length
    ? `${query.data.length}${query.hasNextPage ? '+' : ''}`
    : undefined;
  return (
    <GroupRow
      accessibilityLabel={[title, count].filter(Boolean).join(', ')}
      leading={icon}
      onPress={() => router.push(route)}
      testID={testID}
      title={title}
      trailing={
        count ? (
          <AppText numeric tone="mutedForeground" variant="subhead">
            {count}
          </AppText>
        ) : undefined
      }
      trailingIcon="chevron"
    />
  );
}

export function CareerScreen() {
  const router = useRouter();
  const profile = useCareerProfile();
  const engagements = useCareerEngagements();
  const projects = useCareerProjects();
  const skills = useCareerSkills();
  const testimonials = useCareerTestimonials();
  const { onRefresh, refreshing } = usePullToRefresh(() =>
    Promise.all(
      [profile, engagements, projects, skills, testimonials].map((query) => query.refetch()),
    ),
  );

  if (profile.data === undefined) {
    return (
      <AppScreen onRefresh={onRefresh} refreshing={refreshing}>
        <ScreenStatus
          error={profile.isError}
          onRetry={() => {
            void profile.refetch();
          }}
          title="Career unavailable"
        />
      </AppScreen>
    );
  }

  const visibility = profile.data?.isPublic && profile.data.slug ? 'Public' : 'Private';

  return (
    <AppScreen onRefresh={onRefresh} refreshing={refreshing} testID="career-screen">
      {profile.data ? (
        <NowHero engagements={engagements} openToWork={profile.data.availabilityStatus} />
      ) : (
        <StartProfile />
      )}
      {engagements.isError && !engagements.data ? (
        <Notice>Work history unavailable. Pull down to retry.</Notice>
      ) : null}
      <RowGroup>
        <GroupRow
          leading="paperplane"
          onPress={() => router.push(CAREER_APPLICATIONS_ROUTE)}
          testID="career-open-applications"
          title="Applications"
          trailingIcon="chevron"
        />
        <GroupRow
          leading="doc.text"
          onPress={() => router.push(CAREER_RESUME_ROUTE)}
          testID="career-open-resume"
          title="Import résumé"
          trailingIcon="chevron"
        />
      </RowGroup>
      <RowGroup>
        {profile.data ? (
          <GroupRow
            accessibilityLabel={`Profile, ${visibility}`}
            leading="person.crop.circle"
            onPress={() => router.push(CAREER_PROFILE_ROUTE)}
            testID="career-open-profile"
            title="Profile"
            trailing={
              <AppText tone="mutedForeground" variant="subhead">
                {visibility}
              </AppText>
            }
            trailingIcon="chevron"
          />
        ) : null}
        <ListLink
          icon="briefcase"
          query={engagements}
          route={CAREER_WORK_ROUTE}
          testID="career-open-work"
          title="Work"
        />
        <ListLink
          icon="folder"
          query={projects}
          route={CAREER_PROJECTS_ROUTE}
          testID="career-open-projects"
          title="Projects"
        />
        <ListLink
          icon="star"
          query={skills}
          route={CAREER_SKILLS_ROUTE}
          testID="career-open-skills"
          title="Skills"
        />
        <ListLink
          icon="text.quote"
          query={testimonials}
          route={CAREER_TESTIMONIALS_ROUTE}
          testID="career-open-testimonials"
          title="Testimonials"
        />
      </RowGroup>
    </AppScreen>
  );
}
