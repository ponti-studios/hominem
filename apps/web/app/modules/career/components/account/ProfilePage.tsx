import { DetailSection } from '@ponti-studios/ui/data-display';
import { PanelState } from '@ponti-studios/ui/feedback';
import { Switch } from '@ponti-studios/ui/forms';
import { PageContainer, PageHeader } from '@ponti-studios/ui/layout';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormProvider, useForm, type SubmitHandler } from 'react-hook-form';
import { useRevalidator } from 'react-router';

import { Button } from '~/components/ui/button';
import { BasicInfoForm } from '~/modules/career/components/account/BasicInfoForm';
import { CertificationsSection } from '~/modules/career/components/account/CertificationsSection';
import { profileToFormValues } from '~/modules/career/components/account/profile-form-values';
import { ResumeImportSection } from '~/modules/career/components/account/ResumeImportSection';
import { SocialLinksSection } from '~/modules/career/components/account/SocialLinksSection';
import { useProfileActions } from '~/modules/career/components/account/use-profile-actions';
import { FormErrorAlert } from '~/modules/career/components/FormErrorAlert';
import { SaveBar } from '~/modules/career/components/SaveBar';
import { SlugEditor } from '~/modules/career/components/SlugEditor';
import type {
  ProfileDetailsFormValues,
  ProfileLoaderData,
} from '~/modules/career/lib/account/types';

export function ProfilePage({ loaderData }: { loaderData: ProfileLoaderData }) {
  const revalidator = useRevalidator();
  const { user, currentProfile, socialLinks, documents, certifications } = loaderData;
  const [isPublic, setIsPublic] = useState(currentProfile.isPublic);
  const {
    isTogglingVisibility,
    pdfGenerating,
    pdfError,
    detailsError,
    handleUpdateSlug,
    handleToggleVisibility,
    handleDownloadPdf,
    handleDeleteDocument,
    handleImageUpload,
    handleAddCertification,
    handleDeleteCertification,
    saveDetails,
  } = useProfileActions({
    profile: currentProfile,
    userId: user.id,
    isPublic,
    setIsPublic,
    revalidator,
  });

  const lockedEmail = user.email || currentProfile.email || '';
  const detailsDefaultValues = (): ProfileDetailsFormValues => ({
    ...profileToFormValues(currentProfile, lockedEmail),
    github: socialLinks?.github || '',
    linkedin: socialLinks?.linkedin || '',
    twitter: socialLinks?.twitter || '',
    website: socialLinks?.website || '',
  });

  const detailsForm = useForm<ProfileDetailsFormValues>({
    defaultValues: detailsDefaultValues(),
  });
  const {
    handleSubmit: handleDetailsSubmit,
    reset: resetDetails,
    formState: { isDirty: detailsDirty, isSubmitting: detailsSubmitting, dirtyFields },
  } = detailsForm;

  useEffect(() => {
    resetDetails(detailsDefaultValues());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProfile, socialLinks, lockedEmail, resetDetails]);

  const onSaveDetails: SubmitHandler<ProfileDetailsFormValues> = (values) =>
    saveDetails(values, Object.keys(dirtyFields), resetDetails);

  return (
    <PageContainer width="prose">
      <PageHeader
        title="Profile"
        description={isPublic ? undefined : 'Make your profile public to generate a PDF.'}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => handleDownloadPdf()}
            disabled={pdfGenerating}
          >
            <Download className="size-4" />
            {pdfGenerating ? 'Generating PDF…' : 'Download PDF'}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        <DetailSection title="Visibility">
          <div className="mb-4 flex items-start justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              {isPublic
                ? 'Anyone with the link can view your profile at this URL.'
                : 'Private — only you can see this. Turn it on to share it.'}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {isPublic ? 'Public' : 'Private'}
              </span>
              <Switch
                checked={isPublic}
                disabled={isTogglingVisibility}
                onCheckedChange={handleToggleVisibility}
                aria-label="Toggle profile visibility"
              />
            </div>
          </div>
          <SlugEditor
            profileId={currentProfile.id}
            initialSlug={currentProfile.slug || ''}
            liveUrl={isPublic && currentProfile.slug ? `/p/${currentProfile.slug}` : null}
            onSave={handleUpdateSlug}
          />
        </DetailSection>

        {pdfError ? <PanelState title="PDF export unavailable" description={pdfError} /> : null}

        <ResumeImportSection documents={documents} onDelete={handleDeleteDocument} />

        <FormProvider {...detailsForm}>
          <form onSubmit={handleDetailsSubmit(onSaveDetails)} className="flex flex-col gap-4">
            <FormErrorAlert title="Profile changes weren't saved" message={detailsError} />

            <DetailSection title="Basics">
              <BasicInfoForm profile={currentProfile} onImageUpload={handleImageUpload} />
            </DetailSection>

            <SocialLinksSection />

            <SaveBar dirty={detailsDirty} isSaving={detailsSubmitting} />
          </form>
        </FormProvider>

        <CertificationsSection
          certifications={certifications}
          onAdd={handleAddCertification}
          onDelete={handleDeleteCertification}
        />
      </div>
    </PageContainer>
  );
}
