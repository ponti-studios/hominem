import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { SpeechPack } from '../../domain/schemas';
import { CheckIcon, DownloadIcon, RetryIcon } from '../primitives/icons';
import { useThamesTheme, type ThamesTheme } from '../primitives/theme';
import { useStyles } from '../primitives/useStyles';

const SIZE = 34;
const RING = 2.5;

const makeStyles = ({ colors }: ThamesTheme) =>
  ({
    row: {
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors['border-default'],
    },
    rowLast: { borderBottomWidth: 0 },
    text: { flex: 1 },
    label: { color: colors['text-primary'], fontSize: 15, fontWeight: '500' },
    hint: { marginTop: 1, color: colors['text-secondary'], fontSize: 12.5 },
    button: {
      width: SIZE,
      height: SIZE,
      borderRadius: SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: `${colors['text-accent']}66`,
      backgroundColor: `${colors['text-accent']}1f`,
    },
    pressed: { opacity: 0.6 },
  }) as const;

const names: Record<SpeechPack['id'], { label: string; languages: string }> = {
  europe: { label: 'Europe', languages: '25 languages' },
  asia: { label: 'Asia', languages: 'Chinese, Japanese, Korean' },
};

/** A progress ring that fills clockwise from the top. */
function Ring({ progress, color }: { progress: number; color: string }) {
  const radius = (SIZE - RING) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <Svg width={SIZE} height={SIZE}>
      <Circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={radius}
        stroke={color}
        strokeWidth={RING}
        strokeLinecap="round"
        strokeDasharray={`${length * progress} ${length}`}
        rotation={-90}
        origin={`${SIZE / 2}, ${SIZE / 2}`}
        fill="none"
      />
    </Svg>
  );
}

/** One downloadable speech model: a round button that downloads, shows progress, or removes. */
export function SpeechPackRow({
  pack,
  last = false,
  onDownload,
  onCancel,
  onRemove,
}: {
  pack: SpeechPack;
  last?: boolean;
  onDownload: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const { colors } = useThamesTheme();
  const styles = useStyles(makeStyles);
  const accent = colors['text-accent'];
  const { label, languages } = names[pack.id];
  const size = `${pack.megabytes} MB`;
  const percent = Math.round(pack.progress * 100);

  const view = {
    notDownloaded: {
      hint: `${languages} · ${size}`,
      action: `Download ${label}`,
      press: onDownload,
      icon: <DownloadIcon size={18} color={accent} />,
    },
    downloading: {
      hint: `Downloading ${percent}%`,
      action: `Stop downloading ${label}`,
      press: onCancel,
      icon: <Ring progress={pack.progress} color={accent} />,
    },
    ready: {
      hint: `Ready · ${size} on this phone`,
      action: `Remove ${label} from this phone`,
      press: onRemove,
      icon: <CheckIcon size={18} color={accent} />,
    },
    failed: {
      hint: 'Did not finish, tap to try again',
      action: `Try ${label} again`,
      press: onDownload,
      icon: <RetryIcon size={18} color={accent} />,
    },
  }[pack.state];

  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{view.hint}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={view.action}
        onPress={view.press}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        {view.icon}
      </Pressable>
    </View>
  );
}
