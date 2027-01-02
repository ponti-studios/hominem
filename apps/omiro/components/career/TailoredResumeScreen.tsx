import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert } from 'react-native';
import Markdown from 'react-native-markdown-display';

import { confirmRemoval } from '~/components/places/prompts';
import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { Chip } from '~/components/ui/chip';
import { EmptyState } from '~/components/ui/EmptyState';
import { Column, Row } from '~/components/ui/layout';
import {
  AppScreen,
  ChoiceRow,
  GroupLabel,
  HeaderAction,
  InputRow,
  Notice,
  RowGroup,
} from '~/components/ui/screen-kit';
import type { Application } from '~/services/career/applications-schema';
import { useUpdateApplication } from '~/services/career/use-applications';
import { type JobAnalysis, useTailorResume } from '~/services/career/use-tailored-resume';
import { shareMarkdownFile } from '~/services/chat/export-chat';
import { getCareerApplicationRoute } from '~/services/navigation/routes';
import { pdfFileName, shareDocumentAsPdf } from '~/services/system/note-pdf';

import { parseLink, resumeFileName } from './application-format';
import { ApplicationGate } from './ApplicationGate';

const FORMATS = [
  { label: 'Professional', value: 'professional' },
  { label: 'Modern', value: 'modern' },
  { label: 'Technical', value: 'technical' },
  { label: 'Executive', value: 'executive' },
] as const;

const LENGTHS = [
  { label: 'Concise', value: 'concise' },
  { label: 'Standard', value: 'standard' },
  { label: 'Detailed', value: 'detailed' },
] as const;

const MAX_KEYWORDS = 6;

function ResumeText({ children }: { children: string }) {
  const styles = useStyles(({ colors }) => {
    const heading = { color: colors.foreground, fontWeight: '600' as const };
    return {
      body: {
        color: colors.foreground,
        fontFamily: fontFamilies.sans,
        fontSize: 16,
        lineHeight: 24,
      },
      heading1: { ...heading, fontSize: 24, lineHeight: 30, marginTop: 8 },
      heading2: { ...heading, fontSize: 20, lineHeight: 26, marginTop: 14 },
      heading3: { ...heading, fontSize: 17, lineHeight: 24, marginTop: 10 },
      strong: { fontWeight: '600' },
      link: { color: colors.primaryText },
      hr: { backgroundColor: colors.border, marginVertical: 12 },
    };
  });
  return <Markdown style={styles}>{children}</Markdown>;
}

function Keywords({ title, words }: { title: string; words: string[] }) {
  const styles = useStyles(() => ({ words: { flexWrap: 'wrap' } }));
  return words.length === 0 ? null : (
    <Column gap={8}>
      <GroupLabel>{title}</GroupLabel>
      <Row gap={8} style={styles.words}>
        {words.map((word) => (
          <Chip key={word} label={word} />
        ))}
      </Row>
    </Column>
  );
}

