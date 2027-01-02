import DateTimePicker from '@expo/ui/community/datetime-picker';
import type { PlaceVisit } from '@hominem/rpc/types';
import { NativeList } from '@ponti-studios/ui/native';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { PressableRow } from '~/components/ui/pressable-row';
import { confirmRemoval } from '~/components/ui/prompts';
import { TextField } from '~/components/ui/text-field';
import {
  useDeleteVisit,
  useLogVisit,
  usePlaceVisits,
  useUpdateVisit,
} from '~/services/places/use-places';

import {
  formatRating,
  formatVisitDay,
  splitNames,
  toDayInput,
  visitDayToLocal,
} from './places-format';

const STARS = [1, 2, 3, 4, 5];

interface VisitDraft {
  day: Date;
  note: string;
  rating: number | null;
}

function Stars({
  onRate,
  rating,
  testID,
}: {
  onRate: (rating: number | null) => void;
  rating: number | null;
  testID: string;
}) {
  const { mutedForeground, primary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    stars: { flexDirection: 'row' },
    star: { alignItems: 'center', height: 44, justifyContent: 'center', width: 38 },
  }));
  return (
    <View style={styles.stars}>
      {STARS.map((star) => {
        const on = rating !== null && star <= rating;
        return (
          <Pressable
            accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}`}
            accessibilityRole="button"
            accessibilityState={{ selected: rating === star }}
            key={star}
            onPress={() => {
              void Haptics.selectionAsync();
              onRate(rating === star ? null : star);
            }}
            style={styles.star}
            testID={`${testID}-${star}`}
          >
            <AppIcon
              fill={on ? primary : 'transparent'}
              name="star"
              size={24}
              tintColor={on ? primary : mutedForeground}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

function VisitFields({
  busy,
  draft,
  onChange,
  onSubmit,
  submitLabel,
}: {
  busy: boolean;
  draft: VisitDraft;
  onChange: (draft: VisitDraft) => void;
  onSubmit: () => void;
  submitLabel: string;
}) {
  const [today] = useState(() => new Date());
  const styles = useStyles((theme) => ({
    note: { backgroundColor: theme.colors.secondary, minHeight: 44 },
    bottom: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  }));
  return (
    <>
      <View style={styles.bottom}>
        <DateTimePicker
          display="compact"
          maximumDate={today}
          mode="date"
          onValueChange={(_, day) => onChange({ ...draft, day })}
          testID="visit-date"
          value={draft.day}
        />
        <Button
          label={submitLabel}
          loading={busy}
          onPress={onSubmit}
          size="sm"
          testID="visit-submit"
        />
      </View>
      {/* Last, so the button stays in view above the keyboard. */}
      <TextField
        accessibilityLabel="Note"
        focusBorder={false}
        multiline
        onChangeText={(note) => onChange({ ...draft, note })}
        placeholder="Note"
        style={styles.note}
        testID="visit-note"
        value={draft.note}
      />
    </>
  );
}

function useFormStyles() {
  return useStyles((theme) => ({
    form: { gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    divided: { borderTopColor: theme.colors.border, borderTopWidth: 1 },
    top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    buttons: { flexDirection: 'row' },
    field: { backgroundColor: theme.colors.secondary, minHeight: 44 },
  }));
}

const emptyDraft = (): VisitDraft => ({ day: new Date(), note: '', rating: null });

function VisitLogger({
  onRate,
  placeId,
  placeName,
}: {
  onRate: () => void;
  placeId: string;
  placeName: string;
}) {
  const logVisit = useLogVisit(placeId);
  const [draft, setDraft] = useState(emptyDraft);
  const styles = useFormStyles();

  function submit() {
    logVisit.mutate(
      {
        title: placeName.slice(0, 200),
        date: toDayInput(draft.day),
        visitNotes: draft.note.trim() || null,
        visitRating: draft.rating,
      },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setDraft(emptyDraft());
        },
        onError: () => Alert.alert('Could not log this visit'),
      },
    );
  }

  return (
    <View style={styles.form}>
      <View style={styles.top}>
        <AppText variant="body">Been here?</AppText>
        <Stars
          onRate={(rating) => {
            setDraft({ ...draft, rating });
            onRate();
          }}
          rating={draft.rating}
          testID="visit-star"
        />
      </View>
      {draft.rating === null ? null : (
        <VisitFields
          busy={logVisit.isPending}
          draft={draft}
          onChange={setDraft}
          onSubmit={submit}
          submitLabel="Log visit"
        />
      )}
    </View>
  );
}

// A visit logged here is titled with the place's name, which the card already shows.
function ownTitle(visit: PlaceVisit, placeName: string) {
  const title = visit.title?.trim();
  return title && title !== placeName ? title : '';
}

function VisitEditor({
  onDone,
  placeName,
  visit,
}: {
  onDone: () => void;
  placeName: string;
  visit: PlaceVisit;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const updateVisit = useUpdateVisit();
  const deleteVisit = useDeleteVisit();
  const [draft, setDraft] = useState<VisitDraft>({
    day: visitDayToLocal(visit.date),
    note: visit.visitNotes ?? '',
    rating: visit.visitRating,
  });
  const styles = useFormStyles();
  const day = toDayInput(draft.day);
  const initial = {
    people: visit.people.join(', '),
    tags: visit.tags.join(', '),
    title: ownTitle(visit, placeName),
  };
  const [title, setTitle] = useState(initial.title);
  const [people, setPeople] = useState(initial.people);
  const [tags, setTags] = useState(initial.tags);

  return (
    <View style={[styles.form, styles.divided]} testID={`visit-editor-${visit.id}`}>
      <View style={styles.top}>
        <Stars
          onRate={(rating) => setDraft({ ...draft, rating })}
          rating={draft.rating}
          testID="visit-edit-star"
        />
        <View style={styles.buttons}>
          <IconButton
            accessibilityLabel="Delete visit"
            disabled={deleteVisit.isPending}
            onPress={() =>
              confirmRemoval(
                'Delete this visit?',
                () =>
                  deleteVisit.mutate(visit.id, {
                    onError: () => Alert.alert('Could not delete this visit'),
                  }),
                { action: 'Delete' },
              )
            }
            size="md"
            testID="visit-delete"
            variant="plain"
          >
            <AppIcon name="trash" size={18} tintColor={mutedForeground} />
          </IconButton>
          <IconButton
            accessibilityLabel="Cancel"
            onPress={onDone}
            size="md"
            testID="visit-cancel"
            variant="plain"
          >
            <AppIcon name="xmark" size={18} tintColor={mutedForeground} />
          </IconButton>
        </View>
      </View>
      <VisitFields
        busy={updateVisit.isPending}
        draft={draft}
        onChange={setDraft}
        onSubmit={() =>
          updateVisit.mutate(
            {
              visitId: visit.id,
              input: {
                // Left out when unchanged, so a visit saved with a time of day keeps it.
                ...(day === visit.date.slice(0, 10) ? {} : { date: day }),
                // A visit must have a title, so one without its own takes the place's name.
                ...(title.trim() === initial.title
                  ? {}
                  : { title: title.trim() || placeName.slice(0, 200) }),
                ...(people === initial.people ? {} : { people: splitNames(people) }),
                ...(tags === initial.tags ? {} : { tags: splitNames(tags) }),
                visitNotes: draft.note.trim() || null,
                visitRating: draft.rating,
              },
            },
            { onSuccess: onDone, onError: () => Alert.alert('Could not save this visit') },
          )
        }
        submitLabel="Save"
      />
      <TextField
        accessibilityLabel="Title"
        focusBorder={false}
        maxLength={200}
        onChangeText={setTitle}
        placeholder="Title"
        style={styles.field}
        testID="visit-title"
        value={title}
      />
      <TextField
        accessibilityHint="Separate names with commas"
        accessibilityLabel="People"
        autoCapitalize="words"
        focusBorder={false}
        onChangeText={setPeople}
        placeholder="People"
        style={styles.field}
        testID="visit-people"
        value={people}
      />
      <TextField
        accessibilityHint="Separate tags with commas"
        accessibilityLabel="Tags"
        autoCapitalize="none"
        focusBorder={false}
        onChangeText={setTags}
        placeholder="Tags"
        style={styles.field}
        testID="visit-tags"
        value={tags}
      />
    </View>
  );
}

function VisitRow({
  onEdit,
  placeName,
  visit,
}: {
  onEdit: () => void;
  placeName: string;
  visit: PlaceVisit;
}) {
  const styles = useStyles((theme) => ({
    row: {
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      gap: 3,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    top: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
    title: { flex: 1, minWidth: 0 },
  }));
  const day = formatVisitDay(visit.date);
  const title = ownTitle(visit, placeName);
  const rating = visit.visitRating === null ? null : formatRating(visit.visitRating);
  const people = visit.people.length > 0 ? `With ${visit.people.join(', ')}` : null;
  const tags = visit.tags.join(' · ');
  const details = [visit.description, visit.visitNotes, visit.visitReview, people, tags].flatMap(
    (text) => text?.trim() || [],
  );
  return (
    <PressableRow
      accessibilityHint="Edits this visit"
      accessibilityLabel={[title, day, rating, ...details].filter(Boolean).join(', ')}
      onPress={onEdit}
      style={styles.row}
      testID={`place-visit-${visit.id}`}
    >
      <View style={styles.top}>
        <AppText style={styles.title}>{title || day}</AppText>
        {rating ? <AppText variant="numeric">{rating}</AppText> : null}
      </View>
      {title ? (
        <AppText tone="mutedForeground" variant="caption2">
          {day}
        </AppText>
      ) : null}
      {details.map((text, index) => (
        <AppText key={`${index}-${text}`} tone="mutedForeground" variant="footnote">
          {text}
        </AppText>
      ))}
    </PressableRow>
  );
}

export function PlaceVisits({
  canLog,
  onExpand,
  placeId,
  placeName,
}: {
  canLog: boolean;
  /** Writing about a visit needs more room than a half sheet has. */
  onExpand: () => void;
  placeId: string;
  placeName: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    message: {
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
  }));
  const [editingId, setEditingId] = useState<string | null>(null);
  const { data: visits = [], isError, isPending, refetch } = usePlaceVisits(placeId);
  if (!canLog && visits.length === 0) {
    return null;
  }
  return (
    <NativeList accessibilityLabel="Visits" testID="place-visits">
      {canLog ? <VisitLogger onRate={onExpand} placeId={placeId} placeName={placeName} /> : null}
      {isPending ? (
        <View style={styles.message}>
          <ActivityIndicator color={mutedForeground} />
        </View>
      ) : null}
      {isError ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void refetch();
          }}
          style={styles.message}
        >
          <AppText tone="mutedForeground" variant="footnote">
            Visits unavailable. Try again
          </AppText>
        </Pressable>
      ) : null}
      {visits.map((visit) =>
        editingId === visit.id ? (
          <VisitEditor
            key={visit.id}
            onDone={() => setEditingId(null)}
            placeName={placeName}
            visit={visit}
          />
        ) : (
          <VisitRow
            key={visit.id}
            onEdit={() => {
              setEditingId(visit.id);
              onExpand();
            }}
            placeName={placeName}
            visit={visit}
          />
        ),
      )}
    </NativeList>
  );
}
