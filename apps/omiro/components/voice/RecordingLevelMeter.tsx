import React, { memo, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  getRecordingSnapshot,
  METER_HISTORY,
  subscribeRecording,
} from '~/components/media/audio.service';
import { useAppTheme } from '~/components/theme';

// Five dots a column, counted out from the middle one.
const ROW_OFFSETS = [-2, -1, 0, 1, 2];
const MAX_REACH = 2;
const UNLIT_OPACITY = 0.18;

// iOS AVAudioRecorder metering is dBFS, roughly -160 (silence) to 0 (max
// possible). These bounds are a first-pass mapping tuned for normal speaking
// volume -- recalibrate against real on-device readings if the meter looks
// too flat or too twitchy in practice.
const DB_FLOOR = -50;
const DB_CEILING = -5;

// How many dots light up above and below the middle one.
function reachForDb(db: number): number {
  const clamped = Math.min(DB_CEILING, Math.max(DB_FLOOR, db));
  return Math.round(((clamped - DB_FLOOR) / (DB_CEILING - DB_FLOOR)) * MAX_REACH);
}

// Memoized so a meter tick only redraws the columns whose level changed.
const DotColumn = memo(function DotColumn({ reach, color }: { reach: number; color: string }) {
  return (
    <View style={styles.column}>
      {ROW_OFFSETS.map((offset) => (
        <View
          key={offset}
          style={[
            styles.dot,
            { backgroundColor: color, opacity: Math.abs(offset) <= reach ? 1 : UNLIT_OPACITY },
          ]}
        />
      ))}
    </View>
  );
});

// The live input level as a dot matrix, newest on the right.
export function RecordingLevelMeter({ bars = false }: { bars?: boolean } = {}) {
  const { primary } = useAppTheme().colors;
  const meterings = useSyncExternalStore(
    subscribeRecording,
    () => getRecordingSnapshot().meterings,
    () => getRecordingSnapshot().meterings,
  );

  const levels = Array.from({ length: METER_HISTORY }, (_, index) => {
    const sourceIndex = meterings.length - METER_HISTORY + index;
    return sourceIndex >= 0 ? meterings[sourceIndex] : DB_FLOOR;
  });

  if (bars) {
    return (
      <View style={[styles.meter, { alignItems: 'center', height: 40 }]}>
        {levels.map((db, index) => {
          const level = Math.max(0, Math.min(1, (db - DB_FLOOR) / (DB_CEILING - DB_FLOOR)));
          return (
            <View
              key={index}
              style={{
                backgroundColor: primary,
                width: 4,
                borderRadius: 2,
                height: 4 + level * 36,
              }}
            />
          );
        })}
      </View>
    );
  }
  return (
    <View style={styles.meter}>
      {levels.map((db, index) => (
        <DotColumn key={index} color={primary} reach={reachForDb(db)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  column: { gap: 2 },
  dot: { borderRadius: 2, height: 4, width: 4 },
});
