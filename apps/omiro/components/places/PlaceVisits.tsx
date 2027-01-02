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
import { TextField } from '~/components/ui/text-field';
import { useLogVisit, usePlaceVisits } from '~/services/places/use-places';

import { formatRating, formatVisitDay, toDayInput } from './places-format';

const STARS = [1, 2, 3, 4, 5];

function VisitLogger({
  onRate,
  placeId,
  placeName,
}: {
  onRate: () => void;
  placeId: string;
  placeName: string;
}) {
  const { mutedForeground, primary } = useAppTheme().colors;
  const logVisit = useLogVisit(placeId);
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [day, setDay] = useState(() => new Date());
  const [today] = useState(() => new Date());
  const styles = useStyles((theme) => ({
    card: { gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    stars: { flexDirection: 'row' },
    star: { alignItems: 'center', height: 44, justifyContent: 'center', width: 38 },
    note: { backgroundColor: theme.colors.secondary, minHeight: 44 },
    bottom: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  }));

  function submit() {
    logVisit.mutate(
      {
        title: placeName.slice(0, 200),
        date: toDayInput(day),
        visitNotes: note.trim() || null,
        visitRating: rating,
      },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setRating(null);
          setNote('');
          setDay(new Date());
        },
        onError: () => Alert.alert('Could not log this visit'),
      },
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <AppText variant="body">Been here?</AppText>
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
                  setRating(rating === star ? null : star);
                  onRate();
                }}
                style={styles.star}
                testID={`visit-star-${star}`}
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
      </View>
      {rating === null ? null : (
        <>
          <View style={styles.bottom}>
            <DateTimePicker
              display="compact"
              maximumDate={today}
              mode="date"
              onValueChange={(_, date) => setDay(date)}
              testID="visit-date"
              value={day}
            />
            <Button
              label="Log visit"
              loading={logVisit.isPending}
              onPress={submit}
              size="sm"
              testID="visit-submit"
            />
          </View>
          {/* Last, so the button stays in view above the keyboard. */}
          <TextField
            accessibilityLabel="Note"
            focusBorder={false}
            multiline
            onChangeText={setNote}
            placeholder="Note"
            style={styles.note}
            testID="visit-note"
            value={note}
          />
        </>
      )}
    </View>
  );
}

function VisitRow({ placeName, visit }: { placeName: string; visit: PlaceVisit }) {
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
  const named = visit.title?.trim();
  // A visit logged here is titled with the place's name, which the card already shows.
  const title = named && named !== placeName ? named : null;
  const rating = visit.visitRating === null ? null : formatRating(visit.visitRating);
  const people = visit.people.length > 0 ? `With ${visit.people.join(', ')}` : null;
  const details = [visit.description, visit.visitNotes, visit.visitReview, people].flatMap(
    (text) => text?.trim() || [],
  );
  return (
    <View
      accessible
      accessibilityLabel={[title, day, rating, ...details].filter(Boolean).join(', ')}
      style={styles.row}
      testID={`place-visit-${visit.id}`}
    >
      <View style={styles.top}>
        <AppText style={styles.title}>{title ?? day}</AppText>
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
    </View>
  );
}

export function PlaceVisits({
  canLog,
  onRate,
  placeId,
  placeName,
}: {
  canLog: boolean;
  /** Rating opens the rest of the form, which needs more room than a half sheet has. */
  onRate: () => void;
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
  const { data: visits = [], isError, isPending, refetch } = usePlaceVisits(placeId);
  if (!canLog && visits.length === 0) {
    return null;
  }
  return (
    <NativeList accessibilityLabel="Visits" testID="place-visits">
      {canLog ? <VisitLogger onRate={onRate} placeId={placeId} placeName={placeName} /> : null}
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
      {visits.map((visit) => (
        <VisitRow key={visit.id} placeName={placeName} visit={visit} />
      ))}
    </NativeList>
  );
}
