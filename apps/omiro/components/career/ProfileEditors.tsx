import type { CareerCertification, CareerEducation } from '@hominem/rpc/types';
import { useLocalSearchParams } from 'expo-router';

import { InputRow, RowGroup } from '~/components/ui/screen-kit';
import {
  useCareerCertifications,
  useCareerEducation,
  useDeleteCareerCertification,
  useDeleteCareerEducation,
  useSaveCareerCertification,
  useSaveCareerEducation,
} from '~/services/career/use-career-profile';

import { orNull } from './career-format';
import { DayRow, EditorScreen, findRecord, PeriodRows, useDraft, WithRecord } from './career-kit';

function EducationEditor({ entry }: { entry?: CareerEducation }) {
  const save = useSaveCareerEducation();
  const remove = useDeleteCareerEducation();
  const { dirty, draft, merge, set } = useDraft({
    degree: entry?.degree ?? '',
    endDate: entry?.endDate ?? null,
    fieldOfStudy: entry?.fieldOfStudy ?? '',
    school: entry?.school ?? '',
    startDate: entry?.startDate ?? null,
  });
  const school = draft.school.trim();
  return (
    <EditorScreen
      dirty={dirty}
      input={
        school
          ? {
              data: {
                degree: orNull(draft.degree),
                endDate: draft.endDate,
                fieldOfStudy: orNull(draft.fieldOfStudy),
                school,
                startDate: draft.startDate,
              },
              id: entry?.id,
            }
          : null
      }
      remove={entry && { id: entry.id, label: 'Delete education', write: remove }}
      save={save}
      testID="career-education-editor"
      title={entry ? 'Education' : 'New education'}
    >
      <RowGroup>
        <InputRow
          label="School"
          onChangeText={(next) => set('school', next)}
          testID="career-education-school"
          value={draft.school}
        />
        <InputRow
          label="Degree"
          onChangeText={(next) => set('degree', next)}
          placeholder="Optional"
          testID="career-education-degree"
          value={draft.degree}
        />
        <InputRow
          label="Subject"
          onChangeText={(next) => set('fieldOfStudy', next)}
          placeholder="Optional"
          testID="career-education-field"
          value={draft.fieldOfStudy}
        />
      </RowGroup>
      <RowGroup>
        <PeriodRows
          endDate={draft.endDate}
          onChange={merge}
          startDate={draft.startDate}
          testID="career-education"
        />
      </RowGroup>
    </EditorScreen>
  );
}

function CertificationEditor({ entry }: { entry?: CareerCertification }) {
  const save = useSaveCareerCertification();
  const remove = useDeleteCareerCertification();
  const { dirty, draft, set } = useDraft({
    expirationDate: entry?.expirationDate ?? null,
    issueDate: entry?.issueDate ?? null,
    issuer: entry?.issuingOrganization ?? '',
    name: entry?.name ?? '',
  });
  const name = draft.name.trim();
  const issuingOrganization = draft.issuer.trim();
  return (
    <EditorScreen
      dirty={dirty}
      input={
        name && issuingOrganization
          ? {
              data: {
                expirationDate: draft.expirationDate,
                issueDate: draft.issueDate,
                issuingOrganization,
                name,
              },
              id: entry?.id,
            }
          : null
      }
      remove={entry && { id: entry.id, label: 'Delete certification', write: remove }}
      save={save}
      testID="career-certification-editor"
      title={entry ? 'Certification' : 'New certification'}
    >
      <RowGroup>
        <InputRow
          label="Name"
          onChangeText={(next) => set('name', next)}
          testID="career-certification-name"
          value={draft.name}
        />
        <InputRow
          label="Issuer"
          onChangeText={(next) => set('issuer', next)}
          testID="career-certification-issuer"
          value={draft.issuer}
        />
      </RowGroup>
      <RowGroup>
        <DayRow
          label="Issued"
          onChange={(day) => set('issueDate', day)}
          testID="career-certification-issued"
          value={draft.issueDate}
        />
        <DayRow
          label="Expires"
          min={draft.issueDate}
          onChange={(day) => set('expirationDate', day)}
          testID="career-certification-expires"
          value={draft.expirationDate}
        />
      </RowGroup>
    </EditorScreen>
  );
}

export function EducationEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerEducation();
  return id ? (
    <WithRecord missing="Education unavailable" query={findRecord(query, id)}>
      {(entry) => <EducationEditor entry={entry} />}
    </WithRecord>
  ) : (
    <EducationEditor />
  );
}

export function CertificationEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const query = useCareerCertifications();
  return id ? (
    <WithRecord missing="Certification unavailable" query={findRecord(query, id)}>
      {(entry) => <CertificationEditor entry={entry} />}
    </WithRecord>
  ) : (
    <CertificationEditor />
  );
}
