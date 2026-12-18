import { useState } from 'react';
import type { useRevalidator } from 'react-router';

import type {
  BasicInfoFormValues,
  CertificationFormValues,
  ProfileDetailsFormValues,
  ProfileLoaderData,
  SocialLinksFormValues,
} from '~/modules/career/lib/account/types';

import {
  addProfileCertification,
  deleteProfileCertification,
  deleteProfileDocument,
  requestResumePdf,
  saveProfileBasics,
  saveProfileSocialLinks,
  updateProfileSlug,
  updateProfileVisibility,
  uploadProfileImage,
} from './profile-actions';

const SOCIAL_KEYS: readonly string[] = [
  'github',
  'linkedin',
  'twitter',
  'website',
] satisfies (keyof SocialLinksFormValues)[];

interface UseProfileActionsParams {
  profile: ProfileLoaderData['currentProfile'];
  userId: string;
  isPublic: boolean;
  setIsPublic: (isPublic: boolean) => void;
  revalidator: ReturnType<typeof useRevalidator>;
}

export function useProfileActions({
  profile,
  userId,
  isPublic,
  setIsPublic,
  revalidator,
}: UseProfileActionsParams) {
  const [isTogglingVisibility, setIsTogglingVisibility] = useState(false);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const handleUpdateSlug = async (slug: string) => {
    await updateProfileSlug(profile.id, slug);
    revalidator.revalidate();
  };

  const handleToggleVisibility = async (checked: boolean) => {
    const previous = isPublic;
    setIsPublic(checked);
    setIsTogglingVisibility(true);

    try {
      const result = await updateProfileVisibility(checked);
      if (result.success === false) {
        setIsPublic(previous);
      } else {
        revalidator.revalidate();
      }
    } catch {
      setIsPublic(previous);
    } finally {
      setIsTogglingVisibility(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!profile.slug || !isPublic) {
      setPdfError('Make your profile public before generating a PDF.');
      return;
    }

    try {
      setPdfGenerating(true);
      setPdfError(null);

      const workerUrl = import.meta.env.VITE_CAREER_PDF_WORKER_URL;
      if (!workerUrl) {
        setPdfError('PDF export is not configured for this environment.');
        return;
      }

      const profileUrl = `${window.location.origin}/p/${profile.slug}`;
      const { ok, result } = await requestResumePdf(workerUrl, profileUrl, userId);

      if (ok && result.success && result.pdfUrl) {
        window.open(result.pdfUrl, '_blank', 'noopener,noreferrer');
        return;
      }

      setPdfError(result.message || 'Failed to generate PDF');
    } catch {
      setPdfError('Failed to generate PDF. Please try again.');
    } finally {
      setPdfGenerating(false);
    }
  };

  const handleDeleteDocument = async (fileId: string) => {
    await deleteProfileDocument(fileId);
    revalidator.revalidate();
  };

  const handleImageUpload = async (croppedImageBlob: Blob) => {
    const imageUrl = await uploadProfileImage(croppedImageBlob);
    revalidator.revalidate();
    return imageUrl;
  };

  const handleSaveBasics = async (values: BasicInfoFormValues) => {
    const result = await saveProfileBasics(values);
    revalidator.revalidate();
    return result;
  };

  const handleSaveSocialLinks = async (values: SocialLinksFormValues) => {
    const result = await saveProfileSocialLinks(values);
    revalidator.revalidate();
    return result;
  };

  const handleAddCertification = async (values: CertificationFormValues) => {
    const result = await addProfileCertification(values);
    revalidator.revalidate();
    return result;
  };

  const handleDeleteCertification = async (id: string) => {
    await deleteProfileCertification(id);
    revalidator.revalidate();
  };

  const saveDetails = async (
    values: ProfileDetailsFormValues,
    dirtyKeys: string[],
    resetDetails: (values: ProfileDetailsFormValues) => void,
  ) => {
    setDetailsError(null);

    const socialChanged = dirtyKeys.some((key) => SOCIAL_KEYS.includes(key));
    const basicsChanged = dirtyKeys.some((key) => !SOCIAL_KEYS.includes(key));

    try {
      const results = await Promise.all([
        basicsChanged ? handleSaveBasics(values) : null,
        socialChanged
          ? handleSaveSocialLinks({
              github: values.github,
              linkedin: values.linkedin,
              twitter: values.twitter,
              website: values.website,
            })
          : null,
      ]);

      const failed = results.find((result) => result && result.success === false);
      if (failed) {
        setDetailsError(failed.error || "We couldn't save your changes. Try again.");
        return;
      }

      resetDetails(values);
    } catch (error) {
      setDetailsError(
        error instanceof Error ? error.message : "We couldn't save your changes. Try again.",
      );
    }
  };

  return {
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
  };
}
