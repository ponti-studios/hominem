import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { InlineEnhanceTray } from '~/components/ai/InlineEnhanceTray';
import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Column } from '~/components/ui/layout';
import { consumeActiveEnhanceSession } from '~/services/ai/active-enhance-session';
import { useTextEnhance } from '~/services/ai/use-text-enhance';
import t from '~/translations';

export default function EnhanceSheetScreen() {
  const router = useRouter();
  const [session] = useState(consumeActiveEnhanceSession);
  const { enhance, isEnhancing } = useTextEnhance();
  const [instruction, setInstruction] = useState('');
  const [error, setError] = useState<string | null>(null);
  const styles = useStyles(() => ({
    container: { flex: 1, paddingHorizontal: 20, paddingTop: 28 },
    subtitle: { textAlign: 'center' },
  }));

  const runEnhance = useCallback(
    async (presetInstruction?: string) => {
      const text = session.getMessage();
      if (!text.trim() || isEnhancing) {
        return;
      }

      setError(null);
      try {
        const enhanced = await enhance({
          text,
          instruction: presetInstruction?.trim() || instruction.trim() || undefined,
        });
        session.setMessage(enhanced);
        router.back();
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : 'Enhancement failed');
      }
    },
    [enhance, instruction, isEnhancing, router, session],
  );

  return (
    <View style={styles.container}>
      <Column gap={6} align="center">
        <AppText variant="title2">{t.enhance.title}</AppText>
        <AppText variant="subhead" tone="mutedForeground" style={styles.subtitle}>
          {t.enhance.subtitle}
        </AppText>
      </Column>
      <InlineEnhanceTray
        instruction={instruction}
        onInstructionChange={setInstruction}
        onPresetSelect={(preset) => {
          void runEnhance(preset);
        }}
        onCancel={() => router.back()}
        onConfirm={() => {
          void runEnhance();
        }}
        isEnhancing={isEnhancing}
        error={error}
      />
    </View>
  );
}
