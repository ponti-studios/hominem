import {
  AuiIf,
  AttachmentPrimitive,
  ComposerPrimitive,
  MessagePrimitive,
  useAuiState,
  type Attachment,
} from '@assistant-ui/react';
import { UPLOAD_MAX_FILE_COUNT } from '@hominem/utils/upload-policy';
import { AlertCircle, ImageIcon, ImagePlus, LoaderCircle, X } from 'lucide-react';

function attachmentImage(attachment: Attachment) {
  const content = attachment.content ?? [];
  for (const part of content) {
    if (part.type === 'image') {
      return { url: part.image, alt: part.filename ?? attachment.name };
    }
    if (part.type === 'file' && part.mimeType.startsWith('image/')) {
      return { url: part.data, alt: part.filename ?? attachment.name };
    }
  }
  return undefined;
}

function AttachmentPreviewImage({ attachment }: { attachment: Attachment }) {
  const image = attachmentImage(attachment);
  if (image) {
    return (
      <img
        src={image.url}
        alt={image.alt}
        loading="lazy"
        className="size-12 shrink-0 rounded-xl object-cover"
      />
    );
  }
  const uploading = attachment.status.type === 'running';
  const failed = attachment.status.type === 'incomplete';
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-background text-muted-foreground">
      {uploading ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : failed ? (
        <AlertCircle aria-hidden="true" className="size-4 text-destructive" />
      ) : (
        <ImageIcon aria-hidden="true" className="size-4" />
      )}
    </span>
  );
}

function AttachmentStatus({ attachment }: { attachment: Attachment }) {
  if (attachment.status.type === 'running') {
    return (
      <span role="status" className="block text-[11px] text-muted-foreground">
        Uploading…
      </span>
    );
  }
  if (attachment.status.type === 'incomplete') {
    return (
      <span role="alert" className="block max-w-40 truncate text-[11px] text-destructive">
        {attachment.status.message ?? 'Upload failed'}
      </span>
    );
  }
  return null;
}

function ComposerAttachmentItem() {
  const attachment = useAuiState((state) => state.attachment);
  return (
    <AttachmentPrimitive.Root className="relative flex w-56 max-w-full items-center gap-2 rounded-2xl border border-border bg-muted/40 p-1.5 pr-2">
      <AttachmentPreviewImage attachment={attachment} />
      <div className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-foreground">
          <AttachmentPrimitive.Name />
        </span>
        <AttachmentStatus attachment={attachment} />
      </div>
      <AttachmentPrimitive.Remove
        aria-label={`Remove ${attachment.name}`}
        className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        <X aria-hidden="true" className="size-3.5" />
      </AttachmentPrimitive.Remove>
    </AttachmentPrimitive.Root>
  );
}

function MessageAttachmentItem() {
  const attachment = useAuiState((state) => state.attachment);
  const image = attachmentImage(attachment);
  if (image) {
    return (
      <AttachmentPrimitive.Root className="my-2">
        <a href={image.url} target="_blank" rel="noreferrer" className="block">
          <img
            src={image.url}
            alt={image.alt}
            loading="lazy"
            className="max-h-80 max-w-full rounded-xl object-contain"
          />
        </a>
      </AttachmentPrimitive.Root>
    );
  }
  return (
    <AttachmentPrimitive.Root className="my-2 flex items-center gap-2 rounded-xl bg-background/60 px-3 py-2 text-sm">
      {attachment.status.type === 'running' ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <ImageIcon aria-hidden="true" className="size-4" />
      )}
      <AttachmentPrimitive.Name />
    </AttachmentPrimitive.Root>
  );
}

export function ComposerAddImageButton() {
  const full = useAuiState((state) => state.composer.attachments.length >= UPLOAD_MAX_FILE_COUNT);
  return (
    <ComposerPrimitive.AddAttachment
      aria-label="Add images"
      title={full ? `You can attach up to ${UPLOAD_MAX_FILE_COUNT} images at a time` : 'Add images'}
      disabled={full}
      className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <ImagePlus aria-hidden="true" className="size-5" />
    </ComposerPrimitive.AddAttachment>
  );
}

export function ComposerAttachmentPreviews() {
  return (
    <AuiIf condition={(state) => state.composer.attachments.length > 0}>
      <div className="flex flex-wrap gap-2 px-1" aria-label="Attached images">
        <ComposerPrimitive.Attachments>
          {() => <ComposerAttachmentItem />}
        </ComposerPrimitive.Attachments>
      </div>
    </AuiIf>
  );
}

export function MessageAttachments() {
  return (
    <MessagePrimitive.Attachments>{() => <MessageAttachmentItem />}</MessagePrimitive.Attachments>
  );
}