function shareResume(application: Application, text: string) {
  const name = pdfFileName(resumeFileName(application));
  const actions = [
    () => shareDocumentAsPdf(name, text),
    () => shareMarkdownFile(`${name}.md`, text),
    async () => {
      await Clipboard.setStringAsync(text);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
  ];
  ActionSheetIOS.showActionSheetWithOptions(
    { cancelButtonIndex: 3, options: ['PDF', 'Markdown', 'Copy', 'Cancel'] },
    (index) => {
      void actions[index]?.().catch(() => Alert.alert('Could not share this résumé'));
    },
  );
}

function ResumeOptions({
  onWrite,
  tailor,
}: {
  onWrite: (request: {
    focusAreas: string[];
    resumeFormat: (typeof FORMATS)[number]['value'];
    targetLength: (typeof LENGTHS)[number]['value'];
  }) => void;
  tailor: Pick<ReturnType<typeof useTailorResume>, 'error' | 'isPending'>;
}) {
  const [resumeFormat, setFormat] = useState<(typeof FORMATS)[number]['value']>('professional');
  const [targetLength, setLength] = useState<(typeof LENGTHS)[number]['value']>('standard');
  const [focus, setFocus] = useState('');
  return (
    <>
      {tailor.error ? <Notice>{tailor.error.message}</Notice> : null}
      <RowGroup>
        <ChoiceRow
          label="Style"
          onChange={setFormat}
          options={FORMATS}
          testID="resume-format"
          value={resumeFormat}
        />
        <ChoiceRow
          label="Length"
          onChange={setLength}
          options={LENGTHS}
          testID="resume-length"
          value={targetLength}
        />
        <InputRow
          label="Focus"
          onChangeText={setFocus}
          placeholder="Leadership, TypeScript"
          testID="resume-focus"
          value={focus}
        />
      </RowGroup>
      <Button
        label="Write résumé"
        loading={tailor.isPending}
        onPress={() =>
          onWrite({
            focusAreas: focus.split(',').flatMap((area) => area.trim() || []),
            resumeFormat,
            targetLength,
          })
        }
        size="lg"
        testID="resume-write"
      />
    </>
  );
}

function ResumeEditor({
  application,
  initial,
  onDone,
  unsaved,
}: {
  application: Application;
  initial: string;
  onDone: () => void;
  unsaved: boolean;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const update = useUpdateApplication(application.id);
  const [text, setText] = useState(initial);
  const save = () => {
    if (!text.trim()) {
      return;
    }
    update.mutate({ resumeUrl: text.trim() }, { onSuccess: onDone });
  };
  return (
    <AppScreen editor testID="resume-editor">
      <Stack.Screen
        options={{
          headerRight: () =>
            update.isPending ? (
              <ActivityIndicator color={mutedForeground} />
            ) : (
              <HeaderAction icon="checkmark" label="Save" onPress={save} testID="resume-save" />
            ),
        }}
      />
      {update.isError || (unsaved && update.isIdle) ? <Notice>Not saved. Try again.</Notice> : null}
      <RowGroup>
        <InputRow
          accessibilityLabel="Résumé"
          multiline
          onChangeText={setText}
          scrollEnabled={false}
          testID="resume-text"
          value={text}
        />
      </RowGroup>
    </AppScreen>
  );
}

type Mode = { name: 'view' | 'options' } | { name: 'edit'; text: string; unsaved: boolean };

function TailoredResume({ application }: { application: Application }) {
  const router = useRouter();
  const tailor = useTailorResume(application.id);
  const { id, postingText, resumeUrl } = application;
  const [mode, setMode] = useState<Mode>({ name: resumeUrl ? 'view' : 'options' });
  const [analysis, setAnalysis] = useState<JobAnalysis | null>(null);
  const posting = postingText?.trim();

  if (mode.name === 'edit') {
    return (
      <ResumeEditor
        application={application}
        initial={mode.text}
        onDone={() => setMode({ name: 'view' })}
        unsaved={mode.unsaved}
      />
    );
  }

  if (mode.name === 'view' && resumeUrl) {
    // An agent can save a link to a résumé kept elsewhere in the same field.
    const link = parseLink(resumeUrl);
    const isLink = link === resumeUrl.trim();
    return (
      <AppScreen testID="resume-view">
        <Stack.Screen
          options={{
            headerRight: () =>
              isLink ? null : (
                <Row>
                  <HeaderAction
                    icon="square.and.arrow.up"
                    label="Share"
                    onPress={() => shareResume(application, resumeUrl)}
                    testID="resume-share"
                  />
                  <HeaderAction
                    icon="pencil"
                    label="Edit"
                    onPress={() => setMode({ name: 'edit', text: resumeUrl, unsaved: false })}
                    testID="resume-edit"
                  />
                </Row>
              ),
          }}
        />
        {isLink ? (
          <Button
            label="Open résumé"
            onPress={() => {
              void Linking.openURL(link).catch(() => Alert.alert('Could not open this link'));
            }}
            testID="resume-open-link"
          />
        ) : (
          <ResumeText>{resumeUrl}</ResumeText>
        )}
        {analysis ? (
          <>
            <Keywords title="Skills" words={analysis.requiredSkills} />
            <Keywords
              title="Keywords"
              words={analysis.recommendedKeywords.slice(0, MAX_KEYWORDS)}
            />
          </>
        ) : null}
        {posting ? (
          <Button
            label="Write again"
            onPress={() => setMode({ name: 'options' })}
            testID="resume-rewrite"
            variant="secondary"
          />
        ) : null}
      </AppScreen>
    );
  }

  if (!posting) {
    return (
      <EmptyState
        action={{
          label: 'Add posting',
          onPress: () => router.push(getCareerApplicationRoute(id, 'edit')),
        }}
        icon="doc.text"
        title="No job posting"
      />
    );
  }

  return (
    <AppScreen testID="resume-options">
      <Stack.Screen
        options={{
          headerRight: () =>
            resumeUrl && !tailor.isPending ? (
              <HeaderAction
                icon="xmark"
                label="Cancel"
                onPress={() => setMode({ name: 'view' })}
                testID="resume-cancel"
              />
            ) : null,
        }}
      />
      <ResumeOptions
        onWrite={(options) => {
          const write = () =>
            tailor.mutate(
              { ...options, job_posting: posting },
              {
                onSuccess: ({ jobAnalysis, resume, saved }) => {
                  setAnalysis(jobAnalysis);
                  setMode(saved ? { name: 'view' } : { name: 'edit', text: resume, unsaved: true });
                },
              },
            );
          if (resumeUrl) {
            confirmRemoval('Replace this résumé?', write, { action: 'Replace' });
          } else {
            write();
          }
        }}
        tailor={tailor}
      />
    </AppScreen>
  );
}

export function TailoredResumeScreen() {
  return (
    <ApplicationGate>
      {(application) => <TailoredResume application={application} key={application.id} />}
    </ApplicationGate>
  );
}
