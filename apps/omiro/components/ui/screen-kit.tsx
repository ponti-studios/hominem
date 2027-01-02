import DateTimePicker from '@expo/ui/community/datetime-picker';
import {
  Children,
  type ComponentProps,
  Fragment,
  isValidElement,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native';

import { hairline, useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column, Row } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { Surface } from '~/components/ui/surface';
import { TextField } from '~/components/ui/text-field';

/**
 * The parts every app inside Omiro builds its screens from: a scrolling screen, grouped rows with
 * hairlines, a headline figure, inputs and header actions.
 */

export type BadgeTone = 'good' | 'warn' | 'bad';

export function AppScreen({
  children,
  editor = false,
  onRefresh,
  refreshing = false,
  scrollRef,
  testID,
}: {
  children: ReactNode;
  /** For a form longer than the space above the keyboard: keeps the focused field in view. */
  editor?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  testID?: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    content: {
      gap: 14,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
  }));
  return (
    <ScrollView
      ref={scrollRef}
      automaticallyAdjustKeyboardInsets={editor}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            onRefresh={onRefresh}
            refreshing={refreshing}
            tintColor={mutedForeground}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}

export function GroupLabel({ children }: { children: ReactNode }) {
  const styles = useStyles(() => ({
    label: { fontWeight: '600', paddingHorizontal: 6 },
  }));
  return (
    <AppText
      variant="footnote"
      tone="mutedForeground"
      accessibilityRole="header"
      style={styles.label}
    >
      {children}
    </AppText>
  );
}

export function RowGroup({
  children,
  testID,
  title,
}: {
  children: ReactNode;
  testID?: string;
  title?: string;
}) {
  const styles = useStyles((theme) => ({
    group: { overflow: 'hidden' },
    divider: { backgroundColor: theme.colors.border, height: hairline, marginLeft: 14 },
  }));
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) {
    return null;
  }
  return (
    <Column gap={8}>
      {title ? <GroupLabel>{title}</GroupLabel> : null}
      <Surface shadow={false} style={styles.group} testID={testID}>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </Surface>
    </Column>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone: BadgeTone }) {
  const { accent, accentForeground, destructiveSubtle, destructiveText, warning, warningText } =
    useAppTheme().colors;
  const palette = {
    good: { backgroundColor: accent, color: accentForeground },
    warn: { backgroundColor: withAlpha(warning, 0.18), color: warningText },
    bad: { backgroundColor: destructiveSubtle, color: destructiveText },
  }[tone];
  const styles = useStyles(() => ({
    pill: {
      borderRadius: 99,
      minWidth: 28,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    text: { fontVariant: ['tabular-nums'], textAlign: 'center' },
  }));
  const numeric =
    typeof children === 'number' || (typeof children === 'string' && /^\d+$/.test(children));
  return (
    <View style={[styles.pill, { backgroundColor: palette.backgroundColor }]}>
      <AppText numeric={numeric} variant="label" style={[styles.text, { color: palette.color }]}>
        {children}
      </AppText>
    </View>
  );
}

export function GroupRow({
  accessibilityLabel,
  leading,
  muted = false,
  onPress,
  subtitle,
  testID,
  title,
  trailing,
  trailingIcon,
}: {
  accessibilityLabel?: string;
  leading?: IconName;
  muted?: boolean;
  onPress?: () => void;
  subtitle?: string;
  testID?: string;
  title: string;
  trailing?: ReactNode;
  trailingIcon?: 'chevron' | 'external';
}) {
  const { mutedForeground, tertiary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    tile: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      height: 30,
      justifyContent: 'center',
      width: 30,
    },
    muted: { color: theme.colors.mutedForeground },
  }));
  const content = (
    <>
      {leading ? (
        <View style={styles.tile}>
          <AppIcon name={leading} size={16} tintColor={mutedForeground} />
        </View>
      ) : null}
      <Column fill gap={1} minWidth={0}>
        <AppText variant="body" numberOfLines={1} style={muted ? styles.muted : null}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="mutedForeground" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </Column>
      {trailing}
      {trailingIcon ? (
        <AppIcon
          name={trailingIcon === 'external' ? 'arrow.up.right' : 'chevron.right'}
          size={13}
          tintColor={tertiary}
        />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <Row
        align="center"
        gap={12}
        minHeight={52}
        paddingHorizontal={14}
        paddingVertical={8}
        testID={testID}
      >
        {content}
      </Row>
    );
  }
  return (
    <PressableRow
      align="center"
      gap={12}
      minHeight={52}
      paddingHorizontal={14}
      paddingVertical={8}
      row
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ')}
      onPress={onPress}
      testID={testID}
    >
      {content}
    </PressableRow>
  );
}

export function Hero({
  muted = false,
  overline,
  sub,
  testID,
  value,
}: {
  muted?: boolean;
  overline: string;
  sub?: string;
  testID?: string;
  value: string;
}) {
  const styles = useStyles((theme) => ({
    value: { fontVariant: ['tabular-nums'] },
    muted: { color: theme.colors.tertiary },
  }));
  return (
    <Column gap={6} paddingHorizontal={6} paddingTop={2}>
      <AppText variant="overline" tone="tertiary">
        {overline.toUpperCase()}
      </AppText>
      <AppText
        variant="largeTitle"
        accessibilityRole="header"
        style={[styles.value, muted ? styles.muted : null]}
        testID={testID}
      >
        {value}
      </AppText>
      {sub ? (
        <AppText variant="subhead" tone="mutedForeground">
          {sub}
        </AppText>
      ) : null}
    </Column>
  );
}

