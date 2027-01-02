import DateTimePicker from '@expo/ui/community/datetime-picker';

import { AppText } from '~/components/ui/app-text';
import { Row } from '~/components/ui/layout';

/** A day that always has a value, unlike the kit's `DateRow`, which can be cleared. */
export function DayRow({
  label,
  maximumDate,
  minimumDate,
  onChange,
  testID,
  value,
}: {
  label: string;
  maximumDate?: Date | undefined;
  minimumDate?: Date | undefined;
  onChange: (day: Date) => void;
  testID: string;
  value: Date;
}) {
  return (
    <Row align="center" gap={8} minHeight={52} paddingHorizontal={14}>
      <AppText fill>{label}</AppText>
      <DateTimePicker
        display="compact"
        maximumDate={maximumDate}
        minimumDate={minimumDate}
        mode="date"
        onValueChange={(_, day) => onChange(day)}
        testID={testID}
        value={value}
      />
    </Row>
  );
}
