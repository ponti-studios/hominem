import type {
  CareerProfile,
  CareerProfileUpdateInput,
  CareerSocialLinksInput,
} from '@hominem/rpc/types';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Share, Switch } from 'react-native';

import { webUrl } from '~/components/places/places-format';
import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { ControlRow } from '~/components/ui/control-row';
import { Column } from '~/components/ui/layout';
import { PressableScale } from '~/components/ui/pressable-scale';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  InputRow,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import { WEB_BASE_URL } from '~/constants';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import {
  useCareerCertifications,
  useCareerEducation,
  useCareerProfile,
  useCareerSocialLinks,
  useSaveCareerSocialLinks,
  useUpdateCareerProfile,
  useUploadCareerPhoto,
} from '~/services/career/use-career-profile';
import { CAREER_ABOUT_ROUTE, getCareerEditorRoute } from '~/services/navigation/routes';

import {
  formatMonth,
  formatPeriod,
  fullName,
  initialsOf,
  SOCIAL_LINKS,
  splitName,
  toSlug,
  toSocialValue,
} from './career-format';
import { EditorScreen, LinkRow, useDraft, ValueRow, WithRecord } from './career-kit';
import { alertWithRetry, promptForText } from './prompts';

const PHOTO_SIZE = 96;

function Photo({ name, url }: { name: string; url: string | null }) {
  const upload = useUploadCareerPhoto();
  const { mutedForeground } = useAppTheme().colors;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const styles = useStyles((theme) => ({
    photo: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      height: PHOTO_SIZE,
      justifyContent: 'center',
      overflow: 'hidden',
      width: PHOTO_SIZE,
    },
    image: { height: PHOTO_SIZE, width: PHOTO_SIZE },
  }));
  const photo = webUrl(url);

  const send = (uri: string) =>
    upload.mutate(uri, {
      onError: (error) => alertWithRetry('Photo not saved', error.message, () => send(uri)),
    });

  async function choose() {
    const picked = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: true,
      mediaTypes: ['images'],
      quality: 0.8,
    });
    const asset = picked.canceled ? undefined : picked.assets[0];
    if (asset) {
      send(asset.uri);
    }
  }

  return (
    <PressableScale
      accessibilityLabel={photo ? 'Change photo' : 'Add photo'}
      accessibilityState={{ busy: upload.isPending }}
      disabled={upload.isPending}
      onPress={() => {
        void choose().catch(() => Alert.alert('Could not open your photos'));
      }}
      style={styles.photo}
      testID="career-photo"
    >
      {upload.isPending ? (
        <ActivityIndicator color={mutedForeground} />
      ) : photo && photo !== failedUrl ? (
        <Image
          contentFit="cover"
          onError={() => setFailedUrl(photo)}
          source={{ uri: photo }}
          style={styles.image}
        />
      ) : (
        <AppText tone="mutedForeground" variant="title1">
          {initialsOf(name)}
        </AppText>
      )}
    </PressableScale>
  );
}

