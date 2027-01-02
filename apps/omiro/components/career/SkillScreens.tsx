import type { CareerSkill } from '@hominem/rpc/types';
import { humanizeIdentifier } from '@hominem/utils/text';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppText } from '~/components/ui/app-text';
import {
  ChoiceRow,
  GroupLabel,
  GroupRow,
  InputRow,
  RowGroup,
  Segmented,
} from '~/components/ui/screen-kit';
import {
  useCareerSkills,
  useDeleteCareerSkill,
  useSaveCareerSkill,
} from '~/services/career/use-career-skills';
import { getCareerEditorRoute } from '~/services/navigation/routes';

import { orNull, SKILL_LEVELS, skillLevel } from './career-format';
import { EditorScreen, findRecord, useDraft, WithRecord } from './career-kit';
import { CareerList } from './CareerList';
import { alertWithRetry, promptForText } from './prompts';

export function SkillListScreen() {
  const router = useRouter();
  const create = useSaveCareerSkill();
  const add = (start = '') =>
    promptForText(
      'New skill',
      start,
      (name) => {
        if (name) {
          create.mutate(
            { data: { name } },
            {
              onError: (error) => alertWithRetry('Skill not added', error.message, () => add(name)),
            },
          );
        }
      },
      { action: 'Add' },
    );
  return (
    <CareerList
      add={{ label: 'Add skill', onPress: () => add(), testID: 'career-skill-add' }}
      empty={{ icon: 'star', title: 'No skills yet' }}
      query={useCareerSkills()}
      renderRow={(skill) => (
        <GroupRow
          accessibilityLabel={[
            skill.name,
            skill.category && humanizeIdentifier(skill.category),
            skillLevel(skill.level)?.label,
          ]
            .filter(Boolean)
            .join(', ')}
          onPress={() => router.push(getCareerEditorRoute('skill', skill.id))}
          subtitle={skill.category ? humanizeIdentifier(skill.category) : undefined}
          testID={`career-skill-${skill.id}`}
          title={skill.name}
          trailing={
            <AppText tone="mutedForeground" variant="subhead">
              {skillLevel(skill.level)?.label}
            </AppText>
          }
          trailingIcon="chevron"
        />
      )}
      testID="career-skill-list"
      unavailable="Skills unavailable"
    />
  );
}

// The categories the API sorts derived skills into.
const CATEGORIES = ['technical', 'leadership', 'product', 'design', 'data', 'other'];
const NEW_CATEGORY = '';

/** The usual categories and every one already in use, whatever their case. */
function categoryOptions(used: (string | null)[]) {
  const values = new Map(CATEGORIES.map((category) => [category, category]));
  for (const category of used) {
    if (category && !values.has(category.toLowerCase())) {
      values.set(category.toLowerCase(), category);
    }
  }
  return [
    ...[...values.values()].map((value) => ({ label: humanizeIdentifier(value), value })),
    { label: 'New category', value: NEW_CATEGORY },
  ];
}

function SkillEditor({ skill, skills }: { skill: CareerSkill; skills: CareerSkill[] }) {
  const save = useSaveCareerSkill();
  const remove = useDeleteCareerSkill();
  const { dirty, draft, set } = useDraft({
    category: skill.category,
    level: skill.level,
    name: skill.name,
    years: skill.yearsOfExperience === null ? '' : String(skill.yearsOfExperience),
  });
  const name = draft.name.trim();
  const level = skillLevel(draft.level);
  const options = categoryOptions([draft.category, ...skills.map((entry) => entry.category)]);
  const category = draft.category?.toLowerCase();
  return (
    <EditorScreen
      dirty={dirty}
      input={
        name
          ? {
              data: {
                category: draft.category,
                level: draft.level,
                name,
                yearsOfExperience: draft.years ? Number(draft.years) : null,
              },
              id: skill.id,
            }
          : null
      }
      remove={{ id: skill.id, label: 'Delete skill', write: remove }}
      save={save}
      testID="career-skill-editor"
      title="Skill"
    >
      <RowGroup>
        <InputRow
          label="Name"
          onChangeText={(next) => set('name', next)}
          testID="career-skill-name"
          value={draft.name}
        />
        <ChoiceRow
          label="Category"
          onChange={(next) => {
            if (next === NEW_CATEGORY) {
              promptForText('New category', '', (typed) => set('category', orNull(typed)));
            } else {
              set('category', next);
            }
          }}
          options={options}
          testID="career-skill-category"
          value={options.find(({ value }) => value.toLowerCase() === category)?.value ?? null}
        />
        <InputRow
          keyboardType="number-pad"
          label="Years"
          maxLength={2}
          onChangeText={(next) => set('years', next.replace(/\D/g, ''))}
          testID="career-skill-years"
          value={draft.years}
        />
      </RowGroup>
      <GroupLabel>Level</GroupLabel>
      <Segmented<string>
        onChange={(key) =>
          set(
            'level',
            key === level?.key
              ? null
              : (SKILL_LEVELS.find((option) => option.key === key)?.level ?? null),
          )
        }
        options={SKILL_LEVELS.map(({ key, label }) => ({
          key,
          label,
          testID: `career-skill-level-${key}`,
        }))}
        value={level?.key ?? ''}
      />
    </EditorScreen>
  );
}

export function SkillEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerSkills();
  return (
    <WithRecord missing="Skill unavailable" query={findRecord(query, id)}>
      {(skill) => <SkillEditor skill={skill} skills={query.data ?? []} />}
    </WithRecord>
  );
}
