import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import type { HealthWorkout } from '~/services/health/health-types';
import {
  useAutoHealthKitSync,
  useHealthKitConnect,
  useHealthKitStatus,
  useHealthKitSync,
  useHealthWeights,
  useHealthWorkouts,
} from '~/services/health/use-healthkit';

import {
  formatDelta,
  formatDistance,
  formatDuration,
  formatKg,
  sparklinePoints,
  weightSummary,
  workoutTitle,
} from './health-tools';
import { HealthGroup, HealthHero, HealthNotice, HealthRow, HealthScreen } from './health-ui';

const SPARK_WIDTH = 320;
const SPARK_HEIGHT = 56;
const SPARK_POINTS = 30;

function Sparkline({ values }: { values: number[] }) {
  const { primary } = useAppTheme().colors;
  const points = sparklinePoints(values, SPARK_WIDTH, SPARK_HEIGHT);
  const styles = useStyles(() => ({ wrap: { paddingHorizontal: 6 } }));
  if (!points) {
    return null;
  }
  return (
    <View style={styles.wrap} testID="health-body-sparkline">
      <Svg
        height={SPARK_HEIGHT}
        preserveAspectRatio="none"
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        width="100%"
      >
        <Polyline
          fill="none"
          points={points}
          stroke={primary}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2.5}
          vectorEffect="non-scaling-stroke"
        />
      </Svg>
    </View>
  );
}

function workoutSubtitle(workout: HealthWorkout) {
  const day = new Date(workout.startedAt).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return workout.durationS === null ? day : `${day} · ${formatDuration(workout.durationS)}`;
}

function workoutTrailing(workout: HealthWorkout) {
  if (workout.distanceM !== null && workout.distanceM > 0) {
    return formatDistance(workout.distanceM);
  }
  return workout.calories !== null ? `${Math.round(workout.calories)} kcal` : null;
}

function bodyWeightValue(
  summary: ReturnType<typeof weightSummary>,
  isStatusError: boolean,
  connected: boolean,
) {
  if (summary) {
    return formatKg(summary.kg);
  }
  if (isStatusError) {
    return 'Not responding';
  }
  return connected ? 'No readings' : 'Not connected';
}

function bodySubtitle(summary: ReturnType<typeof weightSummary>) {
  return summary && summary.deltaKg !== null
    ? `${formatDelta(summary.deltaKg)} this week`
    : undefined;
}

function WorkoutRow({ workout, trailingColor }: { workout: HealthWorkout; trailingColor: string }) {
  const trailing = workoutTrailing(workout);
  return (
    <HealthRow
      subtitle={workoutSubtitle(workout)}
      testID={`health-workout-${workout.id}`}
      title={workoutTitle(workout.activityType)}
      trailing={trailing ? <Text style={{ color: trailingColor }}>{trailing}</Text> : undefined}
    />
  );
}

function WorkoutsGroup({ workouts }: { workouts: HealthWorkout[] }) {
  const styles = useStyles((theme) => ({
    trailing: { ...theme.textVariants.subhead, color: theme.colors.mutedForeground },
  }));
  return (
    <HealthGroup title={workouts.length > 0 ? 'Workouts' : undefined} testID="health-body-workouts">
      {workouts.map((workout) => (
        <WorkoutRow key={workout.id} workout={workout} trailingColor={styles.trailing.color} />
      ))}
    </HealthGroup>
  );
}

export function BodyScreen() {
  const status = useHealthKitStatus();
  const weightsQuery = useHealthWeights();
  const workoutsQuery = useHealthWorkouts();
  const sync = useHealthKitSync();
  const connect = useHealthKitConnect();
  const [dismissed, setDismissed] = useState(false);
  useAutoHealthKitSync(status.data);

  const weights = weightsQuery.data ?? [];
  const workouts = workoutsQuery.data ?? [];
  const summary = weightSummary(weights);
  const trend = weights
    .slice(0, SPARK_POINTS)
    .map((sample) => sample.kg)
    .reverse();
  const connected = status.data === 'determined';
  const failed = (sync.isError || connect.isError) && !dismissed;
  const syncing = sync.isPending || connect.isPending;

  const refresh = () => {
    setDismissed(false);
    if (connected) {
      sync.mutate();
    }
  };

  if (status.data === 'unavailable') {
    return (
      <HealthScreen testID="health-body-screen">
        <HealthHero muted overline="Apple Health" value="Not available" />
      </HealthScreen>
    );
  }

  return (
    <HealthScreen onRefresh={refresh} refreshing={syncing && connected} testID="health-body-screen">
      <HealthHero
        muted={!summary}
        overline="Weight"
        sub={bodySubtitle(summary)}
        testID="health-body-weight"
        value={bodyWeightValue(summary, status.isError, connected)}
      />

      {failed ? (
        <HealthNotice>Couldn’t sync with Apple Health. Pull down to retry.</HealthNotice>
      ) : null}

      <Sparkline values={trend} />

      {connected ? null : (
        <Button
          disabled={connect.isPending || status.isPending}
          label="Connect Apple Health"
          loading={connect.isPending}
          onPress={() => {
            setDismissed(false);
            connect.mutate();
          }}
          size="lg"
          testID="health-body-connect"
        />
      )}

      <WorkoutsGroup workouts={workouts} />
    </HealthScreen>
  );
}