function Social() {
  const query = useCareerSocialLinks();
  const save = useSaveCareerSocialLinks();
  if (query.data === undefined) {
    return (
      <ScreenStatus
        error={query.isError}
        onRetry={() => {
          void query.refetch();
        }}
        title="Links unavailable"
      />
    );
  }

  const send = (input: CareerSocialLinksInput, label: string, retry: () => void) =>
    save.mutate(input, {
      onError: (error) => alertWithRetry(`${label} not saved`, error.message, retry),
    });

  return (
    <RowGroup title="Links">
      {SOCIAL_LINKS.map((link) => {
        const { key, label } = link;
        const saved = query.data?.[key] ?? null;
        const edit = (start: string) =>
          promptForText(
            label,
            start,
            (typed) => {
              const value = typed ? toSocialValue(link, typed) : null;
              if (typed && !value) {
                alertWithRetry(
                  `Check your ${label} ${link.base ? 'username' : 'address'}`,
                  undefined,
                  () => edit(typed),
                );
                return;
              }
              send({ [key]: value }, label, () => edit(typed));
            },
            { keyboard: 'url' },
          );
        return (
          <ValueRow
            key={key}
            label={label}
            onPress={() => edit(saved ?? '')}
            testID={`career-link-${key}`}
            value={saved?.replace(/^https?:\/\//, '')}
          />
        );
      })}
    </RowGroup>
  );
}

function Education() {
  const router = useRouter();
  const query = useCareerEducation();
  return (
    <HistoryGroup
      add={{ label: 'Add education', testID: 'career-education-add' }}
      onOpen={(id) => router.push(getCareerEditorRoute('education', id))}
      query={query}
      rows={query.data?.map((entry) => ({
        id: entry.id,
        subtitle: [entry.degree, entry.fieldOfStudy, formatPeriod(entry)]
          .filter(Boolean)
          .join(' · '),
        title: entry.school,
      }))}
      testID="career-education"
      title="Education"
    />
  );
}

function Certifications() {
  const router = useRouter();
  const query = useCareerCertifications();
  return (
    <HistoryGroup
      add={{ label: 'Add certification', testID: 'career-certification-add' }}
      onOpen={(id) => router.push(getCareerEditorRoute('certification', id))}
      query={query}
      rows={query.data?.map((entry) => ({
        id: entry.id,
        subtitle: [entry.issuingOrganization, entry.issueDate && formatMonth(entry.issueDate)]
          .filter(Boolean)
          .join(' · '),
        title: entry.name,
      }))}
      testID="career-certification"
      title="Certifications"
    />
  );
}

function HistoryGroup({
  add,
  onOpen,
  query,
  rows,
  testID,
  title,
}: {
  add: { label: string; testID: string };
  onOpen: (id?: string) => void;
  query: {
    fetchNextPage: () => Promise<unknown>;
    hasNextPage: boolean;
    isError: boolean;
    refetch: () => Promise<unknown>;
  };
  rows: { id: string; subtitle: string; title: string }[] | undefined;
  testID: string;
  title: string;
}) {
  if (!rows) {
    return (
      <ScreenStatus
        error={query.isError}
        onRetry={() => {
          void query.refetch();
        }}
        title={`${title} unavailable`}
      />
    );
  }
  return (
    <RowGroup title={title}>
      {rows.map((row) => (
        <GroupRow
          key={row.id}
          onPress={() => onOpen(row.id)}
          subtitle={row.subtitle}
          testID={`${testID}-${row.id}`}
          title={row.title}
          trailingIcon="chevron"
        />
      ))}
      {query.hasNextPage ? (
        <GroupRow
          muted
          onPress={() => {
            void query.fetchNextPage();
          }}
          testID={`${testID}-more`}
          title="Show more"
        />
      ) : null}
      <GroupRow leading="plus" onPress={() => onOpen()} testID={add.testID} title={add.label} />
    </RowGroup>
  );
}

function Profile({ profile }: { profile: CareerProfile }) {
  const router = useRouter();
  const update = useUpdateCareerProfile();
  // React Native pins a switch to the top of its row by default.
  const styles = useStyles(() => ({ toggle: { alignSelf: 'center' } }));
  const pending = update.isPending ? update.variables : {};
  const name = fullName(profile);
  const publicUrl =
    profile.isPublic && profile.slug
      ? `${WEB_BASE_URL}/p/${encodeURIComponent(profile.slug)}`
      : null;

  const save = (input: CareerProfileUpdateInput, label: string, retry?: () => void) =>
    update.mutate(input, {
      onError: (error) =>
        alertWithRetry(`${label} not saved`, error.message, retry ?? (() => save(input, label))),
    });

  function editText(
    label: string,
    start: string | null,
    toInput: (typed: string) => CareerProfileUpdateInput,
    keyboard?: 'email-address' | 'phone-pad',
  ) {
    promptForText(
      label,
      start ?? '',
      (typed) => save(toInput(typed), label, () => editText(label, typed, toInput, keyboard)),
      { keyboard },
    );
  }

  /** Going public needs an address, so a first publish asks for one. */
  function editSlug(start: string, publish: boolean) {
    promptForText(
      'Public link',
      start,
      (typed) => {
        const slug = toSlug(typed);
        if (!slug) {
          alertWithRetry('Use 3 to 50 letters or numbers', undefined, () =>
            editSlug(typed, publish),
          );
          return;
        }
        save({ slug, ...(publish ? { isPublic: true } : {}) }, 'Link', () =>
          editSlug(typed, publish),
        );
      },
      { action: publish ? 'Publish' : 'Save' },
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: publicUrl
            ? () => (
                <HeaderAction
                  icon="square.and.arrow.up"
                  label="Share profile"
                  onPress={() => {
                    void Share.share({ url: publicUrl }).catch(() =>
                      Alert.alert('Could not share this link'),
                    );
                  }}
                  testID="career-share"
                />
              )
            : undefined,
        }}
      />
      <Column align="center" gap={4} paddingBottom={6}>
        <Photo name={name} url={profile.profileImageUrl} />
        <AppText
          accessibilityRole="header"
          marginTop={8}
          testID="career-profile-name"
          textAlign="center"
          variant="title1"
        >
          {name}
        </AppText>
        {profile.headline ? (
          <AppText textAlign="center" tone="mutedForeground">
            {profile.headline}
          </AppText>
        ) : null}
      </Column>

      <RowGroup>
        <ControlRow title="Public">
          <Switch
            accessibilityLabel="Public profile"
            disabled={update.isPending}
            onValueChange={(isPublic) => {
              if (isPublic && !profile.slug) {
                editSlug(toSlug(name) ?? '', true);
              } else {
                save({ isPublic }, 'Visibility');
              }
            }}
            style={styles.toggle}
            testID="career-public"
            value={Boolean(profile.slug) && (pending.isPublic ?? profile.isPublic)}
          />
        </ControlRow>
        {profile.slug ? (
          <ValueRow
            label="Link"
            onPress={() => editSlug(profile.slug ?? '', false)}
            testID="career-slug"
            value={`/p/${profile.slug}`}
          />
        ) : null}
        {publicUrl ? <LinkRow label="View page" testID="career-view-page" url={publicUrl} /> : null}
      </RowGroup>

      <RowGroup title="About">
        <ValueRow
          label="Name"
          onPress={() => editText('Name', name, (typed) => splitName(typed || name))}
          testID="career-name"
          value={name}
        />
        <ValueRow
          label="Role"
          onPress={() =>
            editText('Role', profile.headline, (typed) => ({ headline: typed || null }))
          }
          testID="career-headline"
          value={profile.headline}
        />
        <ValueRow
          label="Tagline"
          onPress={() =>
            editText('Tagline', profile.tagline, (typed) => ({ tagline: typed || null }))
          }
          testID="career-tagline"
          value={profile.tagline}
        />
        <ValueRow
          label="Location"
          onPress={() =>
            editText('Location', profile.location, (typed) => ({ location: typed || null }))
          }
          testID="career-location"
          value={profile.location}
        />
        <ValueRow
          label="Bio"
          onPress={() => router.push(CAREER_ABOUT_ROUTE)}
          testID="career-bio"
          value={profile.summary}
        />
      </RowGroup>

      <RowGroup title="Availability">
        <ControlRow title="Open to work">
          <Switch
            accessibilityLabel="Open to work"
            disabled={update.isPending}
            onValueChange={(availabilityStatus) => save({ availabilityStatus }, 'Availability')}
            style={styles.toggle}
            testID="career-open-to-work"
            value={pending.availabilityStatus ?? profile.availabilityStatus}
          />
        </ControlRow>
        <ControlRow title="Remote">
          <Switch
            accessibilityLabel="Open to remote"
            disabled={update.isPending}
            onValueChange={(openToRemote) => save({ openToRemote }, 'Remote')}
            style={styles.toggle}
            testID="career-remote"
            value={pending.openToRemote ?? profile.openToRemote}
          />
        </ControlRow>
      </RowGroup>

      <RowGroup title="Contact">
        <ValueRow
          label="Email"
          onPress={() =>
            editText('Email', profile.email, (typed) => ({ email: typed || null }), 'email-address')
          }
          testID="career-email"
          value={profile.email}
        />
        <ValueRow
          label="Phone"
          onPress={() =>
            editText('Phone', profile.phone, (typed) => ({ phone: typed || null }), 'phone-pad')
          }
          testID="career-phone"
          value={profile.phone}
        />
      </RowGroup>

      <Social />
      <Education />
      <Certifications />
    </>
  );
}

export function ProfileScreen() {
  const profile = useCareerProfile();
  const links = useCareerSocialLinks();
  const education = useCareerEducation();
  const certifications = useCareerCertifications();
  const { onRefresh, refreshing } = usePullToRefresh(() =>
    Promise.all([profile, links, education, certifications].map((query) => query.refetch())),
  );
  return (
    <WithRecord missing="Profile unavailable" query={profile}>
      {(record) => (
        <AppScreen onRefresh={onRefresh} refreshing={refreshing} testID="career-profile-screen">
          <Profile profile={record} />
        </AppScreen>
      )}
    </WithRecord>
  );
}

function BioEditor({ profile }: { profile: CareerProfile }) {
  const save = useUpdateCareerProfile();
  const { dirty, draft, set } = useDraft({ summary: profile.summary ?? '' });
  const styles = useStyles(() => ({ bio: { minHeight: 240 } }));
  return (
    <EditorScreen
      dirty={dirty}
      input={{ summary: draft.summary.trim() || null }}
      save={save}
      testID="career-bio-editor"
      title="Bio"
    >
      <RowGroup>
        <InputRow
          autoFocus
          multiline
          onChangeText={(summary) => set('summary', summary)}
          placeholder="Bio"
          scrollEnabled={false}
          style={styles.bio}
          testID="career-bio-input"
          value={draft.summary}
        />
      </RowGroup>
    </EditorScreen>
  );
}

export function BioScreen() {
  const profileQuery = useCareerProfile();
  return (
    <WithRecord missing="Profile unavailable" query={profileQuery}>
      {(profile) => <BioEditor profile={profile} />}
    </WithRecord>
  );
}