export function Segmented<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (next: T) => void;
  options: { key: T; label: string; testID?: string }[];
  value: T;
}) {
  const styles = useStyles((theme) => ({
    option: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.sm,
      flex: 1,
      justifyContent: 'center',
      minHeight: 36,
    },
    on: { backgroundColor: theme.colors.card },
    labelOn: { color: theme.colors.foreground },
  }));
  return (
    <Surface gap={2} padding={3} row radius="md" tone="secondary" shadow={false}>
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <Pressable
            accessibilityLabel={option.label}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={option.key}
            onPress={() => onChange(option.key)}
            style={[styles.option, selected ? styles.on : null]}
            testID={option.testID}
          >
            <AppText variant="chip" tone="mutedForeground" style={selected ? styles.labelOn : null}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </Surface>
  );
}

type TextFieldProps = ComponentProps<typeof TextField>;

export function InputRow({
  label,
  multiline = false,
  style,
  trailing,
  ...props
}: TextFieldProps & { label?: string; testID: string; trailing?: ReactNode }) {
  const styles = useStyles(() => ({
    label: { width: 92 },
    input: { flex: 1, fontSize: 17, minHeight: 50, paddingHorizontal: 0, paddingRight: 14 },
    multiline: { minHeight: 92, paddingTop: 14, textAlignVertical: 'top' },
  }));
  return (
    <Row align={multiline ? 'flex-start' : 'center'} paddingLeft={14}>
      {label ? (
        <AppText variant="subhead" tone="mutedForeground" style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <TextField
        accessibilityLabel={label ?? props.placeholder}
        focusBorder={false}
        multiline={multiline}
        style={[styles.input, multiline ? styles.multiline : null, style]}
        {...props}
      />
      {trailing}
    </Row>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <AppText
      paddingHorizontal={6}
      variant="subhead"
      tone="destructiveText"
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
    >
      {children}
    </AppText>
  );
}

export function HeaderAction({
  disabled = false,
  icon = 'plus',
  label,
  onPress,
  testID,
}: {
  disabled?: boolean;
  icon?: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <IconButton
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      variant="plain"
    >
      <AppIcon name={icon} size={22} />
    </IconButton>
  );
}

/** The spinner, or the failure with a way to retry, for a screen whose data has not arrived. */
export function ScreenStatus({
  error,
  onRetry,
  title,
}: {
  error: boolean;
  onRetry: () => void;
  title: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  if (error) {
    return (
      <EmptyState
        action={{ label: 'Try again', onPress: onRetry }}
        icon="exclamationmark.triangle.fill"
        title={title}
      />
    );
  }
  return (
    <Column align="center" paddingVertical={40}>
      <ActivityIndicator color={mutedForeground} />
    </Column>
  );
}

/** A list row that turns a choice into a system sheet of options. */
export function ChoiceRow<T extends string>({
  label,
  onChange,
  options,
  testID,
  value,
}: {
  label: string;
  onChange: (next: T) => void;
  options: readonly { label: string; value: T }[];
  testID: string;
  value: T | null;
}) {
  const current = options.find((option) => option.value === value)?.label ?? 'None';
  return (
    <GroupRow
      accessibilityLabel={`${label}, ${current}`}
      onPress={() =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            cancelButtonIndex: options.length,
            options: [...options.map((option) => option.label), 'Cancel'],
            title: label,
          },
          (index) => {
            const chosen = options[index];
            if (chosen) {
              onChange(chosen.value);
            }
          },
        )
      }
      testID={testID}
      title={label}
      trailing={
        <AppText numberOfLines={1} tone="mutedForeground" variant="subhead">
          {current}
        </AppText>
      }
      trailingIcon="chevron"
    />
  );
}

/** A date in a row, with the system's compact picker. Days are local; send them as `YYYY-MM-DD`. */
export function DateRow({
  clearable = true,
  label,
  maximumDate,
  minimumDate,
  onChange,
  testID,
  value,
}: {
  clearable?: boolean;
  label: string;
  maximumDate?: Date;
  minimumDate?: Date;
  onChange: (next: Date | null) => void;
  testID: string;
  value: Date | null;
}) {
  if (!value) {
    return (
      <GroupRow
        onPress={() => onChange(new Date())}
        testID={testID}
        title={label}
        trailing={
          <AppText tone="mutedForeground" variant="subhead">
            Add
          </AppText>
        }
      />
    );
  }
  return (
    <Row align="center" gap={8} minHeight={52} paddingHorizontal={14}>
      <AppText fill>{label}</AppText>
      <DateTimePicker
        display="compact"
        maximumDate={maximumDate}
        minimumDate={minimumDate}
        mode="date"
        onValueChange={(_, next) => onChange(next)}
        testID={testID}
        value={value}
      />
      {clearable ? (
        <IconButton
          accessibilityLabel={`Clear ${label.toLowerCase()}`}
          onPress={() => onChange(null)}
          testID={`${testID}-clear`}
          variant="plain"
        >
          <AppIcon name="xmark" size={14} />
        </IconButton>
      ) : null}
    </Row>
  );
}
