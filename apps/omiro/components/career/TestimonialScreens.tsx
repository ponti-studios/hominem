import type { CareerTestimonial } from '@hominem/rpc/types';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppText } from '~/components/ui/app-text';
import { PressableRow } from '~/components/ui/pressable-row';
import { InputRow, RowGroup } from '~/components/ui/screen-kit';
import {
  useCareerTestimonials,
  useDeleteCareerTestimonial,
  useSaveCareerTestimonial,
} from '~/services/career/use-career-skills';
import { getCareerEditorRoute } from '~/services/navigation/routes';

import { orNull, testimonialSource, toWebAddress } from './career-format';
import { EditorScreen, findRecord, LinkRow, useDraft, WithRecord } from './career-kit';
import { CareerList } from './CareerList';

export function TestimonialListScreen() {
  const router = useRouter();
  return (
    <CareerList
      add={{
        label: 'Add testimonial',
        onPress: () => router.push(getCareerEditorRoute('testimonial')),
        testID: 'career-testimonial-add',
      }}
      empty={{ icon: 'text.quote', title: 'No testimonials yet' }}
      query={useCareerTestimonials()}
      renderRow={(testimonial) => {
        const source = testimonialSource(testimonial);
        return (
          <PressableRow
            accessibilityLabel={[testimonial.content, testimonial.name, source]
              .filter(Boolean)
              .join(', ')}
            gap={6}
            onPress={() => router.push(getCareerEditorRoute('testimonial', testimonial.id))}
            paddingHorizontal={14}
            paddingVertical={14}
            testID={`career-testimonial-${testimonial.id}`}
          >
            <AppText>{testimonial.content}</AppText>
            <AppText tone="mutedForeground" variant="footnote">
              {[testimonial.name, source].filter(Boolean).join(' · ')}
            </AppText>
          </PressableRow>
        );
      }}
      testID="career-testimonial-list"
      unavailable="Testimonials unavailable"
    />
  );
}

function TestimonialEditor({ testimonial }: { testimonial?: CareerTestimonial }) {
  const save = useSaveCareerTestimonial();
  const remove = useDeleteCareerTestimonial();
  const { dirty, draft, set } = useDraft({
    company: testimonial?.company ?? '',
    content: testimonial?.content ?? '',
    linkedinUrl: testimonial?.linkedinUrl ?? '',
    name: testimonial?.name ?? '',
    title: testimonial?.title ?? '',
  });
  const name = draft.name.trim();
  const content = draft.content.trim();
  return (
    <EditorScreen
      dirty={dirty}
      input={
        name && content
          ? {
              data: {
                company: orNull(draft.company),
                content,
                linkedinUrl: toWebAddress(draft.linkedinUrl),
                name,
                title: orNull(draft.title),
              },
              id: testimonial?.id,
            }
          : null
      }
      remove={testimonial && { id: testimonial.id, label: 'Delete testimonial', write: remove }}
      save={save}
      testID="career-testimonial-editor"
      title={testimonial ? 'Testimonial' : 'New testimonial'}
    >
      <RowGroup>
        <InputRow
          multiline
          onChangeText={(next) => set('content', next)}
          placeholder="What they said"
          scrollEnabled={false}
          testID="career-testimonial-content"
          value={draft.content}
        />
      </RowGroup>
      <RowGroup>
        <InputRow
          label="Name"
          onChangeText={(next) => set('name', next)}
          testID="career-testimonial-name"
          value={draft.name}
        />
        <InputRow
          label="Role"
          onChangeText={(next) => set('title', next)}
          placeholder="Optional"
          testID="career-testimonial-title"
          value={draft.title}
        />
        <InputRow
          label="Company"
          onChangeText={(next) => set('company', next)}
          placeholder="Optional"
          testID="career-testimonial-company"
          value={draft.company}
        />
        <InputRow
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          label="LinkedIn"
          onChangeText={(next) => set('linkedinUrl', next)}
          placeholder="Link"
          testID="career-testimonial-linkedin"
          value={draft.linkedinUrl}
        />
      </RowGroup>
      {testimonial?.linkedinUrl ? (
        <RowGroup>
          <LinkRow
            label="Open LinkedIn"
            testID="career-testimonial-open"
            url={testimonial.linkedinUrl}
          />
        </RowGroup>
      ) : null}
    </EditorScreen>
  );
}

export function TestimonialEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerTestimonials();
  return id ? (
    <WithRecord missing="Testimonial unavailable" query={findRecord(query, id)}>
      {(testimonial) => <TestimonialEditor testimonial={testimonial} />}
    </WithRecord>
  ) : (
    <TestimonialEditor />
  );
}
